import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSettings } from "./settings.ts";

const required = {
  MAILGUN_API_KEY: "key-123",
  MAILGUN_DOMAIN: "mg.example.com",
  MAILGUN_FROM: "Komodo Alerts <alerts@mg.example.com>",
  MAILGUN_ALERTER_SECRET: "s3cret",
};

test("reads all settings", () => {
  expect(
    readSettings({
      ...required,
      MAILGUN_URL: "https://api.eu.mailgun.net",
      KOMODO_URL: "http://komodo.example.com:9120/base",
      PORT: "3000",
    }),
  ).toEqual({
    mailgunApiKey: "key-123",
    mailgunDomain: "mg.example.com",
    mailgunFrom: "Komodo Alerts <alerts@mg.example.com>",
    alerterSecret: "s3cret",
    mailgunUrl: "https://api.eu.mailgun.net/",
    komodoUrl: "http://komodo.example.com:9120/base",
    port: 3000,
  });
});

let directory: string;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), "settings-"));
});

afterAll(() => {
  rmSync(directory, { recursive: true });
});

function writeSecret(content: string): string {
  const path = join(directory, "secret");
  writeFileSync(path, content);
  return path;
}

const missing = [
  ["unset", undefined],
  ["empty", ""],
  ["blank", " \t\n"],
] as const;

describe.each(missing)("a setting that is %s", (_, value) => {
  test.each(Object.keys(required))("refuses it for %s", (name) => {
    expect(() => readSettings({ ...required, [name]: value })).toThrow(
      `Missing required environment variable: ${name}`,
    );
  });

  test("explains how to generate the secret", () => {
    expect(() =>
      readSettings({ ...required, MAILGUN_ALERTER_SECRET: value }),
    ).toThrow("openssl rand -hex 32");
  });

  test("uses the defaults for the optional ones", () => {
    const settings = readSettings({
      ...required,
      MAILGUN_URL: value,
      KOMODO_URL: value,
      PORT: value,
    });

    expect(settings.mailgunUrl).toBeUndefined();
    expect(settings.komodoUrl).toBeUndefined();
    expect(settings.port).toBe(8080);
  });
});

test.each(["80a", "0", "65536", "-1", "80.5", "1e3", "0x50", "80 81"])(
  "refuses the port %j",
  (value) => {
    expect(errorFor({ PORT: value })).toBe(
      "PORT must be a whole number from 1 to 65535.",
    );
  },
);

test.each([
  ["1", 1],
  ["65535", 65535],
  [" 3000 ", 3000],
])("accepts the port %j", (value, port) => {
  expect(readSettings({ ...required, PORT: value }).port).toBe(port);
});

describe.each([
  ["MAILGUN_URL", "mailgunUrl"],
  ["KOMODO_URL", "komodoUrl"],
] as const)("%s", (name, key) => {
  // The exact message also shows that the value, and a password in it, is left out
  test.each([
    "api.eu.mailgun.net",
    "localhost:3000",
    "ftp://example.com",
    "https://",
    "user:password@example.com",
  ])("refuses %j", (value) => {
    expect(errorFor({ [name]: value })).toBe(
      `${name} must be a URL that starts with http:// or https://.`,
    );
  });

  test("ignores whitespace around the URL", () => {
    expect(
      readSettings({ ...required, [name]: " https://example.com/path\n" })[key],
    ).toBe("https://example.com/path");
  });
});

test.each([
  "https://api.mailgun.net/?a=1",
  "https://api.mailgun.net/#",
  "https://api.mailgun.net?",
])("refuses the Mailgun URL %j", (value) => {
  expect(errorFor({ MAILGUN_URL: value })).toBe(
    "MAILGUN_URL can't have a ? or #, as a path is added to it.",
  );
});

test.each([
  "https://sso.example.com/?redirect=https://komodo.example.com",
  "https://portal.example.com/#/komodo",
])("accepts the Komodo URL %j", (value) => {
  expect(readSettings({ ...required, KOMODO_URL: value }).komodoUrl).toBe(
    value,
  );
});

test.each([
  ["a zero-width space", "key-123\u200b"],
  ["a non-breaking space", "key-123\u00a0"],
  ["a space", "key-123 "],
  ["a line break", "key-\n123"],
  ["a letter outside ASCII", "key-åäö"],
])("refuses an API key with %s", (_, value) => {
  expect(errorFor({ MAILGUN_API_KEY: value })).toBe(
    "MAILGUN_API_KEY has a character that can't be in a key, maybe an invisible one.",
  );
});

describe.each([...Object.keys(required), "MAILGUN_URL", "KOMODO_URL", "PORT"])(
  "an unresolved Komodo variable in %s",
  (name) => {
    test.each([
      "[[SOME_VARIABLE]]",
      " [[SOME_VARIABLE]] ",
      "https://[[SOME_VARIABLE]].example.com",
      "Alerts <alerts@[[SOME_VARIABLE]]>",
    ])("is refused in %j", (value) => {
      expect(errorFor({ [name]: value })).toBe(
        `${name} has an unresolved Komodo variable. Check that the variable exists in Komodo and that its name is spelled correctly.`,
      );
    });
  },
);

test.each(["12345", "[[partly", "[single]", " spaces around "])(
  "keeps the secret %j as it is",
  (secret) => {
    expect(
      readSettings({ ...required, MAILGUN_ALERTER_SECRET: secret })
        .alerterSecret,
    ).toBe(secret);
  },
);

describe.each([
  ["MAILGUN_API_KEY", "mailgunApiKey"],
  ["MAILGUN_ALERTER_SECRET", "alerterSecret"],
] as const)("%s from a file", (name, key) => {
  const fileVariable = `${name}_FILE`;

  test.each([
    "from-file",
    "from-file\n",
    "from-file\r\n",
    "\n\t from-file \n\n",
  ])("reads %j", (content) => {
    const path = writeSecret(content);

    const settings = readSettings({
      ...required,
      [name]: undefined,
      [fileVariable]: path,
    });

    expect(settings[key]).toBe("from-file");
  });

  test("refuses both the variable and the file", () => {
    const path = writeSecret("from-file");

    expect(errorFor({ [name]: "from-variable", [fileVariable]: path })).toBe(
      `Both ${name} and ${fileVariable} are set. Remove one of them.`,
    );
  });

  test.each(missing)("uses the file when the variable is %s", (_, value) => {
    const path = writeSecret("from-file");

    const settings = readSettings({
      ...required,
      [name]: value,
      [fileVariable]: path,
    });

    expect(settings[key]).toBe("from-file");
  });

  test.each(missing)("uses the variable when the path is %s", (_, value) => {
    const settings = readSettings({
      ...required,
      [name]: "from-variable",
      [fileVariable]: value,
    });

    expect(settings[key]).toBe("from-variable");
  });

  test("mentions the file when neither is set", () => {
    expect(errorFor({ [name]: "", [fileVariable]: "" })).toContain(
      fileVariable,
    );
  });

  test("refuses a file that doesn't exist", () => {
    const path = join(directory, "nope");

    const error = errorFor({ [name]: "", [fileVariable]: path });

    expect(error).toStartWith(
      `Could not read ${path}, set in ${fileVariable}: `,
    );
    expect(error).toContain("no such file");
  });

  test("refuses a directory", () => {
    const error = errorFor({ [name]: "", [fileVariable]: directory });

    expect(error).toStartWith(
      `Could not read ${directory}, set in ${fileVariable}: `,
    );
    expect(error).toContain("directory");
  });

  // Root can read any file
  test.skipIf(process.getuid?.() === 0)(
    "refuses a file it has no permission to read",
    () => {
      const path = join(directory, `${name}-private`);
      writeFileSync(path, "from-file");
      chmodSync(path, 0o000);

      const error = errorFor({ [name]: "", [fileVariable]: path });

      expect(error).toStartWith(
        `Could not read ${path}, set in ${fileVariable}: `,
      );
      expect(error).toContain("permission denied");
      expect(error).not.toContain("from-file");
    },
  );

  test.each(["", " \r\n"])("refuses a file with only %j", (content) => {
    const path = writeSecret(content);

    expect(errorFor({ [name]: "", [fileVariable]: path })).toBe(
      `${path}, set in ${fileVariable}, is empty.`,
    );
  });

  // Such as the secret itself, so the message leaves it out
  test.each(["a-secret", "secrets/a-secret"])(
    "refuses the path %j, which isn't absolute",
    (path) => {
      expect(errorFor({ [name]: "", [fileVariable]: path })).toBe(
        `${fileVariable} must be the absolute path of a file, such as /run/secrets/example.`,
      );
    },
  );

  test("refuses an unresolved Komodo variable in the path", () => {
    expect(
      errorFor({
        [name]: "",
        [fileVariable]: "/run/secrets/[[SOME_VARIABLE]]",
      }),
    ).toStartWith(`${fileVariable} has an unresolved Komodo variable.`);
  });

  test("refuses an unresolved Komodo variable in the file", () => {
    const path = writeSecret("[[SOME_VARIABLE]]\n");

    expect(errorFor({ [name]: "", [fileVariable]: path })).toStartWith(
      `${name} has an unresolved Komodo variable.`,
    );
  });
});

test("refuses an API key from a file with a line break in it", () => {
  const path = writeSecret("key-\n123\n");

  expect(
    errorFor({ MAILGUN_API_KEY: "", MAILGUN_API_KEY_FILE: path }),
  ).toStartWith("MAILGUN_API_KEY has a character");
});

function errorFor(env: Record<string, string>): string | null {
  try {
    readSettings({ ...required, ...env });
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

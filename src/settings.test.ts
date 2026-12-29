import { describe, expect, test } from "bun:test";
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

function errorFor(env: Record<string, string>): string | null {
  try {
    readSettings({ ...required, ...env });
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

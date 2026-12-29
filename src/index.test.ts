import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Runs the real server as a subprocess, against a fake Mailgun.

const SECRET = "correct-secret";

const alert = {
  ts: 0,
  resolved: false,
  level: "WARNING",
  target: { type: "System", id: "" },
  data: { type: "Custom", data: { message: "Hello", details: "" } },
};

let mailgunRequests: string[];
let mailgun: Bun.Server<undefined>;
let alerter: ReturnType<typeof spawnAlerter> | undefined;

beforeEach(() => {
  mailgunRequests = [];
  mailgun = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      mailgunRequests.push(new URL(req.url).pathname);
      return Response.json({ id: "<1@mg.example.com>", message: "Queued." });
    },
  });
});

afterEach(async () => {
  alerter?.kill();
  await alerter?.exited;
  alerter = undefined;
  await mailgun.stop(true);
});

function spawnAlerter(port: number, env: Record<string, string>) {
  return Bun.spawn(
    [process.execPath, "--no-env-file", `${import.meta.dir}/index.ts`],
    {
      // Not inheriting the environment keeps real credentials and proxies out
      env: {
        MAILGUN_API_KEY: "key",
        MAILGUN_DOMAIN: "mg.example.com",
        MAILGUN_FROM: "alerts@mg.example.com",
        MAILGUN_URL: `http://127.0.0.1:${mailgun.port}`,
        PORT: String(port),
        ...env,
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
}

/** Starts the Mailgun alerter and returns its host once it accepts requests. */
async function start(env: Record<string, string>): Promise<string> {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port!;
  await probe.stop(true);

  alerter = spawnAlerter(port, env);
  const host = `127.0.0.1:${port}`;
  while (alerter.exitCode === null) {
    const health = await fetch(`http://${host}/`).catch(() => null);
    if (health?.ok) return host;
    await Bun.sleep(20);
  }
  throw new Error(await new Response(alerter.stderr).text());
}

/** Stops the Mailgun alerter and returns everything it logged. */
async function stopAndReadLogs(): Promise<string> {
  alerter!.kill();
  const [stdout, stderr] = await Promise.all([
    new Response(alerter!.stdout).text(),
    new Response(alerter!.stderr).text(),
  ]);
  return stdout + stderr;
}

function post(url: string, body: unknown = alert): Promise<Response> {
  return fetch(url, { method: "POST", body: JSON.stringify(body) });
}

test("sends when the URL has the right secret", async () => {
  const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });

  const response = await post(
    `http://komodo:${SECRET}@${host}/?to=a@example.com`,
  );

  expect(response.status).toBe(200);
  expect(mailgunRequests).toEqual(["/v3/mg.example.com/messages"]);
});

test("sends when the API key and the secret are in files", async () => {
  const directory = mkdtempSync(join(tmpdir(), "alerter-"));
  const apiKeyFile = join(directory, "api-key");
  const secretFile = join(directory, "secret");
  await Bun.write(apiKeyFile, "key-from-file\n");
  await Bun.write(secretFile, `${SECRET}\n`);
  let authorization: string | null = null;
  mailgun.reload({
    fetch(req) {
      authorization = req.headers.get("authorization");
      return Response.json({ id: "<1@mg.example.com>", message: "Queued." });
    },
  });

  const host = await start({
    MAILGUN_API_KEY: "",
    MAILGUN_API_KEY_FILE: apiKeyFile,
    MAILGUN_ALERTER_SECRET_FILE: secretFile,
  }).finally(() => rmSync(directory, { recursive: true }));
  const response = await post(
    `http://komodo:${SECRET}@${host}/?to=a@example.com`,
  );

  expect(response.status).toBe(200);
  expect(authorization!).toBe(`Basic ${btoa("api:key-from-file")}`);
});

test.each([
  ["a literal plus", "ops+alerts@example.com", ["ops+alerts@example.com"]],
  ["an encoded plus", "ops%2Balerts@example.com", ["ops+alerts@example.com"]],
  [
    "a name with spaces",
    "Ops Team <ops+alerts@example.com>",
    ["Ops Team <ops+alerts@example.com>"],
  ],
  [
    "encoded spaces in the name",
    "Ops%20Team%20<ops@example.com>",
    ["Ops Team <ops@example.com>"],
  ],
  [
    "another address next to it",
    "a+1@example.com,b@example.com",
    ["a+1@example.com", "b@example.com"],
  ],
  [
    "a comma in the name",
    '"Doe, Alice" <alice@example.com>,b@example.com',
    ['"Doe, Alice" <alice@example.com>', "b@example.com"],
  ],
  [
    "an escaped quote in the name",
    String.raw`"Doe \", Alice" <alice@example.com>, b@example.com`,
    [String.raw`"Doe \", Alice" <alice@example.com>`, "b@example.com"],
  ],
  [
    "a non-ASCII name and a comment",
    "Åsa Öberg (Ops, on-call) <asa@example.com>",
    ["Åsa Öberg (Ops, on-call) <asa@example.com>"],
  ],
])("sends to an address with %s", async (_, to, expected) => {
  let recipients: unknown;
  mailgun.reload({
    async fetch(req) {
      recipients = ((await req.formData()) as FormData).getAll("to");
      return Response.json({ id: "<1@mg.example.com>", message: "Queued." });
    },
  });
  const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });

  const response = await post(`http://komodo:${SECRET}@${host}/?to=${to}`);

  expect(response.status).toBe(200);
  expect(recipients).toEqual(expected);
});

test.each([
  ["missing", "", 'Missing "to"'],
  ["not a valid list", '?to="Doe, Alice <a@example.com>', "not a valid"],
  // Is one entry with several addresses, so it can't be sent as one recipient
  ["a group", "?to=Ops: a@example.com, b@example.com;", "not a valid"],
])('answers 400 when "to" is %s', async (_, query, message) => {
  const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });

  const response = await post(`http://komodo:${SECRET}@${host}/${query}`);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: expect.stringContaining(message),
  });
  expect(mailgunRequests).toEqual([]);
});

test("sends nothing when the secret is missing or wrong", async () => {
  const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });

  const health = await fetch(`http://${host}/`);
  // Without "to", which would be a 400 if it was read before the secret
  const missing = await post(`http://${host}/`);
  const wrong = await post(`http://komodo:nope@${host}/?to=a@example.com`);

  expect(health.status).toBe(200);
  expect(missing.status).toBe(401);
  expect(wrong.status).toBe(401);
  expect(mailgunRequests).toEqual([]);
  const logs = await stopAndReadLogs();
  expect(logs).not.toContain(SECRET);
  expect(logs).not.toContain("nope");
});

// Komodo sends an alert again after a 429 or 5xx, and only then
describe("when the email can't be sent", () => {
  test.each([
    [401, 422, "Forbidden"],
    [400, 422, "to parameter is not a valid address"],
    [404, 422, "Domain not found: mg.example.com"],
    [429, 429, "Too many requests"],
    [408, 502, "Request timeout"],
    [500, 502, "Internal Server Error"],
    [503, 502, "Service unavailable"],
  ])(
    "answers a %d from Mailgun with %d and the reason",
    async (mailgunStatus, status, message) => {
      const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });
      mailgun.reload({
        fetch: () => Response.json({ message }, { status: mailgunStatus }),
      });

      const response = await post(
        `http://komodo:${SECRET}@${host}/?to=a@example.com`,
      );

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({
        error: `Failed to send email: Mailgun responded with ${mailgunStatus}: ${message}`,
      });
    },
  );

  test.each([
    ["Mailgun's root page", "Mailgun Magnificent API"],
    ["another website", "<!DOCTYPE html><h1>Welcome</h1>"],
    ["another API", '{"ok":true}'],
    ["an API that answers null", "null"],
  ])("answers 422 when the Mailgun URL is %s", async (_, page) => {
    const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });
    mailgun.reload({ fetch: () => new Response(page) });

    const response = await post(
      `http://komodo:${SECRET}@${host}/?to=a@example.com`,
    );

    expect(response.status).toBe(422);
    expect(await response.text()).toContain("Incorrect Mailgun URL");
  });

  test("answers 502 when Mailgun is unreachable", async () => {
    const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });
    await mailgun.stop(true);

    const response = await post(
      `http://komodo:${SECRET}@${host}/?to=a@example.com`,
    );

    expect(response.status).toBe(502);
    expect(await response.text()).toContain("Could not reach Mailgun");
  });

  test.each([
    ["null", null],
    ["not an alert", { hello: "world" }],
    ["without a timestamp", { ...alert, ts: undefined }],
  ])("answers 400 when the body is %s", async (_, body) => {
    const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });

    const response = await post(
      `http://komodo:${SECRET}@${host}/?to=a@example.com`,
      body,
    );

    expect(response.status).toBe(400);
    expect(mailgunRequests).toEqual([]);
  });
});

// Which values are refused is tested in settings.test.ts
test.each([
  ["the secret is missing", "MAILGUN_ALERTER_SECRET", ""],
  ["the port is invalid", "PORT", "80a"],
  ["the Mailgun URL has no scheme", "MAILGUN_URL", "api.eu.mailgun.net"],
  // Ends with a zero-width space, which is easy to paste by mistake
  ["the API key is invalid", "MAILGUN_API_KEY", "key-secret\u200b"],
  [
    "a Komodo variable is unresolved",
    "MAILGUN_API_KEY",
    "key-secret-[[SUFFIX]]",
  ],
  [
    "the secret is set directly and in a file",
    "MAILGUN_ALERTER_SECRET_FILE",
    "/run/secrets/alerter_secret",
  ],
])("refuses to start when %s", async (_, name, value) => {
  const error = await start({
    MAILGUN_ALERTER_SECRET: SECRET,
    [name]: value,
  }).then(
    () => "started",
    (err: Error) => err.message,
  );

  expect(error).toContain(name);
  expect(error).not.toContain(SECRET);
  expect(error).not.toContain("key-secret");
  expect(alerter!.exitCode).not.toBe(0);
});

test("finishes the email being sent when it is stopped", async () => {
  const host = await start({ MAILGUN_ALERTER_SECRET: SECRET });
  const reachedMailgun = Promise.withResolvers<void>();
  const mailgunResponse = Promise.withResolvers<Response>();
  mailgun.reload({
    fetch() {
      reachedMailgun.resolve();
      return mailgunResponse.promise;
    },
  });

  // Handles a dropped connection here, as it can come before the expect below
  const status = post(`http://komodo:${SECRET}@${host}/?to=a@example.com`).then(
    (response) => response.status,
    () => "connection dropped",
  );
  await reachedMailgun.promise;
  alerter!.kill("SIGTERM");
  await Bun.sleep(100);
  mailgunResponse.resolve(
    Response.json({ id: "<1@mg.example.com>", message: "Queued." }),
  );

  expect(await status).toBe(200);
  expect(await alerter!.exited).toBe(0);
});

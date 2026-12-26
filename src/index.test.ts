import { afterEach, beforeEach, expect, test } from "bun:test";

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

/** Starts the alerter and returns its host once it accepts requests. */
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

/** Stops the alerter and returns everything it logged. */
async function stopAndReadLogs(): Promise<string> {
  alerter!.kill();
  const [stdout, stderr] = await Promise.all([
    new Response(alerter!.stdout).text(),
    new Response(alerter!.stderr).text(),
  ]);
  return stdout + stderr;
}

function post(url: string): Promise<Response> {
  return fetch(url, { method: "POST", body: JSON.stringify(alert) });
}

test("sends when the URL has the right secret", async () => {
  const host = await start({ ALERTER_SECRET: SECRET });

  const response = await post(
    `http://komodo:${SECRET}@${host}/?to=a@example.com`,
  );

  expect(response.status).toBe(200);
  expect(mailgunRequests).toEqual(["/v3/mg.example.com/messages"]);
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
])("sends to an address with %s", async (_, to, expected) => {
  let recipients: unknown;
  mailgun.reload({
    async fetch(req) {
      recipients = ((await req.formData()) as FormData).getAll("to");
      return Response.json({ id: "<1@mg.example.com>", message: "Queued." });
    },
  });
  const host = await start({ ALERTER_SECRET: SECRET });

  const response = await post(`http://komodo:${SECRET}@${host}/?to=${to}`);

  expect(response.status).toBe(200);
  expect(recipients).toEqual(expected);
});

test("sends nothing when the secret is missing or wrong", async () => {
  const host = await start({ ALERTER_SECRET: SECRET });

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

test.each([
  ["unset", {}],
  ["empty", { ALERTER_SECRET: "" }],
  ["blank", { ALERTER_SECRET: "  " }],
])("refuses to start when the secret is %s", async (_, env) => {
  await expect(start(env)).rejects.toThrow(
    "Missing required environment variable: ALERTER_SECRET",
  );
  expect(alerter!.exitCode).not.toBe(0);
});

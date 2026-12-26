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
async function start(env: Record<string, string> = {}): Promise<string> {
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
  expect(await stopAndReadLogs()).not.toContain("unauthenticated");
});

test("sends nothing when the secret is missing or wrong", async () => {
  const host = await start({ ALERTER_SECRET: SECRET });

  // Without "to", which would be a 400 if it was read before the secret
  const missing = await post(`http://${host}/`);
  const wrong = await post(`http://komodo:nope@${host}/?to=a@example.com`);

  expect(missing.status).toBe(401);
  expect(wrong.status).toBe(401);
  expect(mailgunRequests).toEqual([]);
  const logs = await stopAndReadLogs();
  expect(logs).not.toContain(SECRET);
  expect(logs).not.toContain("nope");
});

test("sends with a warning at startup when no secret is set", async () => {
  const host = await start();

  const response = await post(`http://${host}/?to=a@example.com`);

  expect(response.status).toBe(200);
  expect(mailgunRequests).toHaveLength(1);
  expect(await stopAndReadLogs()).toContain("POST / is unauthenticated");
});

test("refuses to start when the secret is empty", async () => {
  await expect(start({ ALERTER_SECRET: "" })).rejects.toThrow(
    "ALERTER_SECRET is set but empty",
  );
  expect(alerter!.exitCode).not.toBe(0);
});

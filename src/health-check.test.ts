import { afterEach, describe, expect, test } from "bun:test";

// Runs the real script as a subprocess, as Docker does, against a fake Mailgun
// alerter.

let alerter: Bun.Server<undefined> | undefined;

afterEach(async () => {
  await alerter?.stop(true);
  alerter = undefined;
});

/** Starts a fake Mailgun alerter and returns its port. */
function serve(fetch: () => Response | Promise<Response>): number {
  alerter = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch });
  return alerter.port!;
}

async function check(env: Record<string, string>) {
  const script = Bun.spawn(
    [process.execPath, "--no-env-file", `${import.meta.dir}/health-check.ts`],
    // Only these variables, so it also shows that no other setting is needed
    { env, stdout: "pipe", stderr: "pipe" },
  );
  const [exitCode, stdout, stderr] = await Promise.all([
    script.exited,
    new Response(script.stdout).text(),
    new Response(script.stderr).text(),
  ]);
  return { exitCode, output: stdout + stderr };
}

test.each([
  ["the port", (port: number) => `${port}`],
  ["whitespace around the port", (port: number) => ` ${port} `],
])(
  "is healthy when the Mailgun alerter answers, with %s in PORT",
  async (_, value) => {
    const port = serve(() => Response.json({ status: "ok" }));

    expect(await check({ PORT: value(port) })).toEqual({
      exitCode: 0,
      output: "",
    });
  },
);

test("asks the Mailgun alerter directly when a proxy is set", async () => {
  const port = serve(() => Response.json({ status: "ok" }));
  // Nothing listens on port 1, so a request through it fails
  const proxy = "http://127.0.0.1:1";

  const { exitCode } = await check({
    PORT: `${port}`,
    HTTP_PROXY: proxy,
    http_proxy: proxy,
    NO_PROXY: "example.com",
    no_proxy: "example.com",
  });

  expect(exitCode).toBe(0);
});

describe("is unhealthy, and says why, when the Mailgun alerter", () => {
  test("answers with an error", async () => {
    const port = serve(() => new Response(null, { status: 500 }));

    expect(await check({ PORT: `${port}` })).toEqual({
      exitCode: 1,
      output: "The Mailgun alerter answered with 500\n",
    });
  });

  test("isn't listening", async () => {
    const port = serve(() => new Response());
    await alerter!.stop(true);

    const { exitCode, output } = await check({ PORT: `${port}` });

    expect(exitCode).toBe(1);
    expect(output).toStartWith("The Mailgun alerter didn't answer: ");
  });

  test("accepts the request but never answers", async () => {
    const port = serve(() => new Promise<Response>(() => {}));

    const { exitCode, output } = await check({ PORT: `${port}` });

    expect(exitCode).toBe(1);
    expect(output).toStartWith("The Mailgun alerter didn't answer: ");
  }, 10_000);
});

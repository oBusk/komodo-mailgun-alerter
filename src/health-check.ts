import { readPort } from "./settings.ts";

// Docker runs this in the container, see HEALTHCHECK in the Dockerfile. It exits
// with 0 when the Mailgun alerter responds, and otherwise with 1 and prints the
// reason.

const url = `http://127.0.0.1:${readPort(process.env)}/`;

// Bun's fetch would otherwise use HTTP_PROXY, even for this address
process.env.NO_PROXY = process.env.no_proxy = "127.0.0.1";

try {
  const { ok, status } = await fetch(url, {
    signal: AbortSignal.timeout(3000),
  });
  if (!ok) fail(`The Mailgun alerter answered with ${status}`);
} catch (err) {
  fail(`The Mailgun alerter didn't answer: ${(err as Error).message}`);
}

function fail(reason: string): never {
  console.error(reason);
  process.exit(1);
}

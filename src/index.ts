import type { Types } from "komodo_client";
import { createAuthCheck } from "./auth.ts";
import { type FormattedAlert, formatAlert } from "./format.ts";
import {
  createMailgunClient,
  MailgunError,
  type MailgunErrorReason,
} from "./mailgun.ts";

const MAILGUN_API_KEY = requireEnv("MAILGUN_API_KEY");
const MAILGUN_DOMAIN = requireEnv("MAILGUN_DOMAIN");
const MAILGUN_FROM = requireEnv("MAILGUN_FROM");

const mailgunClient = createMailgunClient({
  apiKey: MAILGUN_API_KEY,
  domain: MAILGUN_DOMAIN,
  url: process.env.MAILGUN_URL,
});

// Komodo sends an alert again after a 429 or 5xx, and only then
const errorStatus: Record<MailgunErrorReason, number> = {
  // Not Mailgun's own status, as a 401 would look like a wrong secret
  rejected: 422,
  "rate-limited": 429,
  unavailable: 502,
};

const KOMODO_URL = process.env.KOMODO_URL;
const PORT = Number(process.env.PORT) || 8080;
const checkAuth = createAuthCheck(process.env.MAILGUN_ALERTER_SECRET);

const server = Bun.serve({
  port: PORT,
  routes: {
    "/": {
      GET: () => Response.json({ status: "ok" }),
      POST: async (req) => {
        const unauthorized = checkAuth(req);
        if (unauthorized) return unauthorized;

        const to = parseRecipients(req.url);
        if (!to) {
          return Response.json(
            { error: 'Missing "to" query parameter' },
            { status: 400 },
          );
        }

        let alert: Types.Alert;
        try {
          alert = (await req.json()) as Types.Alert;
        } catch {
          return Response.json({ error: "Invalid JSON body" }, { status: 400 });
        }

        const komodoUrl =
          new URL(req.url).searchParams.get("komodo_url") || KOMODO_URL;

        let email: FormattedAlert;
        try {
          email = formatAlert(alert, { komodoUrl });
        } catch (err) {
          console.error("Could not read the alert:", err);
          return Response.json(
            { error: "The body is not a Komodo alert" },
            { status: 400 },
          );
        }

        try {
          await mailgunClient.send({ from: MAILGUN_FROM, to, ...email });
        } catch (err) {
          if (!(err instanceof MailgunError)) throw err;
          console.error("Mailgun send failed:", err);
          return Response.json(
            { error: `Failed to send email: ${err.message}` },
            { status: errorStatus[err.reason] },
          );
        }

        return Response.json({ success: true });
      },
    },
  },
  fetch() {
    return Response.json({ error: "Not found" }, { status: 404 });
  },
  error(error) {
    console.error("Unhandled error:", error);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  },
});

console.log(`komodo-mailgun-alerter listening on port ${PORT}`);

// Without a handler, a container ignores SIGTERM until Docker kills it
process.on("SIGTERM", async () => {
  // Waits for the emails being sent
  await server.stop();
  process.exit(0);
});

function parseRecipients(url: string): string[] | null {
  // A "+" in a query string normally means a space, but in an email address it
  // is far more likely to be a plus
  const query = new URL(url).search.replaceAll("+", "%2B");
  const param = new URLSearchParams(query).get("to");
  if (!param) return null;
  const recipients = param
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
  return recipients.length > 0 ? recipients : null;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

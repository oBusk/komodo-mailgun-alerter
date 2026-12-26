import type { Types } from "komodo_client";
import { createAuthCheck } from "./auth.ts";
import { formatAlert } from "./format.ts";
import { createMailgunClient } from "./mailgun.ts";

const MAILGUN_API_KEY = requireEnv("MAILGUN_API_KEY");
const MAILGUN_DOMAIN = requireEnv("MAILGUN_DOMAIN");
const MAILGUN_FROM = requireEnv("MAILGUN_FROM");

const mailgunClient = createMailgunClient({
  apiKey: MAILGUN_API_KEY,
  domain: MAILGUN_DOMAIN,
  url: process.env.MAILGUN_URL,
});

const KOMODO_URL = process.env.KOMODO_URL;
const PORT = Number(process.env.PORT) || 8080;

const ALERTER_SECRET = process.env.ALERTER_SECRET;
const checkAuth = createAuthCheck(ALERTER_SECRET);
if (ALERTER_SECRET === undefined) {
  console.warn(
    "Warning: ALERTER_SECRET is not set, so POST / is unauthenticated. Anyone who can reach this port can send email.",
  );
}

Bun.serve({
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

        const { subject, text, html } = formatAlert(alert, { komodoUrl });

        try {
          await mailgunClient.send({
            from: MAILGUN_FROM,
            to,
            subject,
            text,
            html,
          });
        } catch (err) {
          console.error("Mailgun send failed:", err);
          return Response.json(
            { error: "Failed to send email" },
            { status: 500 },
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

function parseRecipients(url: string): string[] | null {
  const param = new URL(url).searchParams.get("to");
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

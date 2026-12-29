import emailAddresses from "email-addresses";
import type { Types } from "komodo_client";
import { createAuthCheck } from "./auth.ts";
import { type FormattedAlert, formatAlert } from "./format.ts";
import {
  createMailgunClient,
  MailgunError,
  type MailgunErrorReason,
} from "./mailgun.ts";
import { readSettings } from "./settings.ts";

const settings = readSettings(process.env);
const checkAuth = createAuthCheck(settings.alerterSecret);
const mailgunClient = createMailgunClient({
  apiKey: settings.mailgunApiKey,
  domain: settings.mailgunDomain,
  url: settings.mailgunUrl,
});

// Komodo sends an alert again after a 429 or 5xx, and only then
const errorStatus: Record<MailgunErrorReason, number> = {
  // Not Mailgun's own status, as a 401 would look like a wrong secret
  rejected: 422,
  "rate-limited": 429,
  unavailable: 502,
};

const server = Bun.serve({
  port: settings.port,
  routes: {
    "/": {
      GET: () => Response.json({ status: "ok" }),
      POST: async (req) => {
        const unauthorized = checkAuth(req);
        if (unauthorized) return unauthorized;

        const to = readTo(req.url);
        if (!to) {
          return Response.json(
            { error: 'Missing "to" query parameter' },
            { status: 400 },
          );
        }
        const recipients = parseRecipients(to);
        if (!recipients) {
          return Response.json(
            { error: 'The "to" query parameter is not a valid recipient list' },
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
          new URL(req.url).searchParams.get("komodo_url") || settings.komodoUrl;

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
          await mailgunClient.send({
            from: settings.mailgunFrom,
            to: recipients,
            ...email,
          });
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

console.log(`komodo-mailgun-alerter listening on port ${settings.port}`);

// Without a handler, a container ignores SIGTERM until Docker kills it
process.on("SIGTERM", async () => {
  // Waits for the emails being sent
  await server.stop();
  process.exit(0);
});

function readTo(url: string): string | null {
  // A "+" in a query string normally means a space, but in an email address it
  // is far more likely to be a plus
  const query = new URL(url).search.replaceAll("+", "%2B");
  return new URLSearchParams(query).get("to");
}

/** Splits a list of recipients, each kept as written, or `null` if it's invalid. */
function parseRecipients(to: string): string[] | null {
  // Not its parseAddressList, as that leaves out the original text
  const list = emailAddresses({
    input: to,
    // Allows names such as "Åsa Öberg"
    rfc6532: true,
    // Refuses groups, such as "Ops: a@example.com, b@example.com;"
    startAt: "mailbox-list",
  });
  return list?.addresses.map(({ node }) => node!.tokens.trim()) ?? null;
}

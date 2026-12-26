export interface MailgunConfig {
  apiKey: string;
  domain: string;
  /**
   * API base URL. Defaults to the US region when missing or empty.
   * @see https://documentation.mailgun.com/docs/mailgun/api-reference/api-overview#base-url
   */
  url?: string;
}

/**
 * The form fields we use of Mailgun's "Send an email" request.
 * @see https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages
 */
export interface MailgunMessage {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export function createMailgunClient({ apiKey, domain, url }: MailgunConfig) {
  const baseUrl = url || "https://api.mailgun.net";
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/v3/${domain}/messages`;

  return {
    async send({ from, to, subject, text, html }: MailgunMessage) {
      const body = new FormData();
      body.append("from", from);
      // One field per recipient, as Mailgun recommends for names with commas
      for (const recipient of to) body.append("to", recipient);
      body.append("subject", subject);
      body.append("text", text);
      body.append("html", html);

      // Basic auth with the username "api":
      // https://documentation.mailgun.com/docs/mailgun/api-reference/mg-auth
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Basic ${btoa(`api:${apiKey}`)}` },
        body,
      });

      const responseBody = await response.text();
      if (!response.ok) {
        throw new Error(
          `Mailgun responded with ${response.status}: ${errorMessage(responseBody)}`,
        );
      }
      // A 200 from Mailgun's root page, so nothing was sent. Not documented by
      // Mailgun; mailgun.js has the same check.
      if (responseBody === "Mailgun Magnificent API") {
        throw new Error(`Incorrect Mailgun URL, got: ${responseBody}`);
      }
    },
  };
}

/**
 * Mailgun documents `{ message }` for errors, except for a 401, where no body is
 * specified. Falls back to the raw body.
 * @see https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages
 */
function errorMessage(body: string): string {
  try {
    return JSON.parse(body).message ?? body;
  } catch {
    return body;
  }
}

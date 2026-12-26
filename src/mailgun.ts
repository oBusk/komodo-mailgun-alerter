export interface MailgunConfig {
  apiKey: string;
  domain: string;
  /** API base URL. Defaults to the US region when missing or empty. */
  url?: string;
}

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
      for (const recipient of to) body.append("to", recipient);
      body.append("subject", subject);
      body.append("text", text);
      body.append("html", html);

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
      // Mailgun's root page answers 200 to anything, so nothing was sent.
      if (responseBody === "Mailgun Magnificent API") {
        throw new Error(`Incorrect Mailgun URL, got: ${responseBody}`);
      }
    },
  };
}

/** Mailgun usually answers with `{ message }`, but e.g. a 401 is plain text. */
function errorMessage(body: string): string {
  try {
    return JSON.parse(body).message ?? body;
  } catch {
    return body;
  }
}

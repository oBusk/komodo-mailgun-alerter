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

/**
 * Why an email wasn't sent:
 * - `rejected`: Mailgun or the URL would refuse the same request again
 * - `rate-limited`: Mailgun gets too many requests
 * - `unavailable`: Mailgun can't be reached or fails itself
 */
export type MailgunErrorReason = "rejected" | "rate-limited" | "unavailable";

export class MailgunError extends Error {
  override name = "MailgunError";

  constructor(
    readonly reason: MailgunErrorReason,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export function createMailgunClient({ apiKey, domain, url }: MailgunConfig) {
  const baseUrl = url || "https://api.mailgun.net";
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/v3/${domain}/messages`;

  return {
    /** Throws a {@link MailgunError} if Mailgun doesn't accept the message. */
    async send({ from, to, subject, text, html }: MailgunMessage) {
      if (!URL.canParse(endpoint)) {
        throw new MailgunError(
          "rejected",
          `Incorrect Mailgun URL, it can't be parsed: ${baseUrl}`,
        );
      }

      const authorization = basicAuth(apiKey);

      const body = new FormData();
      body.append("from", from);
      // One field per recipient, as Mailgun recommends for names with commas
      for (const recipient of to) body.append("to", recipient);
      body.append("subject", subject);
      body.append("text", text);
      body.append("html", html);

      let response: Response;
      let responseBody: string;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: { Authorization: authorization },
          body,
        });
        responseBody = await response.text();
      } catch (cause) {
        throw new MailgunError("unavailable", "Could not reach Mailgun", {
          cause,
        });
      }

      if (!response.ok) {
        throw new MailgunError(
          errorReason(response.status),
          `Mailgun responded with ${response.status}: ${errorMessage(responseBody)}`,
        );
      }
      // Mailgun answers with an ID when it accepts a message. Anything else is
      // another page, such as Mailgun's own root page, so nothing was sent.
      if (!parseObject(responseBody)?.id) {
        throw new MailgunError(
          "rejected",
          `Incorrect Mailgun URL, got: ${responseBody.slice(0, 200)}`,
        );
      }
    },
  };
}

function errorReason(status: number): MailgunErrorReason {
  if (status === 429) return "rate-limited";
  // 408 is a timeout, so it can work the next time
  if (status >= 400 && status < 500 && status !== 408) return "rejected";
  return "unavailable";
}

/**
 * Basic auth with the username "api".
 * @see https://documentation.mailgun.com/docs/mailgun/api-reference/mg-auth
 */
function basicAuth(apiKey: string): string {
  try {
    return `Basic ${btoa(`api:${apiKey}`)}`;
  } catch {
    throw new MailgunError(
      "rejected",
      "MAILGUN_API_KEY has a character that can't be in a key, maybe an invisible one",
    );
  }
}

function parseObject(body: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Mailgun documents `{ message }` for errors, except for a 401, where no body is
 * specified. Falls back to the raw body.
 * @see https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages
 */
function errorMessage(body: string): string {
  const message = parseObject(body)?.message;
  return typeof message === "string" ? message : body;
}

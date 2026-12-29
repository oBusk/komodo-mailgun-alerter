// Text in quotes, where a backslash escapes the next character
const QUOTED = /"(?:\\.|[^"\\])*"/g;
const RECIPIENT = new RegExp(`(?:${QUOTED.source}|[^,])+`, "g");

/**
 * Reads the recipients in the `to` parameter, which are separated by commas.
 * Throws an error that says what is wrong if there are none or quotes are missing.
 */
export function parseRecipients(url: string): string[] {
  // A "+" in a query string normally means a space, but in an email address it
  // is far more likely to be a plus
  const query = new URL(url).search.replaceAll("+", "%2B");
  const to = new URLSearchParams(query).get("to") ?? "";
  const unclosed = to.replace(QUOTED, "").includes('"');
  // With two quotes missing, the others can pair up around a whole recipient,
  // which would then be part of the next one's name and get no email
  const aroundRecipient = to
    .match(QUOTED)
    ?.some((quoted) => quoted.includes(",") && quoted.includes("@"));
  if (unclosed || aroundRecipient) {
    throw new Error(
      'Quotes in "to" must be closed, and can\'t have both a comma and an @ between them',
    );
  }
  const recipients = (to.match(RECIPIENT) ?? [])
    .map((recipient) => recipient.trim())
    .filter(Boolean);
  if (recipients.length === 0) throw new Error('Missing "to" query parameter');
  return recipients;
}

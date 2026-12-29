// Text in quotes, where a backslash escapes the next character. The quotes can't
// be in the middle of a word, as a quote that isn't closed would then pair up
// with the next recipient's, and make one recipient of the two.
const QUOTED = /(?<![^\s,<])"(?:\\.|[^"\\])*"(?![^\s,<@])/g;
const RECIPIENT = new RegExp(`(?:${QUOTED.source}|[^,])+`, "g");

/**
 * Reads the recipients in the `to` parameter, which are separated by commas.
 * Throws an error that says what is wrong if there are none or a quote is.
 */
export function parseRecipients(url: string): string[] {
  // A "+" in a query string normally means a space, but in an email address it
  // is far more likely to be a plus
  const query = new URL(url).search.replaceAll("+", "%2B");
  const to = new URLSearchParams(query).get("to") ?? "";
  if (to.replace(QUOTED, "").includes('"')) {
    throw new Error(
      'Each quote in "to" must be closed and can\'t be in the middle of a word. Write a quote inside a quoted name as \\".',
    );
  }
  const recipients = (to.match(RECIPIENT) ?? [])
    .map((recipient) => recipient.trim())
    .filter(Boolean);
  if (recipients.length === 0) throw new Error('Missing "to" query parameter');
  return recipients;
}

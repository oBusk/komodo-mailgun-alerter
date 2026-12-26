import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Creates a check for HTTP Basic auth, with the secret as password and any
 * username. The check returns the 401 response to send, or `null` if the
 * request may proceed. Throws if the secret is missing, blank or an unresolved
 * Komodo variable.
 */
export function createAuthCheck(
  secret: string | undefined,
): (req: Request) => Response | null {
  if (!secret?.trim()) {
    throw new Error(
      "Missing required environment variable: MAILGUN_ALERTER_SECRET. Generate a value with: openssl rand -hex 32",
    );
  }
  // Komodo leaves unknown variables as they are, in the alerter URL too, so
  // this would otherwise work with a secret that anyone can guess
  if (/^\[\[.*\]\]$/.test(secret.trim())) {
    throw new Error(
      "MAILGUN_ALERTER_SECRET is an unresolved Komodo variable. Check that the variable exists in Komodo and that its name is spelled correctly.",
    );
  }

  const expected = sha256(secret);

  return (req) => {
    const password = parseBasicPassword(req.headers.get("authorization"));
    // Hashing gives equal lengths, so the comparison doesn't leak the length
    if (password !== null && timingSafeEqual(sha256(password), expected)) {
      return null;
    }
    return Response.json(
      { error: "Unauthorized" },
      {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="komodo-mailgun-alerter"' },
      },
    );
  };
}

function parseBasicPassword(header: string | null): string | null {
  const encoded = header?.match(/^Basic +(\S+)$/i)?.[1];
  if (!encoded) return null;
  const credentials = Buffer.from(encoded, "base64").toString("utf8");
  // The username can't contain a colon, but the password can
  const colon = credentials.indexOf(":");
  return colon === -1 ? null : credentials.slice(colon + 1);
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

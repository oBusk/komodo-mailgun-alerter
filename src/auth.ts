import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Creates a check for HTTP Basic auth, with the secret as password and any
 * username. The check returns the 401 response to send, or `null` if the
 * request may proceed. Without a secret, every request may proceed.
 */
export function createAuthCheck(
  secret: string | undefined,
): (req: Request) => Response | null {
  if (secret === undefined) return () => null;

  // A variable that is set but blank is a mistake, not a choice to disable auth
  if (!secret.trim()) {
    throw new Error(
      "ALERTER_SECRET is set but empty. Set it to a secret, or remove it to disable authentication.",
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

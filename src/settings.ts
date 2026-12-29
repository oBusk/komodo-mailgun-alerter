import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";

export interface Settings {
  mailgunApiKey: string;
  mailgunDomain: string;
  mailgunFrom: string;
  alerterSecret: string;
  mailgunUrl?: string;
  komodoUrl?: string;
  port: number;
}

type Env = Record<string, string | undefined>;

/** The settings that can be in a file, whose path is then in `<name>_FILE`. */
const secrets = ["MAILGUN_API_KEY", "MAILGUN_ALERTER_SECRET"];

/**
 * Reads and checks all settings. Throws an error that names the setting that is
 * missing or invalid, but never its value, as that can be or contain a secret.
 * Only the path of a secret's file is included.
 */
export function readSettings(processEnv: Env): Settings {
  const env = readSecretFiles(processEnv);
  return {
    mailgunApiKey: readApiKey(env, "MAILGUN_API_KEY"),
    mailgunDomain: readRequired(env, "MAILGUN_DOMAIN"),
    mailgunFrom: readRequired(env, "MAILGUN_FROM"),
    alerterSecret: readRequired(
      env,
      "MAILGUN_ALERTER_SECRET",
      "Generate a value with: openssl rand -hex 32",
    ),
    mailgunUrl: readApiUrl(env, "MAILGUN_URL"),
    komodoUrl: readUrl(env, "KOMODO_URL"),
    port: readPort(env),
  };
}

/**
 * Returns the variables with each secret that is in a file filled in, so that it
 * gets the same checks as one that is set directly.
 */
function readSecretFiles(env: Env): Env {
  const filled = { ...env };
  for (const name of secrets) {
    const fileVariable = `${name}_FILE`;
    const path = readValue(env, fileVariable);
    if (path === undefined) continue;
    if (readValue(env, name) !== undefined) {
      throw new Error(
        `Both ${name} and ${fileVariable} are set. Remove one of them.`,
      );
    }
    filled[name] = readSecretFile(path, fileVariable);
  }
  return filled;
}

function readSecretFile(path: string, fileVariable: string): string {
  // Without the path, as it can be the secret itself, set in the wrong variable
  if (!isAbsolute(path)) {
    throw new Error(
      `${fileVariable} must be the absolute path of a file, such as /run/secrets/example.`,
    );
  }
  let content: string;
  try {
    content = readFileSync(path, "utf8").trim();
  } catch (err) {
    throw new Error(
      `Could not read ${path}, set in ${fileVariable}: ${(err as Error).message}`,
      { cause: err },
    );
  }
  if (!content) throw new Error(`${path}, set in ${fileVariable}, is empty.`);
  return content;
}

function readRequired(env: Env, name: string, hint?: string): string {
  const value = readValue(env, name);
  if (value === undefined) {
    const names = secrets.includes(name) ? `${name} or ${name}_FILE` : name;
    const message = `Missing required environment variable: ${names}`;
    throw new Error(hint ? `${message}. ${hint}` : message);
  }
  return value;
}

function readApiKey(env: Env, name: string): string {
  const value = readRequired(env, name);
  // Only visible ASCII, as others can't be sent or are a mistake when pasting
  if (!/^[!-~]+$/.test(value)) {
    throw new Error(
      `${name} has a character that can't be in a key, maybe an invisible one.`,
    );
  }
  return value;
}

/**
 * An API's base URL. The path added to it isn't part of the request's path after
 * a query or fragment. KOMODO_URL gets a path too, but opens in a browser, where
 * a login redirect such as `?redirect=https://komodo.example.com` can use it.
 */
function readApiUrl(env: Env, name: string): string | undefined {
  const url = readUrl(env, name);
  if (url && /[?#]/.test(url)) {
    throw new Error(`${name} can't have a ? or #, as a path is added to it.`);
  }
  return url;
}

function readUrl(env: Env, name: string): string | undefined {
  const value = readValue(env, name);
  if (value === undefined) return undefined;
  const url = URL.parse(value);
  if (url?.protocol !== "http:" && url?.protocol !== "https:") {
    throw new Error(
      `${name} must be a URL that starts with http:// or https://.`,
    );
  }
  // Not the value itself, as parsing also accepts one with spaces around it
  return url.href;
}

/**
 * The port to listen on, 8080 by default. Separate from `readSettings`, as the
 * health check needs only this one. Throws an error if it is invalid.
 */
export function readPort(env: Env): number {
  const name = "PORT";
  const value = readValue(env, name);
  if (value === undefined) return 8080;
  const port = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  if (port < 1 || port > 65535) {
    throw new Error(`${name} must be a whole number from 1 to 65535.`);
  }
  return port;
}

/** The value as it was set, or `undefined` if it's missing or blank. */
function readValue(env: Env, name: string): string | undefined {
  const value = env[name];
  if (!value?.trim()) return undefined;
  // Komodo leaves unknown variables as they are. It does so in the Alerter URL
  // too, so the secret would otherwise work, with a value anyone can guess.
  if (/\[\[.*\]\]/.test(value)) {
    throw new Error(
      `${name} has an unresolved Komodo variable. Check that the variable exists in Komodo and that its name is spelled correctly.`,
    );
  }
  return value;
}

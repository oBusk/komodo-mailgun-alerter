import { describe, expect, test } from "bun:test";
import { createAuthCheck } from "./auth.ts";

const SECRET = "s3cret:with:colons-åäö";

function basic(credentials: string): string {
  return `Basic ${Buffer.from(credentials).toString("base64")}`;
}

function request(authorization?: string): Request {
  return new Request("http://localhost/", {
    method: "POST",
    headers: authorization === undefined ? {} : { authorization },
  });
}

describe("with a secret", () => {
  const check = createAuthCheck(SECRET);

  test.each([
    ["the documented username", basic(`komodo:${SECRET}`)],
    ["another username", basic(`someone:${SECRET}`)],
    ["an empty username", basic(`:${SECRET}`)],
    ["a lowercase scheme", basic(`komodo:${SECRET}`).replace("Basic", "basic")],
  ])("accepts the secret with %s", (_, authorization) => {
    expect(check(request(authorization))).toBeNull();
  });

  test.each([
    ["no header", undefined],
    ["an empty header", ""],
    ["a wrong password", basic("komodo:wrong")],
    ["an empty password", basic("komodo:")],
    ["only the start of the secret", basic("komodo:s3cret")],
    ["only the end of the secret", basic("komodo:colons-åäö")],
    ["the secret with extra characters", basic(`komodo:${SECRET}x`)],
    ["the secret as username", basic("s3cret:")],
    ["no colon", basic("s3cret")],
    ["no credentials", "Basic"],
    ["invalid base64", "Basic !!!"],
    ["another scheme", basic(`komodo:${SECRET}`).replace("Basic", "Bearer")],
  ])("rejects %s", async (_, authorization) => {
    const response = check(request(authorization));

    expect(response?.status).toBe(401);
    expect(response?.headers.get("www-authenticate")).toStartWith("Basic ");
    expect(await response?.json()).toEqual({ error: "Unauthorized" });
  });
});

test("accepts every request without a secret", () => {
  const check = createAuthCheck(undefined);

  expect(check(request())).toBeNull();
  expect(check(request(basic("komodo:anything")))).toBeNull();
});

test.each(["", "   ", "\t\n"])("refuses the blank secret %j", (secret) => {
  expect(() => createAuthCheck(secret)).toThrow("ALERTER_SECRET");
});

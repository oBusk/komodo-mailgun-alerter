import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createMailgunClient } from "./mailgun.ts";

interface ReceivedRequest {
  method: string;
  path: string;
  authorization: string | null;
  contentType: string | null;
  form: FormData;
}

const message = {
  from: "Komodo Alerts <alerts@mg.example.com>",
  to: ["alice@example.com"],
  subject: "[CRITICAL] Räksmörgås",
  text: "Plain body",
  html: "<p>HTML body</p>",
};

let received: ReceivedRequest[];
// Responses follow https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages
let respond: () => Response;
let server: Bun.Server<undefined>;

beforeEach(() => {
  received = [];
  respond = () =>
    Response.json({
      id: "<20260101000000.1.ABC@mg.example.com>",
      message: "Queued. Thank you.",
    });
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      received.push({
        method: req.method,
        path: new URL(req.url).pathname,
        authorization: req.headers.get("authorization"),
        contentType: req.headers.get("content-type"),
        form: (await req.formData()) as FormData,
      });
      return respond();
    },
  });
});

afterEach(() => server.stop(true));

function client(url = `http://127.0.0.1:${server.port}`) {
  return createMailgunClient({
    apiKey: "key-secret",
    domain: "mg.example.com",
    url,
  });
}

describe("sending a message", () => {
  test("posts the message to the domain as an authenticated form", async () => {
    await client().send(message);

    expect(received).toHaveLength(1);
    const request = received[0]!;
    expect(request.method).toBe("POST");
    expect(request.path).toBe("/v3/mg.example.com/messages");
    // base64 of "api:key-secret"
    expect(request.authorization).toBe("Basic YXBpOmtleS1zZWNyZXQ=");
    expect(request.contentType).toStartWith("multipart/form-data; boundary=");
    expect(request.form.get("from")).toBe(
      "Komodo Alerts <alerts@mg.example.com>",
    );
    expect(request.form.get("to")).toBe("alice@example.com");
    expect(request.form.get("subject")).toBe("[CRITICAL] Räksmörgås");
    expect(request.form.get("text")).toBe("Plain body");
    expect(request.form.get("html")).toBe("<p>HTML body</p>");
  });

  test("sends each recipient as its own form field", async () => {
    await client().send({
      ...message,
      to: ["alice@example.com", "Bob, Ops <bob@example.com>"],
    });

    expect(received[0]!.form.getAll("to")).toEqual([
      "alice@example.com",
      "Bob, Ops <bob@example.com>",
    ]);
  });

  // A path prefix is used because Bun's fetch itself collapses a leading "//",
  // which would hide a badly joined URL.
  test.each(["/proxy", "/proxy/"])(
    "keeps the base URL's path when it is %p",
    async (path) => {
      await client(`http://127.0.0.1:${server.port}${path}`).send(message);

      expect(received[0]!.path).toBe("/proxy/v3/mg.example.com/messages");
    },
  );
});

describe("failing to send", () => {
  test("rejects with the status and Mailgun's message", async () => {
    respond = () =>
      Response.json(
        {
          message:
            "to parameter is not a valid address. please check documentation",
        },
        { status: 400 },
      );

    await expect(client().send(message)).rejects.toThrow(
      "Mailgun responded with 400: to parameter is not a valid address. please check documentation",
    );
  });

  test("rejects with the status and a plain-text response body", async () => {
    // Mailgun documents no JSON body for a 401, unlike its other errors.
    respond = () => new Response("Forbidden", { status: 401 });

    await expect(client().send(message)).rejects.toThrow(
      "Mailgun responded with 401: Forbidden",
    );
  });

  test("rejects when the URL reaches Mailgun's root page instead of the API", async () => {
    respond = () => new Response("Mailgun Magnificent API");

    await expect(client().send(message)).rejects.toThrow(
      "Mailgun Magnificent API",
    );
  });

  test("rejects when Mailgun is unreachable, without exposing the API key", async () => {
    const mailgun = client();
    await server.stop(true);

    const error = await mailgun.send(message).then(
      () => null,
      (err: unknown) => err,
    );

    expect(error).toBeInstanceOf(Error);
    const logged = Bun.inspect(error);
    expect(logged).not.toContain("key-secret");
    expect(logged).not.toContain("YXBpOmtleS1zZWNyZXQ=");
  });
});

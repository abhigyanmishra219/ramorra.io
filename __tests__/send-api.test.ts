import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/services/messages", () => ({
  defaultMessageStore: {
    hasMessageId: vi.fn().mockResolvedValue(false),
    recordIncomingMessage: vi.fn(),
    recordOutgoingMessage: vi.fn().mockResolvedValue({}),
    applyStatusUpdate: vi.fn().mockResolvedValue({ updated: false }),
    listMessages: vi.fn(),
    clear: vi.fn().mockResolvedValue(undefined),
  },
}));

import { POST as sendTextPost } from "@/app/api/whatsapp/send/route";
import { POST as sendTemplatePost } from "@/app/api/whatsapp/template/route";
import { defaultMessageStore } from "@/services/messages";

const TEST_TOKEN = "test-secret-whatsapp-token-12345";
const TEST_PHONE_ID = "1504833259377136";
const TEST_API_VERSION = "v26.0";

function makeJsonRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("WhatsApp Messaging API Routes & Security", () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env.WHATSAPP_TOKEN = TEST_TOKEN;
    process.env.WHATSAPP_PHONE_NUMBER_ID = TEST_PHONE_ID;
    process.env.WHATSAPP_API_VERSION = TEST_API_VERSION;
    await defaultMessageStore.clear();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    await defaultMessageStore.clear();
    vi.restoreAllMocks();
  });

  it("1. sends a valid text message through Meta Cloud API with Bearer auth", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          messaging_product: "whatsapp",
          contacts: [{ input: "919555536312", wa_id: "919555536312" }],
          messages: [{ id: "wamid.test.12345" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
      to: "+919555536312",
      message: "Hello from automated test",
    });

    const res = await sendTextPost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data).toEqual({
      messagingProduct: "whatsapp",
      recipientWaId: "919555536312",
      messageId: "wamid.test.12345",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(
      `https://graph.facebook.com/${TEST_API_VERSION}/${TEST_PHONE_ID}/messages`
    );
    expect(calledInit.method).toBe("POST");
    expect((calledInit.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${TEST_TOKEN}`
    );
    expect(JSON.parse(calledInit.body as string)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "919555536312",
      type: "text",
      text: { body: "Hello from automated test" },
    });
    expect(JSON.stringify(json)).not.toContain(TEST_TOKEN);
  });

  it("2. rejects invalid recipient phone numbers with 400 before calling Meta", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const invalidPhone of ["", "abc", "123", "+01234567", "+91 95555 36312"]) {
      const req = makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
        to: invalidPhone,
        message: "Valid message",
      });
      const res = await sendTextPost(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("INVALID_RECIPIENT");
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("3. rejects empty, whitespace-only, oversized messages, and malformed JSON", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const emptyMsg of ["", "   \n\t  "]) {
      const req = makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
        to: "+919555536312",
        message: emptyMsg,
      });
      const res = await sendTextPost(req);
      const json = await res.json();
      expect(res.status).toBe(400);
      expect(json.error.code).toBe("INVALID_MESSAGE");
    }

    const longReq = makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
      to: "+919555536312",
      message: "a".repeat(4097),
    });
    const longRes = await sendTextPost(longReq);
    expect(longRes.status).toBe(400);
    expect((await longRes.json()).error.code).toBe("MESSAGE_TOO_LONG");

    const badJsonReq = makeJsonRequest(
      "http://localhost:3000/api/whatsapp/send",
      "{not-json"
    );
    const badJsonRes = await sendTextPost(badJsonReq);
    expect(badJsonRes.status).toBe(400);
    expect((await badJsonRes.json()).error.code).toBe("INVALID_JSON");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("4. returns 500 CONFIGURATION_ERROR when WHATSAPP_TOKEN is missing", async () => {
    delete process.env.WHATSAPP_TOKEN;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const req = makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
      to: "+919555536312",
      message: "Test without token",
    });
    const res = await sendTextPost(req);
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("CONFIGURATION_ERROR");
    expect(json.error.message).toContain("WHATSAPP_TOKEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("5. handles expired or invalid Meta tokens without leaking credentials", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            message: `Authentication Error (token ${TEST_TOKEN})`,
            type: "OAuthException",
            code: 190,
            fbtrace_id: "AdkuRMrTiT9MUmHO11EjjbI",
          },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
      to: "+919555536312",
      message: "Test expired token",
    });
    const res = await sendTextPost(req);
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("WHATSAPP_API_ERROR");
    expect(json.error.details.metaCode).toBe(190);
    expect(json.error.details.fbtraceId).toBe("AdkuRMrTiT9MUmHO11EjjbI");
    expect(JSON.stringify(json)).not.toContain(TEST_TOKEN);

    for (const call of errorSpy.mock.calls) {
      expect(JSON.stringify(call)).not.toContain(TEST_TOKEN);
    }
  });

  it("6. handles Meta API errors (400, 429, network failures) and template errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              message: "(#131030) Recipient phone number not in allowed list",
              type: "OAuthException",
              code: 131030,
              fbtrace_id: "trace-131030",
            },
          }),
          { status: 400 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              message: "Rate limit hit",
              type: "OAuthException",
              code: 130429,
            },
          }),
          { status: 429 }
        )
      )
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              message: "(#132001) Template name does not exist in the translation",
              type: "OAuthException",
              code: 132001,
              fbtrace_id: "trace-132001",
            },
          }),
          { status: 404 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const r1 = await sendTextPost(
      makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
        to: "+9555536312",
        message: "Test",
      })
    );
    expect(r1.status).toBe(400);
    expect((await r1.json()).error.details.metaCode).toBe(131030);

    const r2 = await sendTextPost(
      makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
        to: "+919555536312",
        message: "Test",
      })
    );
    expect(r2.status).toBe(429);

    const r3 = await sendTextPost(
      makeJsonRequest("http://localhost:3000/api/whatsapp/send", {
        to: "+919555536312",
        message: "Test",
      })
    );
    expect(r3.status).toBe(502);

    const r4 = await sendTemplatePost(
      makeJsonRequest("http://localhost:3000/api/whatsapp/template", {
        to: "+919555536312",
        templateName: "nonexistent_template",
        languageCode: "en_US",
      })
    );
    expect(r4.status).toBe(404);
    expect((await r4.json()).error.details.metaCode).toBe(132001);
  });
});

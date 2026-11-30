import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("@/services/messages", () => ({
  defaultMessageStore: {
    hasMessageId: async () => false,
    recordIncomingMessage: async (msg: { messageId: string }) => ({
      stored: true,
      record: { id: msg.messageId },
    }),
    recordOutgoingMessage: async () => ({}),
    applyStatusUpdate: async () => ({ updated: true }),
    listMessages: async () => ({
      messages: [],
      pagination: { page: 1, limit: 25, total: 0, totalPages: 1, hasMore: false },
    }),
    clear: async () => undefined,
  },
}));

import {
  GET as webhookGet,
  POST as webhookPost,
} from "@/app/api/whatsapp/webhook/route";
import { defaultMessageStore } from "@/services/messages";
import { defaultWebhookDeduplicationStore } from "@/webhooks/whatsapp";

const TEST_VERIFY_TOKEN = "test-webhook-verify-token-999";
const TEST_APP_SECRET = "test-meta-app-secret-abcdef";

function signPayload(rawBody: string, secret = TEST_APP_SECRET): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

describe("WhatsApp Webhook Verification & Event Processing", () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env.WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
    process.env.META_APP_SECRET = TEST_APP_SECRET;
    defaultWebhookDeduplicationStore.clear();
    await defaultMessageStore.clear();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    defaultWebhookDeduplicationStore.clear();
    await defaultMessageStore.clear();
    vi.restoreAllMocks();
  });

  it("8. verifies valid hub.verify_token and rejects invalid verification tokens", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const validReq = new NextRequest(
      `http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=challenge_xyz`
    );
    const validRes = await webhookGet(validReq);
    expect(validRes.status).toBe(200);
    expect(await validRes.text()).toBe("challenge_xyz");

    const trimmedValidReq = new NextRequest(
      `http://localhost:3000/api/whatsapp/webhook?hub.mode=%20subscribe%20&hub.verify_token=%20${TEST_VERIFY_TOKEN}%20&hub.challenge=challenge_trimmed`
    );
    const trimmedValidRes = await webhookGet(trimmedValidReq);
    expect(trimmedValidRes.status).toBe(200);
    expect(await trimmedValidRes.text()).toBe("challenge_trimmed");

    const badTokenReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=challenge_xyz"
    );
    const badTokenRes = await webhookGet(badTokenReq);
    expect(badTokenRes.status).toBe(403);

    const badModeReq = new NextRequest(
      `http://localhost:3000/api/whatsapp/webhook?hub.mode=unsubscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=challenge_xyz`
    );
    const badModeRes = await webhookGet(badModeReq);
    expect(badModeRes.status).toBe(403);

    const badTokenNoChallengeReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong_token"
    );
    const badTokenNoChallengeRes = await webhookGet(badTokenNoChallengeReq);
    expect(badTokenNoChallengeRes.status).toBe(403);

    const missingParamsReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe"
    );
    const missingParamsRes = await webhookGet(missingParamsReq);
    expect(missingParamsRes.status).toBe(400);

    const allLogs = [...infoSpy.mock.calls, ...warnSpy.mock.calls]
      .map((call) => String(call[0]))
      .join("\n");
    expect(allLogs).not.toContain(TEST_VERIFY_TOKEN);
    expect(allLogs).not.toContain("wrong_token");

    const parsedWarnLogs = warnSpy.mock.calls.map(
      (call) =>
        JSON.parse(String(call[0])) as {
          level: string;
          message: string;
          metadata?: Record<string, unknown>;
        }
    );

    const rejectedLogs = parsedWarnLogs.filter(
      (entry) =>
        entry.message ===
        "Webhook verification rejected due to invalid mode or token"
    );
    expect(rejectedLogs).toHaveLength(3);
    expect(rejectedLogs[0].metadata).toMatchObject({
      envVarPresent: true,
      modeMatches: true,
      verifyMatch: false,
    });
    expect(rejectedLogs[1].metadata).toMatchObject({
      envVarPresent: true,
      modeMatches: false,
      verifyMatch: true,
    });
    expect(rejectedLogs[2].metadata).toMatchObject({
      envVarPresent: true,
      modeMatches: true,
      verifyMatch: false,
    });

    const parsedInfoLogs = infoSpy.mock.calls.map(
      (call) =>
        JSON.parse(String(call[0])) as {
          message: string;
          metadata?: Record<string, unknown>;
        }
    );
    expect(parsedInfoLogs[0].metadata).toMatchObject({
      envVarPresent: true,
      modeMatches: true,
      verifyMatch: true,
    });
  });

  it("9. rejects POST webhook requests with missing, malformed, or invalid X-Hub-Signature-256", async () => {
    const rawBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [],
    });

    const missingSigReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: rawBody,
      }
    );
    expect((await webhookPost(missingSigReq)).status).toBe(401);

    const malformedSigReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": "md5=1234",
        },
        body: rawBody,
      }
    );
    expect((await webhookPost(malformedSigReq)).status).toBe(401);

    const wrongSigReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": signPayload(rawBody, "wrong-app-secret"),
        },
        body: rawBody,
      }
    );
    expect((await webhookPost(wrongSigReq)).status).toBe(401);
  });

  it("7 & 10 & 11. processes incoming text/unsupported messages, status updates, and skips duplicates", async () => {
    const rawBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_1",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "15551524648",
                  phone_number_id: "1504833259377136",
                },
                contacts: [
                  { profile: { name: "Ramorra Tester" }, wa_id: "919555536312" },
                ],
                messages: [
                  {
                    from: "919555536312",
                    id: "wamid.in.text.1",
                    timestamp: "1710000000",
                    type: "text",
                    text: { body: "Hello from WhatsApp" },
                  },
                  {
                    from: "919555536312",
                    id: "wamid.in.image.1",
                    timestamp: "1710000001",
                    type: "image",
                    image: { id: "media_123" },
                  },
                ],
                statuses: [
                  {
                    id: "wamid.out.1",
                    status: "sent",
                    timestamp: "1710000002",
                    recipient_id: "919555536312",
                  },
                  {
                    id: "wamid.out.1",
                    status: "delivered",
                    timestamp: "1710000003",
                    recipient_id: "919555536312",
                  },
                  {
                    id: "wamid.out.1",
                    status: "read",
                    timestamp: "1710000004",
                    recipient_id: "919555536312",
                  },
                  {
                    id: "wamid.out.2",
                    status: "failed",
                    timestamp: "1710000005",
                    recipient_id: "919555536312",
                    errors: [
                      {
                        code: 131047,
                        title: "Re-engagement message",
                        message: "More than 24 hours have passed",
                        type: "OAuthException",
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const sig = signPayload(rawBody);
    const firstReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": sig,
        },
        body: rawBody,
      }
    );

    const firstRes = await webhookPost(firstReq);
    const firstJson = await firstRes.json();

    expect(firstRes.status).toBe(200);
    expect(firstJson.success).toBe(true);
    expect(firstJson.data.processedMessages).toHaveLength(2);
    expect(firstJson.data.processedMessages[0]).toMatchObject({
      messageId: "wamid.in.text.1",
      from: "919555536312",
      senderName: "Ramorra Tester",
      type: "text",
      text: "Hello from WhatsApp",
      timestamp: "1710000000",
      supported: true,
    });
    expect(firstJson.data.processedMessages[1]).toMatchObject({
      messageId: "wamid.in.image.1",
      from: "919555536312",
      type: "image",
      text: null,
      supported: false,
    });
    expect(firstJson.data.unsupportedMessageCount).toBe(1);
    expect(firstJson.data.statusUpdatesCount).toBe(4);
    expect(firstJson.data.duplicateMessageIds).toEqual([]);

    // Re-send exact same webhook delivery to verify duplicate suppression
    const duplicateReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": sig,
        },
        body: rawBody,
      }
    );
    const dupRes = await webhookPost(duplicateReq);
    const dupJson = await dupRes.json();

    expect(dupRes.status).toBe(200);
    expect(dupJson.data.processedMessages).toEqual([]);
    expect(dupJson.data.duplicateMessageIds).toEqual([
      "wamid.in.text.1",
      "wamid.in.image.1",
    ]);
    expect(dupJson.data.statusUpdatesCount).toBe(0);
  });
});

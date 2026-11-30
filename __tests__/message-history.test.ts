import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

import { GET as historyGet } from "@/app/api/whatsapp/history/route";
import { POST as sendTextPost } from "@/app/api/whatsapp/send/route";
import { POST as webhookPost } from "@/app/api/whatsapp/webhook/route";
import { createMessageStore, defaultMessageStore } from "@/services/messages";
import {
  createWebhookDeduplicationStore,
  createWhatsAppWebhookProcessor,
  defaultWebhookDeduplicationStore,
} from "@/webhooks/whatsapp";

const TEST_TOKEN = "test-whatsapp-token-history";
const TEST_PHONE_ID = "1504833259377136";
const TEST_API_VERSION = "v26.0";
const TEST_APP_SECRET = "test-meta-app-secret-history";

function signBody(body: string): string {
  return `sha256=${createHmac("sha256", TEST_APP_SECRET).update(body).digest("hex")}`;
}

describe("Message Persistence, Incoming History & Status Updates", () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env.WHATSAPP_TOKEN = TEST_TOKEN;
    process.env.WHATSAPP_PHONE_NUMBER_ID = TEST_PHONE_ID;
    process.env.WHATSAPP_API_VERSION = TEST_API_VERSION;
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

  it("persists incoming and outgoing messages across store reloads and deduplicates by wamid", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-store-test-"));
    const tempFile = path.join(tempDir, "messages.json");

    try {
      const storeA = createMessageStore({ filePath: tempFile });
      const dedupA = createWebhookDeduplicationStore();
      const processorA = createWhatsAppWebhookProcessor({
        deduplicationStore: dedupA,
        messageStore: storeA,
      });

      await storeA.recordOutgoingMessage({
        messageId: "wamid.out.persist.1",
        phoneNumber: "919555536312",
        messageType: "text",
        text: "Outbound hello",
        status: "accepted",
      });

      await processorA.processPayload({
        object: "whatsapp_business_account",
        entry: [
          {
            id: "waba_1",
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  contacts: [
                    { profile: { name: "Alice" }, wa_id: "919555536312" },
                  ],
                  messages: [
                    {
                      from: "919555536312",
                      id: "wamid.in.persist.1",
                      timestamp: "1710000100",
                      type: "text",
                      text: { body: "Inbound reply" },
                    },
                  ],
                  statuses: [
                    {
                      id: "wamid.out.persist.1",
                      status: "delivered",
                      timestamp: "1710000105",
                      recipient_id: "919555536312",
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      // Simulate fresh server restart with empty in-memory dedup & new store reading same file
      const storeB = createMessageStore({ filePath: tempFile });
      const dedupB = createWebhookDeduplicationStore();
      const processorB = createWhatsAppWebhookProcessor({
        deduplicationStore: dedupB,
        messageStore: storeB,
      });

      // Duplicate incoming webhook delivery after restart should be suppressed by store wamid check
      const dupResult = await processorB.processPayload({
        object: "whatsapp_business_account",
        entry: [
          {
            id: "waba_1",
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  messages: [
                    {
                      from: "919555536312",
                      id: "wamid.in.persist.1",
                      timestamp: "1710000100",
                      type: "text",
                      text: { body: "Inbound reply" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      expect(dupResult.processedMessages).toEqual([]);
      expect(dupResult.duplicateMessageIds).toEqual(["wamid.in.persist.1"]);

      const listed = await storeB.listMessages();
      expect(listed).toHaveLength(2);
      expect(listed[0]).toMatchObject({
        direction: "incoming",
        messageId: "wamid.in.persist.1",
        phoneNumber: "919555536312",
        senderName: "Alice",
        text: "Inbound reply",
        status: "received",
      });
      expect(listed[1]).toMatchObject({
        direction: "outgoing",
        messageId: "wamid.out.persist.1",
        phoneNumber: "919555536312",
        text: "Outbound hello",
        status: "delivered",
      });
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes incoming and outgoing messages in GET /api/whatsapp/history without secrets", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          messaging_product: "whatsapp",
          contacts: [{ input: "919555536312", wa_id: "919555536312" }],
          messages: [{ id: "wamid.out.route.1" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const sendReq = new NextRequest("http://localhost:3000/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: "+919555536312", message: "Hi there" }),
    });
    expect((await sendTextPost(sendReq)).status).toBe(200);

    const webhookBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_1",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                contacts: [{ profile: { name: "Bob" }, wa_id: "919555536312" }],
                messages: [
                  {
                    from: "919555536312",
                    id: "wamid.in.route.1",
                    timestamp: "1710000200",
                    type: "text",
                    text: { body: "Received via webhook" },
                  },
                ],
                statuses: [
                  {
                    id: "wamid.out.route.1",
                    status: "read",
                    timestamp: "1710000205",
                    recipient_id: "919555536312",
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const webhookReq = new NextRequest(
      "http://localhost:3000/api/whatsapp/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": signBody(webhookBody),
        },
        body: webhookBody,
      }
    );
    expect((await webhookPost(webhookReq)).status).toBe(200);

    const historyRes = await historyGet();
    expect(historyRes.status).toBe(200);
    const historyJson = await historyRes.json();

    expect(historyJson.success).toBe(true);
    expect(historyJson.data.messages).toHaveLength(2);
    expect(historyJson.data.messages[0]).toMatchObject({
      direction: "incoming",
      messageId: "wamid.in.route.1",
      phoneNumber: "919555536312",
      senderName: "Bob",
      text: "Received via webhook",
      status: "received",
    });
    expect(historyJson.data.messages[1]).toMatchObject({
      direction: "outgoing",
      messageId: "wamid.out.route.1",
      phoneNumber: "919555536312",
      text: "Hi there",
      status: "read",
    });

    const serialized = JSON.stringify(historyJson);
    expect(serialized).not.toContain(TEST_TOKEN);
    expect(serialized).not.toContain(TEST_APP_SECRET);
  });
});

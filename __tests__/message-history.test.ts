import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { StoredWhatsAppMessage } from "@/types";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

const inMemoryMockDocs: StoredWhatsAppMessage[] = [];

vi.mock("@/lib/db/mongodb", () => ({
  connectToDatabase: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/models/WhatsAppMessage", () => {
  const findExisting = (query: Record<string, unknown>) =>
    inMemoryMockDocs.find((doc) =>
      Object.entries(query).every(
        ([k, v]) => (doc as unknown as Record<string, unknown>)[k] === v
      )
    );

  return {
    WhatsAppMessageModel: {
      exists: vi.fn(async (query: Record<string, unknown>) => {
        const hit = findExisting(query);
        return hit ? { _id: hit.id } : null;
      }),
      create: vi.fn(async (payload: Record<string, unknown>) => {
        if (findExisting({ messageId: payload.messageId })) {
          const dupErr = new Error("E11000 duplicate key error") as Error & {
            code: number;
          };
          dupErr.code = 11000;
          throw dupErr;
        }
        const now = new Date();
        const stored: StoredWhatsAppMessage = {
          id: `mongo_${inMemoryMockDocs.length + 1}`,
          messageId: String(payload.messageId),
          from: String(payload.from),
          to: String(payload.to),
          direction: payload.direction as "incoming" | "outgoing",
          type: String(payload.type),
          text: (payload.text as string | null) ?? null,
          ...(payload.senderName
            ? { senderName: String(payload.senderName) }
            : {}),
          ...(payload.templateName
            ? { templateName: String(payload.templateName) }
            : {}),
          timestamp:
            payload.timestamp instanceof Date
              ? payload.timestamp.toISOString()
              : String(payload.timestamp),
          status: payload.status as StoredWhatsAppMessage["status"],
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        };
        inMemoryMockDocs.push(stored);
        return {
          toObject: () => ({ ...stored, _id: stored.id }),
        };
      }),
      findOne: vi.fn((query: Record<string, unknown>) => {
        const match = findExisting(query);
        const docObj = match
          ? {
              ...match,
              _id: match.id,
              async save() {
                const idx = inMemoryMockDocs.findIndex(
                  (d) => d.id === match.id
                );
                if (idx >= 0) {
                  inMemoryMockDocs[idx] = {
                    ...inMemoryMockDocs[idx],
                    status: this.status,
                    latestStatusAt:
                      (this.latestStatusAt as unknown) instanceof Date
                        ? (this.latestStatusAt as unknown as Date).toISOString()
                        : this.latestStatusAt,
                    errorCode: this.errorCode,
                    errorMessage: this.errorMessage,
                  };
                }
              },
            }
          : null;
        return {
          lean: async () => (match ? { ...match, _id: match.id } : null),
          then: (resolve: (val: unknown) => void) => resolve(docObj),
        };
      }),
      find: vi.fn((filter: Record<string, unknown>) => {
        let filtered = inMemoryMockDocs.filter((doc) =>
          Object.entries(filter).every(
            ([k, v]) => (doc as unknown as Record<string, unknown>)[k] === v
          )
        );
        const chain = {
          sort: () => {
            filtered = [...filtered].sort(
              (a, b) =>
                new Date(b.timestamp).getTime() -
                new Date(a.timestamp).getTime()
            );
            return chain;
          },
          skip: (n: number) => {
            filtered = filtered.slice(n);
            return chain;
          },
          limit: (n: number) => {
            filtered = filtered.slice(0, n);
            return chain;
          },
          select: () => chain,
          lean: async () =>
            filtered.map((d) => ({ ...d, _id: d.id })),
        };
        return chain;
      }),
      countDocuments: vi.fn(async (filter: Record<string, unknown>) => {
        return inMemoryMockDocs.filter((doc) =>
          Object.entries(filter).every(
            ([k, v]) => (doc as unknown as Record<string, unknown>)[k] === v
          )
        ).length;
      }),
      deleteMany: vi.fn(async () => {
        inMemoryMockDocs.length = 0;
      }),
    },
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

describe("MongoDB Message Persistence, History API & Status Updates", () => {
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

  it("persists incoming and outgoing messages, handles E11000 duplicates, and updates delivery status", async () => {
    const storeA = createMessageStore();
    const dedupA = createWebhookDeduplicationStore();
    const processorA = createWhatsAppWebhookProcessor({
      deduplicationStore: dedupA,
      messageStore: storeA,
    });

    await storeA.recordOutgoingMessage({
      messageId: "wamid.out.persist.1",
      from: TEST_PHONE_ID,
      to: "919555536312",
      type: "text",
      text: "Outbound hello",
      status: "accepted",
      timestamp: new Date("2026-11-30T10:00:00.000Z"),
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
                metadata: {
                  display_phone_number: "15551524648",
                  phone_number_id: TEST_PHONE_ID,
                },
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

    // Simulate separate request / cold container with empty in-memory dedup
    const processorB = createWhatsAppWebhookProcessor({
      deduplicationStore: createWebhookDeduplicationStore(),
      messageStore: createMessageStore(),
    });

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

    const listed = await storeA.listMessages({ page: 1, limit: 10 });
    expect(listed.messages).toHaveLength(2);
    expect(listed.messages[0]).toMatchObject({
      direction: "outgoing",
      messageId: "wamid.out.persist.1",
      to: "919555536312",
      text: "Outbound hello",
      status: "delivered",
    });
    expect(listed.messages[1]).toMatchObject({
      direction: "incoming",
      messageId: "wamid.in.persist.1",
      from: "919555536312",
      to: "15551524648",
      senderName: "Alice",
      text: "Inbound reply",
      status: "received",
    });
  });

  it("supports newest-first pagination and filtering in GET /api/whatsapp/history without secrets", async () => {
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
                metadata: {
                  display_phone_number: "15551524648",
                  phone_number_id: TEST_PHONE_ID,
                },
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

    const historyRes = await historyGet(
      new NextRequest(
        "http://localhost:3000/api/whatsapp/history?page=1&limit=1&direction=incoming"
      )
    );
    expect(historyRes.status).toBe(200);
    const historyJson = await historyRes.json();

    expect(historyJson.success).toBe(true);
    expect(historyJson.data.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 1,
      totalPages: 1,
      hasMore: false,
    });
    expect(historyJson.data.messages).toHaveLength(1);
    expect(historyJson.data.messages[0]).toMatchObject({
      direction: "incoming",
      messageId: "wamid.in.route.1",
      from: "919555536312",
      to: "15551524648",
      senderName: "Bob",
      text: "Received via webhook",
      status: "received",
    });

    const badPaginationRes = await historyGet(
      new NextRequest("http://localhost:3000/api/whatsapp/history?page=0")
    );
    expect(badPaginationRes.status).toBe(400);

    const serialized = JSON.stringify(historyJson);
    expect(serialized).not.toContain(TEST_TOKEN);
    expect(serialized).not.toContain(TEST_APP_SECRET);
  });
});

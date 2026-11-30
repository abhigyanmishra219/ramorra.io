import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ParsedIncomingWhatsAppMessage,
  StoredWhatsAppMessage,
  WhatsAppDeliveryStatus,
} from "@/types";
import { assertServerContext, logger } from "@/utils";

const DEFAULT_MAX_RECORDS = 500;

export interface RecordOutgoingMessageInput {
  messageId: string | null;
  phoneNumber: string;
  messageType: "text" | "template";
  templateName?: string;
  text: string;
  status: "accepted" | "failed";
  timestamp?: string;
  errorCode?: string;
  errorMessage?: string;
  metaCode?: number;
  fbtraceId?: string;
}

export interface ApplyStatusUpdateInput {
  messageId: string;
  status: WhatsAppDeliveryStatus;
  recipientId?: string;
  timestampIso: string;
  errorCode?: number;
  errorMessage?: string;
}

export interface MessageStore {
  hasMessageId(messageId: string): Promise<boolean>;
  recordIncomingMessage(
    message: ParsedIncomingWhatsAppMessage
  ): Promise<{ stored: boolean; record: StoredWhatsAppMessage }>;
  recordOutgoingMessage(
    input: RecordOutgoingMessageInput
  ): Promise<StoredWhatsAppMessage>;
  applyStatusUpdate(input: ApplyStatusUpdateInput): Promise<{ updated: boolean }>;
  listMessages(): Promise<StoredWhatsAppMessage[]>;
  clear(): Promise<void>;
}

interface MessageStoreOptions {
  filePath?: string | null;
  maxRecords?: number;
}

function resolveDefaultStorePath(): string | null {
  if (process.env.VITEST === "true") {
    return null;
  }

  const localDataDir = path.join(process.cwd(), ".data");
  try {
    fs.mkdirSync(localDataDir, { recursive: true });
    fs.accessSync(localDataDir, fs.constants.W_OK);
    return path.join(localDataDir, "whatsapp-messages.json");
  } catch {
    // Serverless environments (e.g. Vercel) mount the project dir read-only;
    // fall back to /tmp for ephemeral warm-instance storage.
    try {
      const tmpDir = os.tmpdir();
      fs.accessSync(tmpDir, fs.constants.W_OK);
      return path.join(tmpDir, "ramorra-whatsapp-messages.json");
    } catch {
      return null;
    }
  }
}

export function createMessageStore(
  options: MessageStoreOptions = {}
): MessageStore {
  const maxRecords = options.maxRecords ?? DEFAULT_MAX_RECORDS;
  const resolvedPath =
    options.filePath !== undefined
      ? options.filePath
      : resolveDefaultStorePath();

  let loaded = false;
  let records: StoredWhatsAppMessage[] = [];
  let writeQueue: Promise<void> = Promise.resolve();

  const ensureLoaded = () => {
    if (loaded) return;
    loaded = true;
    if (!resolvedPath) return;

    try {
      if (fs.existsSync(resolvedPath)) {
        const raw = fs.readFileSync(resolvedPath, "utf8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          records = parsed as StoredWhatsAppMessage[];
        }
      }
    } catch (error) {
      logger.warn("Unable to read local message store file; starting empty", {
        errorMessage: error instanceof Error ? error.message : "Read error",
      });
      records = [];
    }
  };

  const persist = async () => {
    if (!resolvedPath) return;
    const snapshot = JSON.stringify(records, null, 2);
    writeQueue = writeQueue.then(async () => {
      try {
        await fs.promises.mkdir(path.dirname(resolvedPath), {
          recursive: true,
        });
        await fs.promises.writeFile(resolvedPath, snapshot, "utf8");
      } catch (error) {
        logger.warn("Failed to persist message store snapshot", {
          errorMessage: error instanceof Error ? error.message : "Write error",
        });
      }
    });
    await writeQueue;
  };

  return {
    async hasMessageId(messageId: string): Promise<boolean> {
      assertServerContext();
      ensureLoaded();
      return records.some((item) => item.messageId === messageId);
    },

    async recordIncomingMessage(
      message: ParsedIncomingWhatsAppMessage
    ): Promise<{ stored: boolean; record: StoredWhatsAppMessage }> {
      assertServerContext();
      ensureLoaded();

      const existing = records.find(
        (item) =>
          item.direction === "incoming" && item.messageId === message.messageId
      );
      if (existing) {
        return { stored: false, record: existing };
      }

      const record: StoredWhatsAppMessage = {
        id: randomUUID(),
        messageId: message.messageId,
        direction: "incoming",
        phoneNumber: message.from,
        ...(message.senderName ? { senderName: message.senderName } : {}),
        messageType: message.type,
        text:
          message.text !== null
            ? message.text
            : `[Unsupported ${message.type} message]`,
        status: "received",
        timestamp: message.timestampIso ?? new Date().toISOString(),
      };

      records = [record, ...records].slice(0, maxRecords);
      await persist();
      return { stored: true, record };
    },

    async recordOutgoingMessage(
      input: RecordOutgoingMessageInput
    ): Promise<StoredWhatsAppMessage> {
      assertServerContext();
      ensureLoaded();

      if (input.messageId) {
        const existing = records.find(
          (item) =>
            item.direction === "outgoing" && item.messageId === input.messageId
        );
        if (existing) {
          return existing;
        }
      }

      const record: StoredWhatsAppMessage = {
        id: randomUUID(),
        messageId: input.messageId,
        direction: "outgoing",
        phoneNumber: input.phoneNumber,
        messageType: input.messageType,
        ...(input.templateName ? { templateName: input.templateName } : {}),
        text: input.text,
        status: input.status,
        timestamp: input.timestamp ?? new Date().toISOString(),
        ...(input.errorCode ? { errorCode: input.errorCode } : {}),
        ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
        ...(input.metaCode !== undefined ? { metaCode: input.metaCode } : {}),
        ...(input.fbtraceId ? { fbtraceId: input.fbtraceId } : {}),
      };

      records = [record, ...records].slice(0, maxRecords);
      await persist();
      return record;
    },

    async applyStatusUpdate(
      input: ApplyStatusUpdateInput
    ): Promise<{ updated: boolean }> {
      assertServerContext();
      ensureLoaded();

      const target = records.find(
        (item) =>
          item.direction === "outgoing" && item.messageId === input.messageId
      );
      if (!target) {
        return { updated: false };
      }

      target.status = input.status;
      target.latestStatusAt = input.timestampIso;
      if (input.status === "failed") {
        if (input.errorCode !== undefined) target.metaCode = input.errorCode;
        if (input.errorMessage) target.errorMessage = input.errorMessage;
      }

      await persist();
      return { updated: true };
    },

    async listMessages(): Promise<StoredWhatsAppMessage[]> {
      assertServerContext();
      ensureLoaded();
      return [...records];
    },

    async clear(): Promise<void> {
      assertServerContext();
      loaded = true;
      records = [];
      if (resolvedPath && fs.existsSync(resolvedPath)) {
        try {
          await fs.promises.unlink(resolvedPath);
        } catch {
          // Ignore cleanup errors in tests
        }
      }
    },
  };
}

export const defaultMessageStore = createMessageStore();

import { connectToDatabase } from "@/lib/db/mongodb";
import {
  WhatsAppMessageModel,
  type WhatsAppMessageDocument,
} from "@/models/WhatsAppMessage";
import type {
  MessageHistoryPagination,
  ParsedIncomingWhatsAppMessage,
  StoredWhatsAppMessage,
  WhatsAppDeliveryStatus,
  WhatsAppMessageDirection,
} from "@/types";
import { assertServerContext, logger } from "@/utils";

export interface RecordOutgoingMessageInput {
  messageId: string;
  from: string;
  to: string;
  type: "text" | "template";
  templateName?: string;
  text: string;
  status?: WhatsAppDeliveryStatus;
  timestamp?: Date;
}

export interface ApplyStatusUpdateInput {
  messageId: string;
  status: WhatsAppDeliveryStatus;
  recipientId?: string;
  timestampIso: string;
  errorCode?: number;
  errorMessage?: string;
}

export interface ListMessagesOptions {
  page?: number;
  limit?: number;
  direction?: WhatsAppMessageDirection;
}

export interface ListMessagesResult {
  messages: StoredWhatsAppMessage[];
  pagination: MessageHistoryPagination;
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
  listMessages(options?: ListMessagesOptions): Promise<ListMessagesResult>;
  clear(): Promise<void>;
}

const STATUS_PRECEDENCE: Record<WhatsAppDeliveryStatus, number> = {
  accepted: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

type LeanMessageDoc = Omit<WhatsAppMessageDocument, keyof Document> & {
  _id: unknown;
  createdAt?: Date;
  updatedAt?: Date;
};

function toStoredMessage(doc: LeanMessageDoc): StoredWhatsAppMessage {
  return {
    id: String(doc._id),
    messageId: doc.messageId,
    from: doc.from,
    to: doc.to,
    direction: doc.direction,
    type: doc.type,
    text: doc.text ?? null,
    ...(doc.senderName ? { senderName: doc.senderName } : {}),
    ...(doc.templateName ? { templateName: doc.templateName } : {}),
    timestamp:
      doc.timestamp instanceof Date
        ? doc.timestamp.toISOString()
        : new Date(doc.timestamp).toISOString(),
    status: doc.status,
    ...(doc.latestStatusAt
      ? {
          latestStatusAt:
            doc.latestStatusAt instanceof Date
              ? doc.latestStatusAt.toISOString()
              : new Date(doc.latestStatusAt).toISOString(),
        }
      : {}),
    ...(doc.errorCode !== undefined ? { errorCode: doc.errorCode } : {}),
    ...(doc.errorMessage ? { errorMessage: doc.errorMessage } : {}),
    ...(doc.createdAt
      ? { createdAt: new Date(doc.createdAt).toISOString() }
      : {}),
    ...(doc.updatedAt
      ? { updatedAt: new Date(doc.updatedAt).toISOString() }
      : {}),
  };
}

/**
 * MongoDB Atlas / Mongoose implementation of the WhatsApp message store.
 */
export function createMessageStore(): MessageStore {
  return {
    async hasMessageId(messageId: string): Promise<boolean> {
      assertServerContext();
      await connectToDatabase();
      const existing = await WhatsAppMessageModel.exists({ messageId });
      return existing !== null;
    },

    async recordIncomingMessage(
      message: ParsedIncomingWhatsAppMessage
    ): Promise<{ stored: boolean; record: StoredWhatsAppMessage }> {
      assertServerContext();
      await connectToDatabase();

      const timestampDate = message.timestampIso
        ? new Date(message.timestampIso)
        : new Date();
      const businessNumber =
        message.displayPhoneNumber ??
        message.phoneNumberId ??
        "whatsapp_business";

      try {
        const created = await WhatsAppMessageModel.create({
          messageId: message.messageId,
          from: message.from,
          to: businessNumber,
          direction: "incoming",
          type: message.type,
          text: message.text,
          ...(message.senderName ? { senderName: message.senderName } : {}),
          timestamp: timestampDate,
          status: "received",
        });

        return {
          stored: true,
          record: toStoredMessage(created.toObject() as LeanMessageDoc),
        };
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          const existing = await WhatsAppMessageModel.findOne({
            messageId: message.messageId,
          }).lean();
          if (existing) {
            return {
              stored: false,
              record: toStoredMessage(existing as LeanMessageDoc),
            };
          }
        }
        throw error;
      }
    },

    async recordOutgoingMessage(
      input: RecordOutgoingMessageInput
    ): Promise<StoredWhatsAppMessage> {
      assertServerContext();
      await connectToDatabase();

      try {
        const created = await WhatsAppMessageModel.create({
          messageId: input.messageId,
          from: input.from,
          to: input.to,
          direction: "outgoing",
          type: input.type,
          ...(input.templateName ? { templateName: input.templateName } : {}),
          text: input.text,
          timestamp: input.timestamp ?? new Date(),
          status: input.status ?? "accepted",
        });

        return toStoredMessage(created.toObject() as LeanMessageDoc);
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          const existing = await WhatsAppMessageModel.findOne({
            messageId: input.messageId,
          }).lean();
          if (existing) {
            return toStoredMessage(existing as LeanMessageDoc);
          }
        }
        throw error;
      }
    },

    async applyStatusUpdate(
      input: ApplyStatusUpdateInput
    ): Promise<{ updated: boolean }> {
      assertServerContext();
      await connectToDatabase();

      const existing = await WhatsAppMessageModel.findOne({
        messageId: input.messageId,
        direction: "outgoing",
      });

      if (!existing) {
        return { updated: false };
      }

      const currentRank =
        existing.status in STATUS_PRECEDENCE
          ? STATUS_PRECEDENCE[existing.status as WhatsAppDeliveryStatus]
          : 0;
      const incomingRank = STATUS_PRECEDENCE[input.status];

      if (incomingRank < currentRank) {
        return { updated: false };
      }

      existing.status = input.status;
      existing.latestStatusAt = new Date(input.timestampIso);
      if (input.status === "failed") {
        if (input.errorCode !== undefined) existing.errorCode = input.errorCode;
        if (input.errorMessage) existing.errorMessage = input.errorMessage;
      }

      await existing.save();
      logger.info("Updated outgoing WhatsApp message status in MongoDB", {
        messageId: input.messageId,
        status: input.status,
      });

      return { updated: true };
    },

    async listMessages(
      options: ListMessagesOptions = {}
    ): Promise<ListMessagesResult> {
      assertServerContext();
      await connectToDatabase();

      const page = Math.max(1, Math.floor(options.page ?? 1));
      const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 25)));
      const filter = options.direction
        ? { direction: options.direction }
        : {};

      const [docs, total] = await Promise.all([
        WhatsAppMessageModel.find(filter)
          .sort({ timestamp: -1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select({
            messageId: 1,
            from: 1,
            to: 1,
            direction: 1,
            type: 1,
            text: 1,
            senderName: 1,
            templateName: 1,
            timestamp: 1,
            status: 1,
            latestStatusAt: 1,
            errorCode: 1,
            errorMessage: 1,
            createdAt: 1,
            updatedAt: 1,
          })
          .lean(),
        WhatsAppMessageModel.countDocuments(filter),
      ]);

      const totalPages = Math.max(1, Math.ceil(total / limit));

      return {
        messages: docs.map((doc) => toStoredMessage(doc as LeanMessageDoc)),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasMore: page < totalPages,
        },
      };
    },

    async clear(): Promise<void> {
      assertServerContext();
      await connectToDatabase();
      await WhatsAppMessageModel.deleteMany({});
    },
  };
}

export const defaultMessageStore = createMessageStore();

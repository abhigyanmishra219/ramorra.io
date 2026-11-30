import type {
  ParsedIncomingWhatsAppMessage,
  WebhookProcessingSummary,
  WhatsAppDeliveryStatus,
  WhatsAppWebhookMessage,
  WhatsAppWebhookPayload,
} from "@/types";
import { defaultMessageStore, type MessageStore } from "@/services/messages";
import { assertServerContext, logger } from "@/utils";
import {
  defaultWebhookDeduplicationStore,
  type WebhookDeduplicationStore,
} from "./deduplication";

export interface WhatsAppWebhookProcessorOptions {
  deduplicationStore?: WebhookDeduplicationStore;
  messageStore?: MessageStore;
  onTextMessage?: (message: ParsedIncomingWhatsAppMessage) => Promise<void> | void;
}

function parseTimestampToIso(unixSeconds: string): string | null {
  const numeric = Number(unixSeconds);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null;
  }
  return new Date(numeric * 1000).toISOString();
}

export function isValidWhatsAppWebhookPayload(
  payload: unknown
): payload is WhatsAppWebhookPayload {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return false;
  }
  const record = payload as Record<string, unknown>;
  return (
    typeof record.object === "string" &&
    Array.isArray(record.entry)
  );
}

function extractMessageRecord(
  message: WhatsAppWebhookMessage,
  senderName: string | undefined,
  phoneNumberId: string | undefined,
  displayPhoneNumber: string | undefined
): ParsedIncomingWhatsAppMessage {
  const isText = message.type === "text";
  const textBody =
    isText && typeof message.text?.body === "string"
      ? message.text.body
      : null;

  return {
    messageId: message.id,
    from: message.from,
    ...(senderName ? { senderName } : {}),
    type: message.type,
    text: textBody,
    timestamp: message.timestamp,
    timestampIso: parseTimestampToIso(message.timestamp),
    ...(phoneNumberId ? { phoneNumberId } : {}),
    ...(displayPhoneNumber ? { displayPhoneNumber } : {}),
    supported: isText && textBody !== null,
  };
}

/**
 * Creates a reusable Meta WhatsApp webhook event processor with deduplication,
 * safe text handling, and graceful handling of unsupported message types.
 */
export function createWhatsAppWebhookProcessor(
  options: WhatsAppWebhookProcessorOptions = {}
) {
  const dedupStore =
    options.deduplicationStore ?? defaultWebhookDeduplicationStore;
  const messageStore = options.messageStore ?? defaultMessageStore;

  return {
    async processPayload(
      payload: WhatsAppWebhookPayload
    ): Promise<WebhookProcessingSummary> {
      assertServerContext();

      const processedMessages: ParsedIncomingWhatsAppMessage[] = [];
      const duplicateMessageIds: string[] = [];
      let unsupportedMessageCount = 0;
      let statusUpdatesCount = 0;

      if (payload.object !== "whatsapp_business_account") {
        logger.warn("Ignored webhook payload with unexpected object type", {
          object: payload.object,
        });
        return {
          received: true,
          object: payload.object,
          processedMessages,
          duplicateMessageIds,
          unsupportedMessageCount,
          statusUpdatesCount,
        };
      }

      for (const entry of payload.entry) {
        if (!Array.isArray(entry.changes)) continue;

        for (const change of entry.changes) {
          if (change.field !== "messages" || !change.value) continue;

          const value = change.value;
          const contactNames = new Map<string, string>();
          if (Array.isArray(value.contacts)) {
            for (const contact of value.contacts) {
              if (contact.wa_id && contact.profile?.name) {
                contactNames.set(contact.wa_id, contact.profile.name);
              }
            }
          }

          if (Array.isArray(value.messages)) {
            for (const message of value.messages) {
              if (!message.id || !message.from || !message.type) {
                logger.warn("Skipped malformed incoming webhook message", {
                  entryId: entry.id,
                });
                continue;
              }

              const dedupKey = `message:${message.id}`;
              if (
                dedupStore.hasProcessed(dedupKey) ||
                (await messageStore.hasMessageId(message.id))
              ) {
                dedupStore.markProcessed(dedupKey);
                duplicateMessageIds.push(message.id);
                logger.info("Skipped duplicate WhatsApp webhook message", {
                  messageId: message.id,
                  from: message.from,
                });
                continue;
              }

              const parsed = extractMessageRecord(
                message,
                contactNames.get(message.from),
                value.metadata?.phone_number_id,
                value.metadata?.display_phone_number
              );

              const { stored } = await messageStore.recordIncomingMessage(parsed);
              if (!stored) {
                dedupStore.markProcessed(dedupKey);
                duplicateMessageIds.push(message.id);
                continue;
              }

              if (parsed.supported) {
                logger.info("Processed incoming WhatsApp text message", {
                  messageId: parsed.messageId,
                  from: parsed.from,
                  type: parsed.type,
                  timestamp: parsed.timestamp,
                  textLength: parsed.text?.length ?? 0,
                  phoneNumberId: parsed.phoneNumberId,
                });
                if (options.onTextMessage) {
                  await options.onTextMessage(parsed);
                }
              } else {
                unsupportedMessageCount += 1;
                logger.info("Handled unsupported WhatsApp message type gracefully", {
                  messageId: parsed.messageId,
                  from: parsed.from,
                  type: parsed.type,
                  timestamp: parsed.timestamp,
                  phoneNumberId: parsed.phoneNumberId,
                });
              }

              dedupStore.markProcessed(dedupKey);
              processedMessages.push(parsed);
            }
          }

          if (Array.isArray(value.statuses)) {
            for (const statusEvent of value.statuses) {
              if (
                !statusEvent ||
                !statusEvent.id ||
                !statusEvent.status ||
                !statusEvent.timestamp
              ) {
                logger.warn("Skipped malformed webhook status update", {
                  entryId: entry.id,
                });
                continue;
              }
              const statusKey = `status:${statusEvent.id}:${statusEvent.status}:${statusEvent.timestamp}`;
              if (dedupStore.hasProcessed(statusKey)) {
                continue;
              }
              dedupStore.markProcessed(statusKey);
              statusUpdatesCount += 1;

              const normalizedStatus = statusEvent.status;
              if (
                normalizedStatus === "sent" ||
                normalizedStatus === "delivered" ||
                normalizedStatus === "read" ||
                normalizedStatus === "failed"
              ) {
                const firstErr = Array.isArray(statusEvent.errors)
                  ? statusEvent.errors[0]
                  : undefined;
                await messageStore.applyStatusUpdate({
                  messageId: statusEvent.id,
                  status: normalizedStatus as WhatsAppDeliveryStatus,
                  recipientId: statusEvent.recipient_id,
                  timestampIso:
                    parseTimestampToIso(statusEvent.timestamp) ??
                    new Date().toISOString(),
                  errorCode: firstErr?.code,
                  errorMessage:
                    firstErr?.error_data?.details ?? firstErr?.message,
                });
              }

              logger.info("Recorded WhatsApp outbound message status update", {
                messageId: statusEvent.id,
                status: statusEvent.status,
                recipientId: statusEvent.recipient_id,
                timestamp: statusEvent.timestamp,
                ...(Array.isArray(statusEvent.errors) &&
                statusEvent.errors.length > 0
                  ? {
                      errorCodes: statusEvent.errors.map((err) => err.code),
                    }
                  : {}),
              });
            }
          }

          if (Array.isArray(value.errors) && value.errors.length > 0) {
            for (const apiError of value.errors) {
              logger.error("Received WhatsApp webhook error notification", {
                metaCode: apiError.code,
                metaType: apiError.type,
                fbtraceId: apiError.fbtrace_id,
              });
            }
          }
        }
      }

      return {
        received: true,
        object: payload.object,
        processedMessages,
        duplicateMessageIds,
        unsupportedMessageCount,
        statusUpdatesCount,
      };
    },
  };
}

const defaultProcessor = createWhatsAppWebhookProcessor();

/**
 * Processes an authenticated Meta WhatsApp Cloud API webhook payload.
 */
export async function handleWhatsAppWebhookEvent(
  payload: WhatsAppWebhookPayload
): Promise<WebhookProcessingSummary> {
  return defaultProcessor.processPayload(payload);
}

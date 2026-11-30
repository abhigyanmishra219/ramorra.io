import type { NextRequest } from "next/server";
import { defaultMessageStore } from "@/services/messages";
import { createWhatsAppService } from "@/services/whatsapp";
import {
  createErrorResponse,
  createSuccessResponse,
  logger,
  validateSendTextRequest,
} from "@/utils";
import { handleWhatsAppRouteError } from "../_route-error";

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return createErrorResponse(
      "INVALID_JSON",
      "Request body must be valid JSON.",
      400
    );
  }

  const validation = validateSendTextRequest(rawBody);
  if (!validation.ok) {
    return createErrorResponse(
      validation.error.code,
      validation.error.message,
      400
    );
  }

  try {
    const whatsappService = createWhatsAppService();
    const result = await whatsappService.sendTextMessage({
      to: validation.data.to,
      body: validation.data.message,
      previewUrl: validation.data.previewUrl,
    });

    try {
      await defaultMessageStore.recordOutgoingMessage({
        messageId: result.messageId,
        from: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || "whatsapp_business",
        to: result.recipientWaId,
        type: "text",
        text: validation.data.message,
        status: "accepted",
      });
    } catch (persistError) {
      logger.error("Failed to persist outgoing WhatsApp message in MongoDB", {
        messageId: result.messageId,
        errorMessage:
          persistError instanceof Error
            ? persistError.message
            : "Database error",
      });
    }

    return createSuccessResponse(result, 200);
  } catch (error) {
    return handleWhatsAppRouteError(error, "POST /api/whatsapp/send");
  }
}

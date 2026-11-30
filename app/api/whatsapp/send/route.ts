import type { NextRequest } from "next/server";
import { defaultMessageStore } from "@/services/messages";
import { createWhatsAppService, WhatsAppApiError } from "@/services/whatsapp";
import {
  createErrorResponse,
  createSuccessResponse,
  redactSecretStrings,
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

    await defaultMessageStore.recordOutgoingMessage({
      messageId: result.messageId,
      phoneNumber: result.recipientWaId,
      messageType: "text",
      text: validation.data.message,
      status: "accepted",
    });

    return createSuccessResponse(result, 200);
  } catch (error) {
    if (error instanceof WhatsAppApiError) {
      await defaultMessageStore.recordOutgoingMessage({
        messageId: null,
        phoneNumber: validation.data.to,
        messageType: "text",
        text: validation.data.message,
        status: "failed",
        errorCode: "WHATSAPP_API_ERROR",
        errorMessage: redactSecretStrings(error.details ?? error.message),
        metaCode: error.metaCode,
        fbtraceId: error.fbtraceId,
      });
    }
    return handleWhatsAppRouteError(error, "POST /api/whatsapp/send");
  }
}

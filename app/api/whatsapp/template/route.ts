import type { NextRequest } from "next/server";
import { defaultMessageStore } from "@/services/messages";
import { createWhatsAppService } from "@/services/whatsapp";
import {
  createErrorResponse,
  createSuccessResponse,
  logger,
  validateSendTemplateRequest,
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

  const validation = validateSendTemplateRequest(rawBody);
  if (!validation.ok) {
    return createErrorResponse(
      validation.error.code,
      validation.error.message,
      400
    );
  }

  const templateSummary = `[Template: ${validation.data.templateName} (${validation.data.languageCode})]`;

  try {
    const whatsappService = createWhatsAppService();
    const result = await whatsappService.sendTemplateMessage({
      to: validation.data.to,
      templateName: validation.data.templateName,
      languageCode: validation.data.languageCode,
      components: validation.data.components,
    });

    try {
      await defaultMessageStore.recordOutgoingMessage({
        messageId: result.messageId,
        from: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || "whatsapp_business",
        to: result.recipientWaId,
        type: "template",
        templateName: validation.data.templateName,
        text: templateSummary,
        status: "accepted",
      });
    } catch (persistError) {
      logger.error("Failed to persist outgoing WhatsApp template in MongoDB", {
        messageId: result.messageId,
        errorMessage:
          persistError instanceof Error
            ? persistError.message
            : "Database error",
      });
    }

    return createSuccessResponse(result, 200);
  } catch (error) {
    return handleWhatsAppRouteError(error, "POST /api/whatsapp/template");
  }
}

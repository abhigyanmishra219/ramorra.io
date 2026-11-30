import type { NextRequest } from "next/server";
import { defaultMessageStore } from "@/services/messages";
import { createWhatsAppService, WhatsAppApiError } from "@/services/whatsapp";
import {
  createErrorResponse,
  createSuccessResponse,
  redactSecretStrings,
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

    await defaultMessageStore.recordOutgoingMessage({
      messageId: result.messageId,
      phoneNumber: result.recipientWaId,
      messageType: "template",
      templateName: validation.data.templateName,
      text: templateSummary,
      status: "accepted",
    });

    return createSuccessResponse(result, 200);
  } catch (error) {
    if (error instanceof WhatsAppApiError) {
      await defaultMessageStore.recordOutgoingMessage({
        messageId: null,
        phoneNumber: validation.data.to,
        messageType: "template",
        templateName: validation.data.templateName,
        text: templateSummary,
        status: "failed",
        errorCode: "WHATSAPP_API_ERROR",
        errorMessage: redactSecretStrings(error.details ?? error.message),
        metaCode: error.metaCode,
        fbtraceId: error.fbtraceId,
      });
    }
    return handleWhatsAppRouteError(error, "POST /api/whatsapp/template");
  }
}

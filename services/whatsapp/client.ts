import type {
  SendTemplateMessageInput,
  SendTextMessageInput,
  WhatsAppAccountStatus,
  WhatsAppCloudApiErrorResponse,
  WhatsAppCloudApiSuccessResponse,
  WhatsAppCloudTemplateMessageRequest,
  WhatsAppCloudTextMessageRequest,
  WhatsAppMessageResponse,
  WhatsAppMessagingConfig,
} from "@/types";
import {
  assertServerContext,
  getWhatsAppMessagingConfig,
  logger,
  normalizeRecipientPhoneNumber,
  WhatsAppConfigError,
} from "@/utils";

export class WhatsAppServiceNotImplementedError extends Error {
  constructor(methodName: string) {
    super(`WhatsAppService.${methodName} is not implemented yet.`);
    this.name = "WhatsAppServiceNotImplementedError";
  }
}

export interface WhatsAppApiErrorOptions {
  httpStatus: number;
  metaCode?: number;
  metaType?: string;
  metaSubcode?: number;
  details?: string;
  fbtraceId?: string;
}

export class WhatsAppApiError extends Error {
  readonly httpStatus: number;
  readonly metaCode?: number;
  readonly metaType?: string;
  readonly metaSubcode?: number;
  readonly details?: string;
  readonly fbtraceId?: string;

  constructor(message: string, options: WhatsAppApiErrorOptions) {
    super(message);
    this.name = "WhatsAppApiError";
    this.httpStatus = options.httpStatus;
    this.metaCode = options.metaCode;
    this.metaType = options.metaType;
    this.metaSubcode = options.metaSubcode;
    this.details = options.details;
    this.fbtraceId = options.fbtraceId;
  }
}

export interface WhatsAppService {
  sendTextMessage(input: SendTextMessageInput): Promise<WhatsAppMessageResponse>;
  sendTemplateMessage(
    input: SendTemplateMessageInput
  ): Promise<WhatsAppMessageResponse>;
  getAccountStatus(): Promise<WhatsAppAccountStatus>;
}

function isCloudApiErrorResponse(
  payload: unknown
): payload is WhatsAppCloudApiErrorResponse {
  return (
    payload !== null &&
    typeof payload === "object" &&
    "error" in payload &&
    typeof (payload as WhatsAppCloudApiErrorResponse).error === "object" &&
    (payload as WhatsAppCloudApiErrorResponse).error !== null
  );
}

function buildMessagesEndpoint(apiVersion: string, phoneNumberId: string): string {
  return `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
}

async function dispatchCloudApiMessage(
  config: WhatsAppMessagingConfig,
  requestBody:
    | WhatsAppCloudTextMessageRequest
    | WhatsAppCloudTemplateMessageRequest,
  normalizedTo: string
): Promise<WhatsAppMessageResponse> {
  const endpoint = buildMessagesEndpoint(
    config.apiVersion,
    config.phoneNumberId
  );

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    logger.error("Failed to reach Meta WhatsApp Cloud API endpoint", {
      apiVersion: config.apiVersion,
      messageType: requestBody.type,
      errorMessage: error instanceof Error ? error.message : "Network error",
    });
    throw new WhatsAppApiError("Unable to reach Meta WhatsApp Cloud API.", {
      httpStatus: 502,
    });
  }

  let rawResponse: unknown;
  try {
    rawResponse = await response.json();
  } catch {
    logger.error("Received non-JSON response from Meta WhatsApp Cloud API", {
      httpStatus: response.status,
      messageType: requestBody.type,
    });
    throw new WhatsAppApiError(
      "Received an invalid response from Meta WhatsApp Cloud API.",
      { httpStatus: 502 }
    );
  }

  if (!response.ok || isCloudApiErrorResponse(rawResponse)) {
    const metaError = isCloudApiErrorResponse(rawResponse)
      ? rawResponse.error
      : undefined;

    logger.error("Meta WhatsApp Cloud API returned an error", {
      httpStatus: response.status,
      messageType: requestBody.type,
      metaCode: metaError?.code,
      metaType: metaError?.type,
      metaSubcode: metaError?.error_subcode,
      fbtraceId: metaError?.fbtrace_id,
    });

    throw new WhatsAppApiError(
      metaError?.message ??
        "Meta WhatsApp Cloud API rejected the message request.",
      {
        httpStatus: response.status,
        metaCode: metaError?.code,
        metaType: metaError?.type,
        metaSubcode: metaError?.error_subcode,
        details: metaError?.error_data?.details,
        fbtraceId: metaError?.fbtrace_id,
      }
    );
  }

  const data = rawResponse as WhatsAppCloudApiSuccessResponse;
  const firstMessage = data.messages?.[0];
  const messageId = firstMessage?.id;
  const recipientWaId = data.contacts?.[0]?.wa_id ?? normalizedTo;

  if (!messageId) {
    logger.error("Meta WhatsApp Cloud API response missing message id", {
      httpStatus: response.status,
      messageType: requestBody.type,
    });
    throw new WhatsAppApiError(
      "Meta WhatsApp Cloud API returned an unexpected response payload.",
      { httpStatus: 502 }
    );
  }

  logger.info("WhatsApp message accepted by Meta Cloud API", {
    messageId,
    messageType: requestBody.type,
    messageStatus: firstMessage?.message_status,
    apiVersion: config.apiVersion,
  });

  return {
    messagingProduct: "whatsapp",
    recipientWaId,
    messageId,
    ...(firstMessage?.message_status
      ? { messageStatus: firstMessage.message_status }
      : {}),
  };
}

/**
 * Factory for the server-side Meta WhatsApp Cloud API service layer.
 */
export function createWhatsAppService(): WhatsAppService {
  assertServerContext();

  return {
    async sendTextMessage(
      input: SendTextMessageInput
    ): Promise<WhatsAppMessageResponse> {
      assertServerContext();
      const config = getWhatsAppMessagingConfig();
      const normalizedTo = normalizeRecipientPhoneNumber(input.to);

      const requestBody: WhatsAppCloudTextMessageRequest = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizedTo,
        type: "text",
        text: {
          ...(typeof input.previewUrl === "boolean"
            ? { preview_url: input.previewUrl }
            : {}),
          body: input.body.trim(),
        },
      };

      return dispatchCloudApiMessage(config, requestBody, normalizedTo);
    },

    async sendTemplateMessage(
      input: SendTemplateMessageInput
    ): Promise<WhatsAppMessageResponse> {
      assertServerContext();
      const config = getWhatsAppMessagingConfig();
      const normalizedTo = normalizeRecipientPhoneNumber(input.to);

      const requestBody: WhatsAppCloudTemplateMessageRequest = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizedTo,
        type: "template",
        template: {
          name: input.templateName.trim(),
          language: {
            code: input.languageCode.trim(),
          },
          ...(input.components && input.components.length > 0
            ? { components: input.components }
            : {}),
        },
      };

      return dispatchCloudApiMessage(config, requestBody, normalizedTo);
    },

    async getAccountStatus(): Promise<WhatsAppAccountStatus> {
      assertServerContext();

      let config: ReturnType<typeof getWhatsAppMessagingConfig>;
      try {
        config = getWhatsAppMessagingConfig();
      } catch (error) {
        return {
          connectionState: "not_configured",
          apiVersion: null,
          phoneNumberId: null,
          displayPhoneNumber: null,
          verifiedName: null,
          qualityRating: null,
          errorMessage:
            error instanceof WhatsAppConfigError
              ? error.message
              : "WhatsApp environment variables are not configured.",
        };
      }

      const url = `https://graph.facebook.com/${encodeURIComponent(config.apiVersion)}/${encodeURIComponent(config.phoneNumberId)}?fields=id,display_phone_number,verified_name,quality_rating`;

      let response: Response;
      try {
        response = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
      } catch {
        return {
          connectionState: "unreachable",
          apiVersion: config.apiVersion,
          phoneNumberId: config.phoneNumberId,
          displayPhoneNumber: null,
          verifiedName: null,
          qualityRating: null,
          errorMessage: "Unable to reach Meta WhatsApp Cloud API.",
        };
      }

      let rawResponse: unknown;
      try {
        rawResponse = await response.json();
      } catch {
        return {
          connectionState: "unreachable",
          apiVersion: config.apiVersion,
          phoneNumberId: config.phoneNumberId,
          displayPhoneNumber: null,
          verifiedName: null,
          qualityRating: null,
          errorMessage: "Received invalid response from Meta Cloud API.",
        };
      }

      if (!response.ok || isCloudApiErrorResponse(rawResponse)) {
        const metaError = isCloudApiErrorResponse(rawResponse)
          ? rawResponse.error
          : undefined;

        logger.warn("Meta WhatsApp account status check failed", {
          httpStatus: response.status,
          metaCode: metaError?.code,
          fbtraceId: metaError?.fbtrace_id,
        });

        return {
          connectionState: "auth_error",
          apiVersion: config.apiVersion,
          phoneNumberId: config.phoneNumberId,
          displayPhoneNumber: null,
          verifiedName: null,
          qualityRating: null,
          errorMessage:
            metaError?.message ??
            "Meta WhatsApp Cloud API rejected the status check.",
        };
      }

      const data = rawResponse as {
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
      };

      return {
        connectionState: "connected",
        apiVersion: config.apiVersion,
        phoneNumberId: config.phoneNumberId,
        displayPhoneNumber: data.display_phone_number ?? null,
        verifiedName: data.verified_name ?? null,
        qualityRating: data.quality_rating ?? null,
      };
    },
  };
}

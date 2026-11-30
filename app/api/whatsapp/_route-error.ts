import { WhatsAppApiError } from "@/services/whatsapp";
import {
  createErrorResponse,
  logger,
  redactSecretStrings,
  WhatsAppConfigError,
} from "@/utils";

function resolveErrorStatus(httpStatus: number): number {
  if (httpStatus === 400 || httpStatus === 404 || httpStatus === 429) {
    return httpStatus;
  }
  return 502;
}

/**
 * Maps WhatsApp service errors into sanitized JSON error responses.
 */
export function handleWhatsAppRouteError(error: unknown, routeLabel: string) {
  if (error instanceof WhatsAppConfigError) {
    logger.error(`WhatsApp configuration error in ${routeLabel}`, {
      missingKeys: error.missingKeys,
    });
    return createErrorResponse(
      "CONFIGURATION_ERROR",
      redactSecretStrings(error.message),
      500
    );
  }

  if (error instanceof WhatsAppApiError) {
    const details: Record<string, unknown> = {};
    if (error.metaCode !== undefined) details.metaCode = error.metaCode;
    if (error.metaType !== undefined) details.metaType = error.metaType;
    if (error.metaSubcode !== undefined) details.metaSubcode = error.metaSubcode;
    if (error.details !== undefined) {
      details.details = redactSecretStrings(error.details);
    }
    if (error.fbtraceId !== undefined) details.fbtraceId = error.fbtraceId;

    return createErrorResponse(
      "WHATSAPP_API_ERROR",
      redactSecretStrings(error.message),
      resolveErrorStatus(error.httpStatus),
      Object.keys(details).length > 0 ? details : undefined
    );
  }

  logger.error(`Unexpected error in ${routeLabel}`, {
    errorMessage: error instanceof Error ? error.message : "Unknown error",
  });

  return createErrorResponse(
    "INTERNAL_SERVER_ERROR",
    "An unexpected error occurred while processing the WhatsApp request.",
    500
  );
}

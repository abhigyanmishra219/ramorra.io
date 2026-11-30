import { connection, type NextRequest } from "next/server";
import { defaultMessageStore } from "@/services/messages";
import type {
  MessageHistoryPagination,
  StoredWhatsAppMessage,
  WhatsAppMessageDirection,
} from "@/types";
import {
  createErrorResponse,
  createSuccessResponse,
  logger,
  redactSecretStrings,
  WhatsAppConfigError,
} from "@/utils";

export interface MessageHistoryResponseData {
  messages: StoredWhatsAppMessage[];
  pagination: MessageHistoryPagination;
}

export async function GET(request: NextRequest) {
  await connection();

  const searchParams =
    request.nextUrl?.searchParams ?? new URL(request.url).searchParams;

  const rawPage = Number(searchParams.get("page") ?? "1");
  const rawLimit = Number(searchParams.get("limit") ?? "25");
  const rawDirection = searchParams.get("direction");

  if (
    !Number.isFinite(rawPage) ||
    rawPage < 1 ||
    !Number.isFinite(rawLimit) ||
    rawLimit < 1
  ) {
    return createErrorResponse(
      "INVALID_PAGINATION",
      "Query parameters 'page' and 'limit' must be positive numbers.",
      400
    );
  }

  let direction: WhatsAppMessageDirection | undefined;
  if (rawDirection && rawDirection !== "all") {
    if (rawDirection !== "incoming" && rawDirection !== "outgoing") {
      return createErrorResponse(
        "INVALID_DIRECTION",
        "Query parameter 'direction' must be 'incoming', 'outgoing', or 'all'.",
        400
      );
    }
    direction = rawDirection;
  }

  try {
    const result = await defaultMessageStore.listMessages({
      page: rawPage,
      limit: rawLimit,
      direction,
    });

    return createSuccessResponse<MessageHistoryResponseData>(result, 200);
  } catch (error) {
    if (error instanceof WhatsAppConfigError) {
      logger.error("Database configuration error in GET /api/whatsapp/history", {
        missingKeys: error.missingKeys,
      });
      return createErrorResponse(
        "CONFIGURATION_ERROR",
        redactSecretStrings(error.message),
        500
      );
    }

    logger.error("Failed to fetch WhatsApp message history", {
      errorMessage: error instanceof Error ? error.message : "Database error",
    });

    return createErrorResponse(
      "DATABASE_ERROR",
      "Unable to retrieve WhatsApp message history.",
      500
    );
  }
}

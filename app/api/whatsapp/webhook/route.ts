import { connection, NextResponse, type NextRequest } from "next/server";
import {
  createErrorResponse,
  createSuccessResponse,
  logger,
  WhatsAppConfigError,
} from "@/utils";
import {
  handleWhatsAppWebhookEvent,
  isValidWhatsAppWebhookPayload,
  verifyWebhookChallenge,
  verifyWebhookSignature,
} from "@/webhooks/whatsapp";

export async function GET(request: NextRequest) {
  await connection();

  const searchParams =
    request.nextUrl?.searchParams ?? new URL(request.url).searchParams;

  try {
    const result = verifyWebhookChallenge({
      mode: searchParams.get("hub.mode"),
      verifyToken: searchParams.get("hub.verify_token"),
      challenge: searchParams.get("hub.challenge"),
    });

    if (!result.verified) {
      return createErrorResponse(
        "WEBHOOK_VERIFICATION_FAILED",
        result.message,
        result.status
      );
    }

    return new NextResponse(result.challenge, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  } catch (error) {
    if (error instanceof WhatsAppConfigError) {
      logger.error("Webhook verification configuration error", {
        missingKeys: error.missingKeys,
      });
      return createErrorResponse("CONFIGURATION_ERROR", error.message, 500);
    }

    logger.error("Unexpected error in GET /api/whatsapp/webhook", {
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return createErrorResponse(
      "INTERNAL_SERVER_ERROR",
      "Unable to process webhook verification.",
      500
    );
  }
}

export async function POST(request: NextRequest) {
  let rawBytes: Buffer;
  try {
    rawBytes = Buffer.from(await request.arrayBuffer());
  } catch {
    return createErrorResponse(
      "INVALID_BODY",
      "Unable to read webhook request body.",
      400
    );
  }

  try {
    const signatureResult = verifyWebhookSignature(
      rawBytes,
      request.headers.get("x-hub-signature-256")
    );

    if (!signatureResult.verified) {
      return createErrorResponse(
        "INVALID_WEBHOOK_SIGNATURE",
        signatureResult.reason ?? "Webhook signature verification failed.",
        401
      );
    }
  } catch (error) {
    if (error instanceof WhatsAppConfigError) {
      logger.error("Webhook signature configuration error", {
        missingKeys: error.missingKeys,
      });
      return createErrorResponse("CONFIGURATION_ERROR", error.message, 500);
    }

    logger.error("Unexpected error verifying webhook signature", {
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return createErrorResponse(
      "INTERNAL_SERVER_ERROR",
      "Unable to verify webhook signature.",
      500
    );
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(rawBytes.toString("utf8"));
  } catch {
    return createErrorResponse(
      "INVALID_JSON",
      "Webhook request body must be valid JSON.",
      400
    );
  }

  if (!isValidWhatsAppWebhookPayload(parsedPayload)) {
    return createErrorResponse(
      "INVALID_WEBHOOK_PAYLOAD",
      "Webhook payload does not match Meta WhatsApp structure.",
      400
    );
  }

  try {
    const summary = await handleWhatsAppWebhookEvent(parsedPayload);
    return createSuccessResponse(summary, 200);
  } catch (error) {
    logger.error("Unexpected error processing webhook event", {
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return createErrorResponse(
      "INTERNAL_SERVER_ERROR",
      "Unable to process webhook event.",
      500
    );
  }
}

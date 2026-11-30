import { timingSafeEqual } from "node:crypto";
import type { WhatsAppWebhookChallengeParams } from "@/types";
import { assertServerContext, getWebhookVerifyToken, logger } from "@/utils";

export type WebhookChallengeVerificationResult =
  | {
      verified: true;
      challenge: string;
    }
  | {
      verified: false;
      status: 400 | 403;
      message: string;
    };

function safeTokenEquals(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Verifies Meta webhook GET subscription requests against WEBHOOK_VERIFY_TOKEN.
 */
export function verifyWebhookChallenge(
  params: WhatsAppWebhookChallengeParams
): WebhookChallengeVerificationResult {
  assertServerContext();

  const expectedToken = getWebhookVerifyToken();

  if (!params.mode || !params.verifyToken || !params.challenge) {
    logger.warn("Webhook verification missing required query parameters", {
      hasMode: Boolean(params.mode),
      hasVerifyToken: Boolean(params.verifyToken),
      hasChallenge: Boolean(params.challenge),
    });
    return {
      verified: false,
      status: 400,
      message: "Missing required hub.mode, hub.verify_token, or hub.challenge.",
    };
  }

  if (
    params.mode !== "subscribe" ||
    !safeTokenEquals(params.verifyToken, expectedToken)
  ) {
    logger.warn("Webhook verification rejected due to invalid mode or token", {
      mode: params.mode,
    });
    return {
      verified: false,
      status: 403,
      message: "Webhook verification failed.",
    };
  }

  logger.info("WhatsApp webhook subscription verified successfully");

  return {
    verified: true,
    challenge: params.challenge,
  };
}

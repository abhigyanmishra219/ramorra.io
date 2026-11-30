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
  const envVarPresent = expectedToken.length > 0;

  const normalizedMode = params.mode?.trim() ?? null;
  const normalizedVerifyToken = params.verifyToken?.trim() ?? null;
  const modeMatches = normalizedMode === "subscribe";
  const verifyMatch =
    normalizedVerifyToken !== null &&
    normalizedVerifyToken.length > 0 &&
    safeTokenEquals(normalizedVerifyToken, expectedToken);

  if (
    normalizedMode !== null &&
    normalizedVerifyToken !== null &&
    (!modeMatches || !verifyMatch)
  ) {
    logger.warn("Webhook verification rejected due to invalid mode or token", {
      envVarName: "WEBHOOK_VERIFY_TOKEN",
      envVarPresent,
      hasMode: normalizedMode.length > 0,
      hasVerifyParam: normalizedVerifyToken.length > 0,
      modeMatches,
      verifyMatch,
    });
    return {
      verified: false,
      status: 403,
      message: "Webhook verification failed.",
    };
  }

  if (
    !normalizedMode ||
    !normalizedVerifyToken ||
    params.challenge === null ||
    params.challenge.length === 0
  ) {
    logger.warn("Webhook verification missing required query parameters", {
      envVarName: "WEBHOOK_VERIFY_TOKEN",
      envVarPresent,
      hasMode: Boolean(normalizedMode),
      hasVerifyParam: Boolean(normalizedVerifyToken),
      hasChallenge:
        params.challenge !== null && params.challenge.length > 0,
    });
    return {
      verified: false,
      status: 400,
      message: "Missing required hub.mode, hub.verify_token, or hub.challenge.",
    };
  }

  logger.info("WhatsApp webhook subscription verified successfully", {
    envVarName: "WEBHOOK_VERIFY_TOKEN",
    envVarPresent,
    modeMatches,
    verifyMatch,
  });

  return {
    verified: true,
    challenge: params.challenge,
  };
}

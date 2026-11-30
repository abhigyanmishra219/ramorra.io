import { createHmac, timingSafeEqual } from "node:crypto";
import { assertServerContext, getMetaAppSecret, logger } from "@/utils";

const SHA256_HEADER_PATTERN = /^sha256=([0-9a-f]{64})$/i;

export interface WebhookSignatureVerificationResult {
  verified: boolean;
  reason?: string;
}

/**
 * Verifies Meta's X-Hub-Signature-256 HMAC-SHA256 header against raw request bytes
 * using META_APP_SECRET and timing-safe buffer comparison.
 */
export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null
): WebhookSignatureVerificationResult {
  assertServerContext();

  const appSecret = getMetaAppSecret();

  if (!signatureHeader) {
    logger.warn("Incoming webhook missing X-Hub-Signature-256 header");
    return {
      verified: false,
      reason: "Missing X-Hub-Signature-256 header.",
    };
  }

  const match = SHA256_HEADER_PATTERN.exec(signatureHeader.trim());
  if (!match) {
    logger.warn("Incoming webhook had malformed X-Hub-Signature-256 header");
    return {
      verified: false,
      reason: "Invalid X-Hub-Signature-256 header format.",
    };
  }

  const providedDigest = Buffer.from(match[1], "hex");
  const expectedDigest = createHmac("sha256", appSecret)
    .update(rawBody)
    .digest();

  if (
    providedDigest.length !== expectedDigest.length ||
    !timingSafeEqual(providedDigest, expectedDigest)
  ) {
    logger.warn("Incoming webhook signature mismatch");
    return {
      verified: false,
      reason: "Webhook signature verification failed.",
    };
  }

  return { verified: true };
}

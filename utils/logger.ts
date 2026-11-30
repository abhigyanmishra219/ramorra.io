const SENSITIVE_KEY_PATTERN =
  /token|secret|authorization|password|apikey|api_key|signature|mongodb|connectionstring|uri/i;

const SECRET_ENV_KEYS = [
  "WHATSAPP_TOKEN",
  "WEBHOOK_VERIFY_TOKEN",
  "META_APP_SECRET",
  "MONGODB_URI",
] as const;

/**
 * Scrubs Bearer tokens, MongoDB URIs, and configured secret values from arbitrary strings
 * so credentials cannot leak into logs or client-facing error messages.
 */
export function redactSecretStrings(input: string): string {
  let sanitized = input
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED]")
    .replace(/mongodb(?:\+srv)?:\/\/\S+/gi, "mongodb://[REDACTED]");

  if (typeof process !== "undefined" && process.env) {
    for (const envKey of SECRET_ENV_KEYS) {
      const secretVal = process.env[envKey]?.trim();
      if (secretVal && secretVal.length >= 4 && sanitized.includes(secretVal)) {
        sanitized = sanitized.split(secretVal).join("[REDACTED]");
      }
    }
  }

  return sanitized;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return redactSecretStrings(value);
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }

  if (value !== null && typeof value === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value)) {
      sanitized[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : sanitizeValue(entryValue);
    }
    return sanitized;
  }

  return value;
}

function writeLog(
  level: "info" | "warn" | "error",
  message: string,
  metadata?: Record<string, unknown>
): void {
  const payload = {
    level,
    message: redactSecretStrings(message),
    timestamp: new Date().toISOString(),
    ...(metadata ? { metadata: sanitizeValue(metadata) } : {}),
  };

  console[level](JSON.stringify(payload));
}

/**
 * Structured logger that automatically redacts sensitive credential keys and secret values.
 */
export const logger = {
  info: (message: string, metadata?: Record<string, unknown>) =>
    writeLog("info", message, metadata),
  warn: (message: string, metadata?: Record<string, unknown>) =>
    writeLog("warn", message, metadata),
  error: (message: string, metadata?: Record<string, unknown>) =>
    writeLog("error", message, metadata),
};

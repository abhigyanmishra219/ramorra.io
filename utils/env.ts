import type {
  EnvReadinessStatus,
  WhatsAppConfig,
  WhatsAppMessagingConfig,
} from "@/types";

const MESSAGING_ENV_KEYS = [
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_API_VERSION",
] as const;

const REQUIRED_ENV_KEYS = [
  ...MESSAGING_ENV_KEYS,
  "WEBHOOK_VERIFY_TOKEN",
  "META_APP_SECRET",
  "MONGODB_URI",
] as const;

type RequiredEnvKey = (typeof REQUIRED_ENV_KEYS)[number];

export class WhatsAppConfigError extends Error {
  readonly missingKeys: string[];

  constructor(message: string, missingKeys: string[] = []) {
    super(message);
    this.name = "WhatsAppConfigError";
    this.missingKeys = missingKeys;
  }
}

/**
 * Prevents server-only configuration utilities from being executed in client bundles.
 */
export function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Server environment utilities must not be accessed in browser code."
    );
  }
}

function readEnvValue(key: RequiredEnvKey): string {
  assertServerContext();
  return process.env[key]?.trim() ?? "";
}

/**
 * Returns non-sensitive boolean flags indicating which required environment
 * variables are populated. Safe for health checks and server-rendered diagnostics.
 */
export function getEnvReadiness(): EnvReadinessStatus {
  const whatsappToken = readEnvValue("WHATSAPP_TOKEN").length > 0;
  const phoneNumberId = readEnvValue("WHATSAPP_PHONE_NUMBER_ID").length > 0;
  const apiVersion = readEnvValue("WHATSAPP_API_VERSION").length > 0;
  const webhookVerifyToken = readEnvValue("WEBHOOK_VERIFY_TOKEN").length > 0;
  const metaAppSecret = readEnvValue("META_APP_SECRET").length > 0;
  const mongodbUri = readEnvValue("MONGODB_URI").length > 0;

  return {
    whatsappToken,
    phoneNumberId,
    apiVersion,
    webhookVerifyToken,
    metaAppSecret,
    mongodbUri,
    allConfigured:
      whatsappToken &&
      phoneNumberId &&
      apiVersion &&
      webhookVerifyToken &&
      metaAppSecret &&
      mongodbUri,
  };
}

/**
 * Reads and validates the WhatsApp Cloud API server configuration.
 * Throws an error listing missing variable names (never values) if incomplete.
 */
export function getWhatsAppConfig(): WhatsAppConfig {
  assertServerContext();

  const missingKeys = REQUIRED_ENV_KEYS.filter(
    (key) => readEnvValue(key).length === 0
  );

  if (missingKeys.length > 0) {
    throw new WhatsAppConfigError(
      `Missing required WhatsApp environment variables: ${missingKeys.join(", ")}`,
      missingKeys
    );
  }

  return {
    accessToken: readEnvValue("WHATSAPP_TOKEN"),
    phoneNumberId: readEnvValue("WHATSAPP_PHONE_NUMBER_ID"),
    apiVersion: readEnvValue("WHATSAPP_API_VERSION"),
    webhookVerifyToken: readEnvValue("WEBHOOK_VERIFY_TOKEN"),
    appSecret: readEnvValue("META_APP_SECRET"),
  };
}

/**
 * Reads and validates the credentials required to send WhatsApp Cloud API messages.
 * Throws WhatsAppConfigError listing missing variable names (never values).
 */
export function getWhatsAppMessagingConfig(): WhatsAppMessagingConfig {
  assertServerContext();

  const missingKeys = MESSAGING_ENV_KEYS.filter(
    (key) => readEnvValue(key).length === 0
  );

  if (missingKeys.length > 0) {
    throw new WhatsAppConfigError(
      `Missing required WhatsApp messaging environment variables: ${missingKeys.join(", ")}`,
      missingKeys
    );
  }

  const apiVersion = readEnvValue("WHATSAPP_API_VERSION");
  if (!/^v\d+\.\d+$/.test(apiVersion)) {
    throw new WhatsAppConfigError(
      "WHATSAPP_API_VERSION must follow Meta Graph API format (e.g., v21.0)."
    );
  }

  const phoneNumberId = readEnvValue("WHATSAPP_PHONE_NUMBER_ID");
  if (!/^\d+$/.test(phoneNumberId)) {
    throw new WhatsAppConfigError(
      "WHATSAPP_PHONE_NUMBER_ID must be a numeric identifier."
    );
  }

  return {
    accessToken: readEnvValue("WHATSAPP_TOKEN"),
    phoneNumberId,
    apiVersion,
  };
}

/**
 * Reads the Meta webhook verification token from the server environment.
 * Throws WhatsAppConfigError if WEBHOOK_VERIFY_TOKEN is not configured.
 */
export function getWebhookVerifyToken(): string {
  assertServerContext();
  const verifyToken = readEnvValue("WEBHOOK_VERIFY_TOKEN");
  if (!verifyToken) {
    throw new WhatsAppConfigError(
      "Missing required environment variable: WEBHOOK_VERIFY_TOKEN",
      ["WEBHOOK_VERIFY_TOKEN"]
    );
  }
  return verifyToken;
}

/**
 * Reads the Meta App Secret used to verify X-Hub-Signature-256 webhook headers.
 * Throws WhatsAppConfigError if META_APP_SECRET is not configured.
 */
export function getMetaAppSecret(): string {
  assertServerContext();
  const appSecret = readEnvValue("META_APP_SECRET");
  if (!appSecret) {
    throw new WhatsAppConfigError(
      "Missing required environment variable: META_APP_SECRET",
      ["META_APP_SECRET"]
    );
  }
  return appSecret;
}

/**
 * Reads the MongoDB Atlas connection URI from the server environment.
 * Throws WhatsAppConfigError if MONGODB_URI is not configured.
 */
export function getMongoDbUri(): string {
  assertServerContext();
  const uri = readEnvValue("MONGODB_URI");
  if (!uri) {
    throw new WhatsAppConfigError(
      "Missing required environment variable: MONGODB_URI",
      ["MONGODB_URI"]
    );
  }
  return uri;
}

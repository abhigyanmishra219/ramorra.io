export interface WhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
  webhookVerifyToken: string;
  appSecret: string;
}

export interface WhatsAppMessagingConfig {
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
}

export type WhatsAppMessageType =
  | "text"
  | "template"
  | "image"
  | "document"
  | "interactive";

export interface SendTextMessageInput {
  to: string;
  body: string;
  previewUrl?: boolean;
}

export type WhatsAppTemplateParameter =
  | {
      type: "text";
      text: string;
      parameter_name?: string;
    }
  | {
      type: "currency";
      currency: {
        fallback_value: string;
        code: string;
        amount_1000: number;
      };
    }
  | {
      type: "date_time";
      date_time: {
        fallback_value: string;
      };
    }
  | {
      type: "image";
      image: {
        link?: string;
        id?: string;
      };
    }
  | {
      type: "document";
      document: {
        link?: string;
        id?: string;
        filename?: string;
      };
    }
  | {
      type: "video";
      video: {
        link?: string;
        id?: string;
      };
    };

export type WhatsAppTemplateButtonParameter =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "payload";
      payload: string;
    };

export type WhatsAppTemplateComponent =
  | {
      type: "header" | "body";
      parameters: WhatsAppTemplateParameter[];
    }
  | {
      type: "button";
      sub_type: "url" | "quick_reply";
      index: string;
      parameters: WhatsAppTemplateButtonParameter[];
    };

export interface SendTemplateMessageInput {
  to: string;
  templateName: string;
  languageCode: string;
  components?: WhatsAppTemplateComponent[];
}

export interface SendWhatsAppTemplateRequestBody {
  to: string;
  templateName: string;
  languageCode: string;
  components?: WhatsAppTemplateComponent[];
}

export interface WhatsAppCloudTemplateMessageRequest {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "template";
  template: {
    name: string;
    language: {
      code: string;
    };
    components?: WhatsAppTemplateComponent[];
  };
}

export interface SendWhatsAppTextRequestBody {
  to: string;
  message: string;
  previewUrl?: boolean;
}

export interface WhatsAppCloudTextMessageRequest {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "text";
  text: {
    preview_url?: boolean;
    body: string;
  };
}

export interface WhatsAppCloudApiContact {
  input: string;
  wa_id: string;
}

export interface WhatsAppCloudApiMessage {
  id: string;
  message_status?: string;
}

export interface WhatsAppCloudApiSuccessResponse {
  messaging_product: "whatsapp";
  contacts: WhatsAppCloudApiContact[];
  messages: WhatsAppCloudApiMessage[];
}

export interface WhatsAppCloudApiErrorData {
  messaging_product?: string;
  details?: string;
}

export interface WhatsAppCloudApiErrorDetail {
  message: string;
  type: string;
  code: number;
  error_subcode?: number;
  error_data?: WhatsAppCloudApiErrorData;
  fbtrace_id?: string;
}

export interface WhatsAppCloudApiErrorResponse {
  error: WhatsAppCloudApiErrorDetail;
}

export interface WhatsAppMessageResponse {
  messagingProduct: "whatsapp";
  recipientWaId: string;
  messageId: string;
  messageStatus?: string;
}

export type WhatsAppConnectionState =
  | "connected"
  | "not_configured"
  | "auth_error"
  | "unreachable";

export interface WhatsAppAccountStatus {
  connectionState: WhatsAppConnectionState;
  apiVersion: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  errorMessage?: string;
}

export interface WhatsAppWebhookChallengeParams {
  mode: string | null;
  verifyToken: string | null;
  challenge: string | null;
}

export interface WhatsAppWebhookContact {
  profile?: {
    name?: string;
  };
  wa_id: string;
}

export interface WhatsAppWebhookMediaRef {
  id: string;
  mime_type?: string;
  sha256?: string;
  caption?: string;
  filename?: string;
}

export interface WhatsAppWebhookMessage {
  id: string;
  from: string;
  timestamp: string;
  type: WhatsAppMessageType | string;
  text?: {
    body: string;
  };
  image?: WhatsAppWebhookMediaRef;
  audio?: WhatsAppWebhookMediaRef;
  video?: WhatsAppWebhookMediaRef;
  document?: WhatsAppWebhookMediaRef;
  sticker?: WhatsAppWebhookMediaRef;
  location?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
  interactive?: {
    type: string;
  };
  button?: {
    text: string;
    payload: string;
  };
  reaction?: {
    message_id: string;
    emoji?: string;
  };
}

export interface WhatsAppWebhookStatus {
  id: string;
  status: "sent" | "delivered" | "read" | "failed" | string;
  timestamp: string;
  recipient_id: string;
  errors?: WhatsAppCloudApiErrorDetail[];
}

export interface WhatsAppWebhookChangeValue {
  messaging_product: "whatsapp";
  metadata?: {
    display_phone_number: string;
    phone_number_id: string;
  };
  contacts?: WhatsAppWebhookContact[];
  messages?: WhatsAppWebhookMessage[];
  statuses?: WhatsAppWebhookStatus[];
  errors?: WhatsAppCloudApiErrorDetail[];
}

export interface WhatsAppWebhookChange {
  field: string;
  value: WhatsAppWebhookChangeValue;
}

export interface WhatsAppWebhookEntry {
  id: string;
  changes: WhatsAppWebhookChange[];
}

export interface WhatsAppWebhookPayload {
  object: string;
  entry: WhatsAppWebhookEntry[];
}

export interface ParsedIncomingWhatsAppMessage {
  messageId: string;
  from: string;
  senderName?: string;
  type: string;
  text: string | null;
  timestamp: string;
  timestampIso: string | null;
  phoneNumberId?: string;
  displayPhoneNumber?: string;
  supported: boolean;
}

export type WhatsAppMessageDirection = "incoming" | "outgoing";

export type WhatsAppDeliveryStatus =
  | "accepted"
  | "sent"
  | "delivered"
  | "read"
  | "failed";

export interface StoredWhatsAppMessage {
  id: string;
  messageId: string;
  from: string;
  to: string;
  direction: WhatsAppMessageDirection;
  type: WhatsAppMessageType | string;
  text: string | null;
  senderName?: string;
  templateName?: string;
  timestamp: string;
  status: WhatsAppDeliveryStatus | "received";
  latestStatusAt?: string;
  errorCode?: number;
  errorMessage?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MessageHistoryPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface WebhookProcessingSummary {
  received: true;
  object: string;
  processedMessages: ParsedIncomingWhatsAppMessage[];
  duplicateMessageIds: string[];
  unsupportedMessageCount: number;
  statusUpdatesCount: number;
}

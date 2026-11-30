import type {
  WhatsAppConnectionState,
  WhatsAppDeliveryStatus,
  WhatsAppMessageDirection,
} from "@/types";

export type DashboardTab =
  | "overview"
  | "send"
  | "template"
  | "history"
  | "webhooks"
  | "settings";

export interface MessageActivityRecord {
  id: string;
  direction: WhatsAppMessageDirection;
  from: string;
  to: string;
  senderName?: string;
  message: string;
  messageType: string;
  templateName?: string;
  status: WhatsAppDeliveryStatus | "received";
  httpStatus?: number;
  messageStatus?: string;
  messageId?: string;
  latestStatusAt?: string;
  errorCode?: number;
  errorMessage?: string;
  timestamp: string;
}

export interface SendNotification {
  type: "success" | "error";
  title: string;
  description: string;
  httpStatus?: number;
  messageStatus?: string;
  messageId?: string;
  recipientWaId?: string;
  metaCode?: number;
  fbtraceId?: string;
}

export function getConnectionBadgeMeta(state: WhatsAppConnectionState): {
  label: string;
  variant: "ready" | "pending" | "error" | "neutral";
} {
  switch (state) {
    case "connected":
      return { label: "Connected", variant: "ready" };
    case "not_configured":
      return { label: "Not Configured", variant: "pending" };
    case "auth_error":
      return { label: "Auth Error", variant: "error" };
    case "unreachable":
      return { label: "Unreachable", variant: "error" };
  }
}

export function formatMessageDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

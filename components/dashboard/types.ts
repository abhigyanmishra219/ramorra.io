import type { WhatsAppConnectionState } from "@/types";

export type DashboardTab =
  | "overview"
  | "send"
  | "template"
  | "history"
  | "webhooks"
  | "settings";

export interface MessageActivityRecord {
  id: string;
  to: string;
  message: string;
  messageType?: "text" | "template";
  templateName?: string;
  status: "sent" | "failed";
  httpStatus?: number;
  messageStatus?: string;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  metaCode?: number;
  fbtraceId?: string;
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

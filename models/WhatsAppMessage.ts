import mongoose, { Schema, type Document, type Model } from "mongoose";
import type {
  WhatsAppDeliveryStatus,
  WhatsAppMessageDirection,
} from "@/types";

export interface WhatsAppMessageDocument extends Document {
  messageId: string;
  from: string;
  to: string;
  direction: WhatsAppMessageDirection;
  type: string;
  text: string | null;
  senderName?: string;
  templateName?: string;
  timestamp: Date;
  status: WhatsAppDeliveryStatus | "received";
  latestStatusAt?: Date;
  errorCode?: number;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const WhatsAppMessageSchema = new Schema<WhatsAppMessageDocument>(
  {
    messageId: {
      type: String,
      required: true,
      trim: true,
    },
    from: {
      type: String,
      required: true,
      trim: true,
    },
    to: {
      type: String,
      required: true,
      trim: true,
    },
    direction: {
      type: String,
      required: true,
      enum: ["incoming", "outgoing"],
    },
    type: {
      type: String,
      required: true,
      trim: true,
    },
    text: {
      type: String,
      default: null,
    },
    senderName: {
      type: String,
      default: undefined,
    },
    templateName: {
      type: String,
      default: undefined,
    },
    timestamp: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ["received", "accepted", "sent", "delivered", "read", "failed"],
    },
    latestStatusAt: {
      type: Date,
      default: undefined,
    },
    errorCode: {
      type: Number,
      default: undefined,
    },
    errorMessage: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: true,
    collection: "whatsapp_messages",
  }
);

WhatsAppMessageSchema.index({ messageId: 1 }, { unique: true });
WhatsAppMessageSchema.index({ timestamp: -1, createdAt: -1 });
WhatsAppMessageSchema.index({ direction: 1, timestamp: -1 });

export const WhatsAppMessageModel: Model<WhatsAppMessageDocument> =
  (mongoose.models.WhatsAppMessage as Model<WhatsAppMessageDocument>) ||
  mongoose.model<WhatsAppMessageDocument>(
    "WhatsAppMessage",
    WhatsAppMessageSchema
  );

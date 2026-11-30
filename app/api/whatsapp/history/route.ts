import { connection } from "next/server";
import { defaultMessageStore } from "@/services/messages";
import type { StoredWhatsAppMessage } from "@/types";
import { createSuccessResponse } from "@/utils";

export interface MessageHistoryResponseData {
  messages: StoredWhatsAppMessage[];
}

export async function GET() {
  await connection();

  const messages = await defaultMessageStore.listMessages();

  return createSuccessResponse<MessageHistoryResponseData>({
    messages,
  });
}

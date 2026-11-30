import { Suspense } from "react";
import { connection } from "next/server";
import { WhatsAppDashboard } from "@/components";
import { defaultMessageStore } from "@/services/messages";
import { createWhatsAppService } from "@/services/whatsapp";
import type { MessageHistoryPagination, StoredWhatsAppMessage } from "@/types";
import { getEnvReadiness, logger } from "@/utils";

async function DashboardLoader() {
  await connection();

  const whatsappService = createWhatsAppService();
  const [accountStatus, environment] = await Promise.all([
    whatsappService.getAccountStatus(),
    Promise.resolve(getEnvReadiness()),
  ]);

  let initialMessages: StoredWhatsAppMessage[] = [];
  let initialPagination: MessageHistoryPagination = {
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
    hasMore: false,
  };
  let initialHistoryError: string | null = null;

  try {
    const history = await defaultMessageStore.listMessages({
      page: 1,
      limit: 25,
    });
    initialMessages = history.messages;
    initialPagination = history.pagination;
  } catch (error) {
    logger.error("Failed to load initial MongoDB message history", {
      errorMessage: error instanceof Error ? error.message : "Database error",
    });
    initialHistoryError = "Unable to load message history from MongoDB.";
  }

  return (
    <WhatsAppDashboard
      initialAccountStatus={accountStatus}
      initialEnvironment={environment}
      initialMessages={initialMessages}
      initialPagination={initialPagination}
      initialHistoryError={initialHistoryError}
    />
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500 dark:bg-black dark:text-zinc-400">
      Loading WhatsApp API dashboard...
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardLoader />
    </Suspense>
  );
}

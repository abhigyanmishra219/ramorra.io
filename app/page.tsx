import { Suspense } from "react";
import { connection } from "next/server";
import { WhatsAppDashboard } from "@/components";
import { defaultMessageStore } from "@/services/messages";
import { createWhatsAppService } from "@/services/whatsapp";
import { getEnvReadiness } from "@/utils";

async function DashboardLoader() {
  await connection();

  const whatsappService = createWhatsAppService();
  const [accountStatus, environment, initialMessages] = await Promise.all([
    whatsappService.getAccountStatus(),
    Promise.resolve(getEnvReadiness()),
    defaultMessageStore.listMessages(),
  ]);

  return (
    <WhatsAppDashboard
      initialAccountStatus={accountStatus}
      initialEnvironment={environment}
      initialMessages={initialMessages}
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

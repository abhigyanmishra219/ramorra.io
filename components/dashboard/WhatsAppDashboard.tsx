"use client";

import { useCallback, useState } from "react";
import type {
  ApiResponse,
  EnvReadinessStatus,
  StoredWhatsAppMessage,
  WhatsAppAccountStatus,
} from "@/types";
import { Sidebar } from "./Sidebar";
import { OverviewSection } from "./OverviewSection";
import { MessageComposer } from "./MessageComposer";
import { TemplateComposer } from "./TemplateComposer";
import { MessageHistorySection } from "./MessageHistorySection";
import { WebhooksSection } from "./WebhooksSection";
import { SettingsSection } from "./SettingsSection";
import type { DashboardTab, MessageActivityRecord } from "./types";

interface WhatsAppDashboardProps {
  initialAccountStatus: WhatsAppAccountStatus;
  initialEnvironment: EnvReadinessStatus;
  initialMessages?: StoredWhatsAppMessage[];
}

function toActivityRecord(item: StoredWhatsAppMessage): MessageActivityRecord {
  return {
    id: item.id,
    direction: item.direction,
    to: item.phoneNumber,
    senderName: item.senderName,
    message: item.text ?? `[${item.messageType}]`,
    messageType: item.messageType,
    templateName: item.templateName,
    status: item.status,
    messageId: item.messageId ?? undefined,
    latestStatusAt: item.latestStatusAt,
    errorCode: item.errorCode,
    errorMessage: item.errorMessage,
    metaCode: item.metaCode,
    fbtraceId: item.fbtraceId,
    timestamp: item.timestamp,
  };
}

const TAB_TITLES: Record<
  DashboardTab,
  { title: string; subtitle: string }
> = {
  overview: {
    title: "Overview",
    subtitle:
      "Live Meta Cloud API connection status, test number, and recent messages.",
  },
  send: {
    title: "Send Message",
    subtitle:
      "Compose and dispatch WhatsApp text messages via POST /api/whatsapp/send.",
  },
  template: {
    title: "Template Message",
    subtitle:
      "Send approved WhatsApp template messages via POST /api/whatsapp/template.",
  },
  history: {
    title: "Message History",
    subtitle:
      "Inspect incoming webhook messages, outbound dispatches, and delivery status updates.",
  },
  webhooks: {
    title: "Webhooks",
    subtitle:
      "Callback endpoint routing and verification environment readiness.",
  },
  settings: {
    title: "Settings",
    subtitle:
      "Server-side configuration readiness and non-secret WhatsApp account metadata.",
  },
};

export function WhatsAppDashboard({
  initialAccountStatus,
  initialEnvironment,
  initialMessages = [],
}: WhatsAppDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountStatus, setAccountStatus] =
    useState<WhatsAppAccountStatus>(initialAccountStatus);
  const [environment, setEnvironment] =
    useState<EnvReadinessStatus>(initialEnvironment);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [isRefreshingHistory, setIsRefreshingHistory] = useState(false);
  const [activity, setActivity] = useState<MessageActivityRecord[]>(() =>
    initialMessages.map(toActivityRecord)
  );

  const handleRefreshHistory = useCallback(async () => {
    setIsRefreshingHistory(true);
    try {
      const response = await fetch("/api/whatsapp/history", {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as ApiResponse<{
        messages: StoredWhatsAppMessage[];
      }>;
      if (response.ok && payload.success) {
        setActivity(payload.data.messages.map(toActivityRecord));
      }
    } catch {
      // Preserve currently displayed records if history refresh fails
    } finally {
      setIsRefreshingHistory(false);
    }
  }, []);

  const handleSelectTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    if (tab === "overview" || tab === "history") {
      void handleRefreshHistory();
    }
  };

  const handleRefreshStatus = async () => {
    if (isRefreshingStatus) return;
    setIsRefreshingStatus(true);
    try {
      const response = await fetch("/api/whatsapp/status", {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as ApiResponse<{
        account: WhatsAppAccountStatus;
        environment: EnvReadinessStatus;
      }>;
      if (response.ok && payload.success) {
        setAccountStatus(payload.data.account);
        setEnvironment(payload.data.environment);
      }
    } catch {
      setAccountStatus((prev) => ({
        ...prev,
        connectionState: "unreachable",
        errorMessage: "Unable to refresh status from /api/whatsapp/status.",
      }));
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const handleMessageAttempt = (record: MessageActivityRecord) => {
    setActivity((prev) => [record, ...prev]);
    void handleRefreshHistory();
  };

  const headerMeta = TAB_TITLES[activeTab];

  return (
    <div className="flex min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-black dark:text-zinc-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        accountStatus={accountStatus}
        historyCount={activity.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-zinc-200 bg-white/90 px-4 backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-950/90 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-zinc-200 p-2 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 lg:hidden"
              aria-label="Open navigation menu"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <line x1="4" x2="20" y1="6" y2="6" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="18" y2="18" />
              </svg>
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-zinc-900 dark:text-zinc-100 sm:text-lg">
                {headerMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-zinc-500 dark:text-zinc-400 sm:block">
                {headerMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeTab !== "send" ? (
              <button
                type="button"
                onClick={() => handleSelectTab("send")}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
              >
                Send Message
              </button>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-8">
          {activeTab === "overview" ? (
            <OverviewSection
              accountStatus={accountStatus}
              isRefreshingStatus={isRefreshingStatus}
              onRefreshStatus={handleRefreshStatus}
              activity={activity}
              onNavigate={handleSelectTab}
            />
          ) : null}

          <div className={activeTab === "send" ? "block" : "hidden"}>
            <MessageComposer onMessageAttempt={handleMessageAttempt} />
          </div>

          <div className={activeTab === "template" ? "block" : "hidden"}>
            <TemplateComposer onMessageAttempt={handleMessageAttempt} />
          </div>

          {activeTab === "history" ? (
            <MessageHistorySection
              activity={activity}
              isRefreshingHistory={isRefreshingHistory}
              onRefreshHistory={handleRefreshHistory}
              onNavigate={handleSelectTab}
            />
          ) : null}

          {activeTab === "webhooks" ? (
            <WebhooksSection environment={environment} />
          ) : null}

          {activeTab === "settings" ? (
            <SettingsSection
              accountStatus={accountStatus}
              environment={environment}
              isRefreshingStatus={isRefreshingStatus}
              onRefreshStatus={handleRefreshStatus}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}

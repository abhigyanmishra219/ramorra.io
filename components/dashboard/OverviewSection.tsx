"use client";

import type { WhatsAppAccountStatus } from "@/types";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  getConnectionBadgeMeta,
  type DashboardTab,
  type MessageActivityRecord,
} from "./types";

interface OverviewSectionProps {
  accountStatus: WhatsAppAccountStatus;
  isRefreshingStatus: boolean;
  onRefreshStatus: () => void;
  activity: MessageActivityRecord[];
  onNavigate: (tab: DashboardTab) => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function OverviewSection({
  accountStatus,
  isRefreshingStatus,
  onRefreshStatus,
  activity,
  onNavigate,
}: OverviewSectionProps) {
  const badge = getConnectionBadgeMeta(accountStatus.connectionState);
  const outgoingCount = activity.filter(
    (item) => (item.direction ?? "outgoing") === "outgoing" && item.status !== "failed"
  ).length;
  const incomingCount = activity.filter(
    (item) => item.direction === "incoming"
  ).length;
  const totalFailed = activity.filter((item) => item.status === "failed").length;
  const recentActivity = activity.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              API Status
            </span>
            <StatusBadge label={badge.label} variant={badge.variant} dot />
          </div>
          <p className="mt-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {accountStatus.connectionState === "connected"
              ? "Meta Cloud API Ready"
              : badge.label}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">
              {accountStatus.apiVersion
                ? `Graph ${accountStatus.apiVersion}`
                : "API version missing"}
            </span>
            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={isRefreshingStatus}
              className="text-xs font-medium text-emerald-600 hover:text-emerald-700 disabled:opacity-50 dark:text-emerald-400 dark:hover:text-emerald-300"
            >
              {isRefreshingStatus ? "Checking..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Test Phone Number
            </span>
            {accountStatus.qualityRating ? (
              <StatusBadge
                label={`Quality: ${accountStatus.qualityRating}`}
                variant={
                  accountStatus.qualityRating === "GREEN" ? "ready" : "neutral"
                }
              />
            ) : null}
          </div>
          <p className="mt-3 font-mono text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {accountStatus.displayPhoneNumber ?? "Unavailable"}
          </p>
          <p className="mt-2 truncate text-xs text-zinc-500 dark:text-zinc-400">
            {accountStatus.verifiedName
              ? accountStatus.verifiedName
              : accountStatus.phoneNumberId
                ? `ID: ${accountStatus.phoneNumberId}`
                : "Set WHATSAPP_PHONE_NUMBER_ID"}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-950">
          <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Messages Tracked
          </span>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {outgoingCount + incomingCount}
          </p>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {outgoingCount} outgoing · {incomingCount} incoming
            {totalFailed > 0 ? ` · ${totalFailed} failed` : ""}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-950">
          <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Quick Action
          </span>
          <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
            Dispatch a live WhatsApp text message via Cloud API.
          </p>
          <button
            type="button"
            onClick={() => onNavigate("send")}
            className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            Open Message Composer
          </button>
        </div>
      </div>

      {accountStatus.errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <p className="font-medium">Connection Diagnostic</p>
          <p className="mt-0.5 text-xs">{accountStatus.errorMessage}</p>
        </div>
      ) : null}

      <Card
        title="Recent Messaging Activity"
        subtitle="Latest incoming webhook events and outbound WhatsApp API requests"
      >
        {recentActivity.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-200 px-4 py-10 text-center dark:border-zinc-800">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              No messages recorded yet
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
              Use the Send Message composer or receive an incoming WhatsApp
              webhook message to see activity here.
            </p>
            <button
              type="button"
              onClick={() => onNavigate("send")}
              className="mt-4 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Go to Send Message
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {recentActivity.map((item) => {
                const direction = item.direction ?? "outgoing";
                const isIncoming = direction === "incoming";

                return (
                  <li
                    key={item.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={isIncoming ? "Incoming" : "Outgoing"}
                          variant={isIncoming ? "info" : "neutral"}
                        />
                        <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          +{item.to}
                        </span>
                        <StatusBadge
                          label={
                            isIncoming
                              ? "Received"
                              : item.status === "failed"
                                ? "Failed"
                                : item.status
                          }
                          variant={
                            isIncoming
                              ? "info"
                              : item.status === "failed"
                                ? "error"
                                : "ready"
                          }
                        />
                      </div>
                      <p className="mt-1 truncate text-sm text-zinc-600 dark:text-zinc-400">
                        {item.message}
                      </p>
                      {item.messageId ? (
                        <p className="mt-1 truncate font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          ID: {item.messageId}
                        </p>
                      ) : item.errorMessage ? (
                        <p className="mt-1 truncate text-[11px] text-rose-600 dark:text-rose-400">
                          {item.errorMessage}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 font-mono text-xs text-zinc-400">
                      {formatTime(item.timestamp)}
                    </span>
                  </li>
                );
              })}
            </ul>
            {activity.length > 5 ? (
              <div className="pt-2 text-right">
                <button
                  type="button"
                  onClick={() => onNavigate("history")}
                  className="text-xs font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                >
                  View all {activity.length} messages →
                </button>
              </div>
            ) : null}
          </div>
        )}
      </Card>
    </div>
  );
}

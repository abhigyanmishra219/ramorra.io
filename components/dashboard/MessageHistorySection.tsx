"use client";

import { useState } from "react";
import type { MessageHistoryPagination, WhatsAppMessageDirection } from "@/types";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  formatMessageDateTime,
  type DashboardTab,
  type MessageActivityRecord,
} from "./types";

type HistoryFilter = "all" | WhatsAppMessageDirection;

interface MessageHistorySectionProps {
  activity: MessageActivityRecord[];
  pagination: MessageHistoryPagination;
  filter: HistoryFilter;
  onChangeFilter: (nextFilter: HistoryFilter) => void;
  onChangePage: (nextPage: number) => void;
  isLoadingHistory: boolean;
  historyError: string | null;
  onRefreshHistory: () => void;
  onNavigate: (tab: DashboardTab) => void;
}

function getStatusBadge(item: MessageActivityRecord): {
  label: string;
  variant: "ready" | "pending" | "error" | "info" | "neutral";
} {
  if (item.direction === "incoming" || item.status === "received") {
    return { label: "Received", variant: "info" };
  }
  switch (item.status) {
    case "read":
      return { label: "Read", variant: "ready" };
    case "delivered":
      return { label: "Delivered", variant: "ready" };
    case "sent":
      return { label: "Sent", variant: "ready" };
    case "accepted":
      return { label: "Accepted", variant: "neutral" };
    case "failed":
      return { label: "Failed", variant: "error" };
  }
}

export function MessageHistorySection({
  activity,
  pagination,
  filter,
  onChangeFilter,
  onChangePage,
  isLoadingHistory,
  historyError,
  onRefreshHistory,
  onNavigate,
}: MessageHistorySectionProps) {
  const [copiedRecordId, setCopiedRecordId] = useState<string | null>(null);

  const handleCopy = async (recordId: string, messageId: string) => {
    try {
      await navigator.clipboard.writeText(messageId);
      setCopiedRecordId(recordId);
      setTimeout(() => setCopiedRecordId(null), 2000);
    } catch {
      setCopiedRecordId(null);
    }
  };

  return (
    <Card
      title="Message History"
      subtitle="Persistent incoming webhook messages and outbound WhatsApp API dispatches (auto-refreshes every 10s)"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "incoming", "outgoing"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onChangeFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filter === key
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {key}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefreshHistory}
            disabled={isLoadingHistory}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {isLoadingHistory ? "Refreshing..." : "Refresh"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("send")}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            New Message
          </button>
        </div>
      </div>

      {historyError ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <span>{historyError}</span>
          <button
            type="button"
            onClick={onRefreshHistory}
            className="rounded border border-rose-300 bg-white px-2.5 py-1 font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
          >
            Retry
          </button>
        </div>
      ) : null}

      {isLoadingHistory && activity.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 px-4 py-12 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          Loading message history from MongoDB...
        </div>
      ) : activity.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 px-4 py-12 text-center dark:border-zinc-800">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No messages found
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Send a message or receive an incoming WhatsApp webhook event to see
            persisted records here.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-2.5 pr-4">Direction</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Sender / Recipient</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Message</th>
                  <th className="py-2.5 pr-4">Meta ID</th>
                  <th className="py-2.5 text-right">Date &amp; Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {activity.map((item) => {
                  const isIncoming = item.direction === "incoming";
                  const statusMeta = getStatusBadge(item);

                  return (
                    <tr key={item.id} className="align-top">
                      <td className="py-3 pr-4">
                        <StatusBadge
                          label={isIncoming ? "Incoming" : "Outgoing"}
                          variant={isIncoming ? "info" : "neutral"}
                        />
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge
                          label={statusMeta.label}
                          variant={statusMeta.variant}
                        />
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-zinc-900 dark:text-zinc-100">
                        <div>
                          {isIncoming ? `From: +${item.from}` : `To: +${item.to}`}
                        </div>
                        {item.senderName ? (
                          <div className="mt-0.5 font-sans text-[11px] text-zinc-500 dark:text-zinc-400">
                            {item.senderName}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {item.messageType}
                      </td>
                      <td className="max-w-xs py-3 pr-4 text-xs text-zinc-700 dark:text-zinc-300">
                        <p className="line-clamp-2 break-words">{item.message}</p>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px]">
                        {item.messageId ? (
                          <div className="flex items-center gap-2">
                            <span className="max-w-[160px] truncate text-emerald-700 dark:text-emerald-400">
                              {item.messageId}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(item.id, item.messageId!)}
                              className="rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              {copiedRecordId === item.id ? "Copied" : "Copy"}
                            </button>
                          </div>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400">
                            {item.errorCode ? `#${item.errorCode}: ` : ""}
                            {item.errorMessage ?? "Rejected"}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right font-mono text-xs text-zinc-400">
                        <div>{formatMessageDateTime(item.timestamp)}</div>
                        {item.latestStatusAt ? (
                          <div className="mt-0.5 text-[10px] text-zinc-500">
                            Updated {formatMessageDateTime(item.latestStatusAt)}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4 text-xs text-zinc-500 dark:border-zinc-900 dark:text-zinc-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total}{" "}
              total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || isLoadingHistory}
                onClick={() => onChangePage(pagination.page - 1)}
                className="rounded border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={!pagination.hasMore || isLoadingHistory}
                onClick={() => onChangePage(pagination.page + 1)}
                className="rounded border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

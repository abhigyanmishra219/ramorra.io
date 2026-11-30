"use client";

import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { DashboardTab, MessageActivityRecord } from "./types";

interface MessageHistorySectionProps {
  activity: MessageActivityRecord[];
  onNavigate: (tab: DashboardTab) => void;
}

type HistoryFilter = "all" | "sent" | "failed";

export function MessageHistorySection({
  activity,
  onNavigate,
}: MessageHistorySectionProps) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [copiedRecordId, setCopiedRecordId] = useState<string | null>(null);

  const filtered = activity.filter((item) => {
    if (filter === "all") return true;
    return item.status === filter;
  });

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
      title="Session Message History"
      subtitle="All outbound WhatsApp API requests attempted during this browser session"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(["all", "sent", "failed"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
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

        <button
          type="button"
          onClick={() => onNavigate("send")}
          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          New Message
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 px-4 py-12 text-center dark:border-zinc-800">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No matching messages
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {activity.length === 0
              ? "Send a message to see live delivery tracking and Meta message IDs here."
              : "Try switching the filter above."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Recipient</th>
                <th className="py-2.5 pr-4">Message</th>
                <th className="py-2.5 pr-4">Meta Reference</th>
                <th className="py-2.5 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {filtered.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="py-3 pr-4">
                    <StatusBadge
                      label={item.status === "sent" ? "Accepted" : "Failed"}
                      variant={item.status === "sent" ? "ready" : "error"}
                    />
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs text-zinc-900 dark:text-zinc-100">
                    +{item.to}
                  </td>
                  <td className="max-w-xs py-3 pr-4 text-xs text-zinc-700 dark:text-zinc-300">
                    <p className="line-clamp-2 break-words">{item.message}</p>
                  </td>
                  <td className="py-3 pr-4 font-mono text-[11px]">
                    {item.messageId ? (
                      <div className="flex items-center gap-2">
                        <span className="max-w-[180px] truncate text-emerald-700 dark:text-emerald-400">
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
                        {item.metaCode ? `#${item.metaCode}: ` : ""}
                        {item.errorMessage ?? "Rejected"}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right font-mono text-xs text-zinc-400">
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

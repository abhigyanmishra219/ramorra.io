"use client";

import type { EnvReadinessStatus, WhatsAppAccountStatus } from "@/types";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getConnectionBadgeMeta } from "./types";

interface SettingsSectionProps {
  accountStatus: WhatsAppAccountStatus;
  environment: EnvReadinessStatus;
  isRefreshingStatus: boolean;
  onRefreshStatus: () => void;
}

export function SettingsSection({
  accountStatus,
  environment,
  isRefreshingStatus,
  onRefreshStatus,
}: SettingsSectionProps) {
  const badge = getConnectionBadgeMeta(accountStatus.connectionState);

  const envRows = [
    {
      key: "WHATSAPP_TOKEN",
      description: "Server-only Meta Cloud API Bearer token (never exposed to browser)",
      configured: environment.whatsappToken,
    },
    {
      key: "WHATSAPP_PHONE_NUMBER_ID",
      description: "Meta WhatsApp Business Phone Number ID",
      configured: environment.phoneNumberId,
    },
    {
      key: "WHATSAPP_API_VERSION",
      description: "Meta Graph API version (e.g. v21.0 or v26.0)",
      configured: environment.apiVersion,
    },
    {
      key: "WEBHOOK_VERIFY_TOKEN",
      description: "Verification token for Meta webhook handshake",
      configured: environment.webhookVerifyToken,
    },
    {
      key: "META_APP_SECRET",
      description: "App Secret for verifying incoming webhook signatures",
      configured: environment.metaAppSecret,
    },
    {
      key: "MONGODB_URI",
      description: "MongoDB Atlas connection string for message persistence",
      configured: environment.mongodbUri,
    },
  ];

  return (
    <div className="space-y-6">
      <Card
        title="WhatsApp Account Details"
        subtitle="Non-secret metadata fetched from Meta Graph API via server route /api/whatsapp/status"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <StatusBadge label={badge.label} variant={badge.variant} dot />
          <button
            type="button"
            onClick={onRefreshStatus}
            disabled={isRefreshingStatus}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            {isRefreshingStatus ? "Refreshing..." : "Refresh Connection"}
          </button>
        </div>

        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="rounded-lg border border-zinc-100 p-3 dark:border-zinc-900">
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">
              Display Phone Number
            </dt>
            <dd className="mt-1 font-mono font-medium text-zinc-900 dark:text-zinc-100">
              {accountStatus.displayPhoneNumber ?? "—"}
            </dd>
          </div>
          <div className="rounded-lg border border-zinc-100 p-3 dark:border-zinc-900">
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">
              Verified Business Name
            </dt>
            <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">
              {accountStatus.verifiedName ?? "—"}
            </dd>
          </div>
          <div className="rounded-lg border border-zinc-100 p-3 dark:border-zinc-900">
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">
              Phone Number ID
            </dt>
            <dd className="mt-1 font-mono font-medium text-zinc-900 dark:text-zinc-100">
              {accountStatus.phoneNumberId ?? "—"}
            </dd>
          </div>
          <div className="rounded-lg border border-zinc-100 p-3 dark:border-zinc-900">
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">
              Graph API Version
            </dt>
            <dd className="mt-1 font-mono font-medium text-zinc-900 dark:text-zinc-100">
              {accountStatus.apiVersion ?? "—"}
            </dd>
          </div>
        </dl>
      </Card>

      <Card
        title="Server Environment Readiness"
        subtitle="Boolean checks only — values remain strictly inside .env.local on the server"
      >
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {envRows.map((row) => (
            <li
              key={row.key}
              className="flex items-center justify-between gap-4 py-3"
            >
              <div>
                <code className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {row.key}
                </code>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {row.description}
                </p>
              </div>
              <StatusBadge
                label={row.configured ? "Configured" : "Not Set"}
                variant={row.configured ? "ready" : "pending"}
              />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

"use client";

import type { EnvReadinessStatus } from "@/types";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface WebhooksSectionProps {
  environment: EnvReadinessStatus;
}

export function WebhooksSection({ environment }: WebhooksSectionProps) {
  return (
    <div className="space-y-6">
      <Card
        title="Webhook Configuration"
        subtitle="Endpoint and verification readiness for Meta WhatsApp Cloud API callbacks"
      >
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/50 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Callback Route
              </p>
              <code className="mt-1 block font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                /api/whatsapp/webhook
              </code>
            </div>
            <StatusBadge
              label={
                environment.webhookVerifyToken && environment.metaAppSecret
                  ? "Active (GET & POST)"
                  : "Missing Webhook Secrets"
              }
              variant={
                environment.webhookVerifyToken && environment.metaAppSecret
                  ? "ready"
                  : "pending"
              }
              dot
            />
          </div>

          <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
            <li className="flex items-center justify-between py-3 text-sm">
              <div>
                <code className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  WEBHOOK_VERIFY_TOKEN
                </code>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Required for Meta GET hub.challenge verification
                </p>
              </div>
              <StatusBadge
                label={environment.webhookVerifyToken ? "Configured" : "Not Set"}
                variant={environment.webhookVerifyToken ? "ready" : "pending"}
              />
            </li>
            <li className="flex items-center justify-between py-3 text-sm">
              <div>
                <code className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  META_APP_SECRET
                </code>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Required for X-Hub-Signature-256 HMAC validation
                </p>
              </div>
              <StatusBadge
                label={environment.metaAppSecret ? "Configured" : "Not Set"}
                variant={environment.metaAppSecret ? "ready" : "pending"}
              />
            </li>
          </ul>
        </div>
      </Card>
    </div>
  );
}

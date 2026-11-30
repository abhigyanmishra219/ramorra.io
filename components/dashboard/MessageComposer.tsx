"use client";

import { useRef, useState, type FormEvent } from "react";
import type { ApiResponse, WhatsAppMessageResponse } from "@/types";
import {
  normalizeRecipientPhoneNumber,
  validateSendTextRequest,
} from "@/utils/validation";
import { Card } from "@/components/ui/Card";
import type { MessageActivityRecord, SendNotification } from "./types";

const MAX_MESSAGE_LENGTH = 4096;

interface MessageComposerProps {
  onMessageAttempt: (record: MessageActivityRecord) => void;
}

export function MessageComposer({ onMessageAttempt }: MessageComposerProps) {
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    to?: string;
    message?: string;
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notification, setNotification] = useState<SendNotification | null>(
    null
  );
  const [copiedId, setCopiedId] = useState(false);

  // Synchronous ref lock guarantees rapid double-clicks cannot dispatch duplicate requests.
  const submitLockRef = useRef(false);

  const charCount = message.length;
  const trimmedCount = message.trim().length;
  const isOverLimit = trimmedCount > MAX_MESSAGE_LENGTH;

  const validateFields = (): boolean => {
    const result = validateSendTextRequest({
      to: recipient,
      message,
      previewUrl,
    });

    if (result.ok) {
      setFieldErrors({});
      return true;
    }

    if (result.error.code === "INVALID_RECIPIENT") {
      setFieldErrors({ to: result.error.message });
    } else if (
      result.error.code === "INVALID_MESSAGE" ||
      result.error.code === "MESSAGE_TOO_LONG"
    ) {
      setFieldErrors({ message: result.error.message });
    } else {
      setFieldErrors({ message: result.error.message });
    }

    return false;
  };

  const handleCopyMessageId = async (messageId: string) => {
    try {
      await navigator.clipboard.writeText(messageId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      setCopiedId(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitLockRef.current || isSubmitting) {
      return;
    }

    setNotification(null);
    setCopiedId(false);

    if (!validateFields()) {
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    const normalizedTo = normalizeRecipientPhoneNumber(recipient);
    const trimmedMessage = message.trim();

    try {
      const response = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: normalizedTo,
          message: trimmedMessage,
          previewUrl,
        }),
      });

      const payload = (await response.json()) as ApiResponse<WhatsAppMessageResponse>;

      if (response.ok && payload.success && payload.data.messageId) {
        const record: MessageActivityRecord = {
          id: crypto.randomUUID(),
          direction: "outgoing",
          to: payload.data.recipientWaId,
          message: trimmedMessage,
          messageType: "text",
          status: "accepted",
          httpStatus: response.status,
          messageStatus: payload.data.messageStatus,
          messageId: payload.data.messageId,
          timestamp: payload.timestamp,
        };

        onMessageAttempt(record);
        setNotification({
          type: "success",
          title: "Message accepted by Meta WhatsApp Cloud API",
          description: `Dispatched to +${payload.data.recipientWaId}.`,
          messageId: payload.data.messageId,
          recipientWaId: payload.data.recipientWaId,
        });
        setMessage("");
        setFieldErrors({});
      } else {
        const errorDetail = !payload.success ? payload.error : undefined;
        const details = errorDetail?.details as
          | { metaCode?: number; fbtraceId?: string; details?: string }
          | undefined;

        const errorMessage =
          details?.details ??
          errorDetail?.message ??
          "WhatsApp Cloud API rejected the message request.";

        const record: MessageActivityRecord = {
          id: crypto.randomUUID(),
          direction: "outgoing",
          to: normalizedTo,
          message: trimmedMessage,
          messageType: "text",
          status: "failed",
          errorCode: errorDetail?.code,
          errorMessage,
          metaCode: details?.metaCode,
          fbtraceId: details?.fbtraceId,
          timestamp: new Date().toISOString(),
        };

        onMessageAttempt(record);
        setNotification({
          type: "error",
          title: "Message delivery rejected",
          description: errorMessage,
          metaCode: details?.metaCode,
          fbtraceId: details?.fbtraceId,
        });
      }
    } catch {
      const record: MessageActivityRecord = {
        id: crypto.randomUUID(),
        direction: "outgoing",
        to: normalizedTo,
        message: trimmedMessage,
        messageType: "text",
        status: "failed",
        errorCode: "NETWORK_ERROR",
        errorMessage: "Unable to reach /api/whatsapp/send.",
        timestamp: new Date().toISOString(),
      };

      onMessageAttempt(record);
      setNotification({
        type: "error",
        title: "Request failed",
        description:
          "Unable to reach the backend endpoint. Check that the server is running and try again.",
      });
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {notification ? (
        <div
          role={notification.type === "error" ? "alert" : "status"}
          className={`rounded-xl border p-4 ${
            notification.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-100"
              : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-100"
          }`}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm font-semibold">{notification.title}</p>
              <p className="mt-0.5 text-xs opacity-90">
                {notification.description}
              </p>
              {notification.messageId ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium">Meta Message ID:</span>
                  <code className="rounded bg-white/80 px-2 py-0.5 font-mono text-xs text-emerald-900 dark:bg-black/40 dark:text-emerald-200">
                    {notification.messageId}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyMessageId(notification.messageId!)}
                    className="rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900"
                  >
                    {copiedId ? "Copied" : "Copy ID"}
                  </button>
                </div>
              ) : null}
              {notification.metaCode !== undefined || notification.fbtraceId ? (
                <p className="mt-2 font-mono text-[11px] opacity-80">
                  {notification.metaCode !== undefined
                    ? `Meta Code: ${notification.metaCode}`
                    : ""}
                  {notification.metaCode !== undefined && notification.fbtraceId
                    ? " · "
                    : ""}
                  {notification.fbtraceId
                    ? `Trace ID: ${notification.fbtraceId}`
                    : ""}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="self-start rounded px-2 py-1 text-xs font-medium opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <Card
        title="Send WhatsApp Message"
        subtitle="Dispatches a text message through POST /api/whatsapp/send to Meta's Cloud API"
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label
              htmlFor="recipient-phone"
              className="block text-sm font-medium text-zinc-900 dark:text-zinc-100"
            >
              Recipient Phone Number
            </label>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              International E.164 format with country code (e.g.{" "}
              <code className="font-mono">+919555536312</code>).
            </p>
            <input
              id="recipient-phone"
              name="to"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+919555536312"
              value={recipient}
              disabled={isSubmitting}
              onChange={(event) => {
                setRecipient(event.target.value);
                if (fieldErrors.to) {
                  setFieldErrors((prev) => ({ ...prev, to: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.to)}
              className={`mt-2 block w-full rounded-lg border bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-900 outline-hidden transition-colors placeholder:text-zinc-400 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-900 dark:text-zinc-100 ${
                fieldErrors.to
                  ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                  : "border-zinc-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-700"
              }`}
            />
            {fieldErrors.to ? (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {fieldErrors.to}
              </p>
            ) : null}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="message-body"
                className="block text-sm font-medium text-zinc-900 dark:text-zinc-100"
              >
                Message
              </label>
              <span
                className={`font-mono text-xs ${
                  isOverLimit
                    ? "font-semibold text-rose-600 dark:text-rose-400"
                    : charCount > 3600
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                {charCount} / {MAX_MESSAGE_LENGTH}
              </span>
            </div>
            <textarea
              id="message-body"
              name="message"
              rows={5}
              placeholder="Write your WhatsApp message..."
              value={message}
              disabled={isSubmitting}
              onChange={(event) => {
                setMessage(event.target.value);
                if (fieldErrors.message) {
                  setFieldErrors((prev) => ({ ...prev, message: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.message)}
              className={`mt-2 block w-full resize-y rounded-lg border bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-hidden transition-colors placeholder:text-zinc-400 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-900 dark:text-zinc-100 ${
                fieldErrors.message || isOverLimit
                  ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                  : "border-zinc-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-700"
              }`}
            />
            {fieldErrors.message ? (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {fieldErrors.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-4 border-t border-zinc-100 pt-4 dark:border-zinc-900 sm:flex-row sm:items-center sm:justify-between">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={previewUrl}
                disabled={isSubmitting}
                onChange={(event) => setPreviewUrl(event.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
              Enable URL link preview (`preview_url`)
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    />
                  </svg>
                  Sending...
                </>
              ) : (
                "Send Message"
              )}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}

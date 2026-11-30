"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import type {
  ApiResponse,
  WhatsAppMessageResponse,
  WhatsAppTemplateComponent,
} from "@/types";
import {
  normalizeRecipientPhoneNumber,
  validateSendTemplateRequest,
} from "@/utils/validation";
import { Card } from "@/components/ui/Card";
import type { MessageActivityRecord, SendNotification } from "./types";

const PRESET_TEMPLATES = [
  {
    id: "hello_world",
    label: "hello_world (Meta sample template)",
    defaultLanguage: "en_US",
  },
  {
    id: "__custom__",
    label: "Custom template name...",
    defaultLanguage: "en_US",
  },
] as const;

const LANGUAGE_PRESETS = [
  { code: "en_US", label: "English (US) — en_US" },
  { code: "en", label: "English — en" },
  { code: "en_GB", label: "English (UK) — en_GB" },
  { code: "hi_IN", label: "Hindi — hi_IN" },
  { code: "es_ES", label: "Spanish — es_ES" },
  { code: "fr_FR", label: "French — fr_FR" },
  { code: "pt_BR", label: "Portuguese (BR) — pt_BR" },
  { code: "de_DE", label: "German — de_DE" },
  { code: "ar", label: "Arabic — ar" },
  { code: "__custom__", label: "Custom language code..." },
] as const;

type HeaderType = "none" | "text" | "image" | "document" | "video";
type ButtonType = "none" | "url" | "quick_reply";

interface TemplateComposerProps {
  onMessageAttempt: (record: MessageActivityRecord) => void;
}

interface FieldErrors {
  to?: string;
  templateName?: string;
  languageCode?: string;
  components?: string;
}

export function TemplateComposer({ onMessageAttempt }: TemplateComposerProps) {
  const [recipient, setRecipient] = useState("");
  const [templateSelection, setTemplateSelection] =
    useState<string>("hello_world");
  const [customTemplateName, setCustomTemplateName] = useState("");
  const [languageSelection, setLanguageSelection] = useState<string>("en_US");
  const [customLanguageCode, setCustomLanguageCode] = useState("");

  // Optional template components
  const [headerType, setHeaderType] = useState<HeaderType>("none");
  const [headerValue, setHeaderValue] = useState("");
  const [headerFilename, setHeaderFilename] = useState("");
  const [bodyParams, setBodyParams] = useState<string[]>([]);
  const [buttonType, setButtonType] = useState<ButtonType>("none");
  const [buttonIndex, setButtonIndex] = useState("0");
  const [buttonValue, setButtonValue] = useState("");
  const [showPayloadPreview, setShowPayloadPreview] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notification, setNotification] = useState<SendNotification | null>(
    null
  );
  const [copiedId, setCopiedId] = useState(false);

  const submitLockRef = useRef(false);

  const resolvedTemplateName =
    templateSelection === "__custom__"
      ? customTemplateName.trim()
      : templateSelection;
  const resolvedLanguageCode =
    languageSelection === "__custom__"
      ? customLanguageCode.trim()
      : languageSelection;

  const builtComponents = useMemo<WhatsAppTemplateComponent[]>(() => {
    const components: WhatsAppTemplateComponent[] = [];

    if (headerType === "text") {
      components.push({
        type: "header",
        parameters: [{ type: "text", text: headerValue }],
      });
    } else if (headerType === "image") {
      components.push({
        type: "header",
        parameters: [{ type: "image", image: { link: headerValue } }],
      });
    } else if (headerType === "video") {
      components.push({
        type: "header",
        parameters: [{ type: "video", video: { link: headerValue } }],
      });
    } else if (headerType === "document") {
      components.push({
        type: "header",
        parameters: [
          {
            type: "document",
            document: {
              link: headerValue,
              ...(headerFilename.trim()
                ? { filename: headerFilename.trim() }
                : {}),
            },
          },
        ],
      });
    }

    if (bodyParams.length > 0) {
      components.push({
        type: "body",
        parameters: bodyParams.map((value) => ({
          type: "text",
          text: value,
        })),
      });
    }

    if (buttonType === "url") {
      components.push({
        type: "button",
        sub_type: "url",
        index: buttonIndex,
        parameters: [{ type: "text", text: buttonValue }],
      });
    } else if (buttonType === "quick_reply") {
      components.push({
        type: "button",
        sub_type: "quick_reply",
        index: buttonIndex,
        parameters: [{ type: "payload", payload: buttonValue }],
      });
    }

    return components;
  }, [
    bodyParams,
    buttonIndex,
    buttonType,
    buttonValue,
    headerFilename,
    headerType,
    headerValue,
  ]);

  const handleCopyMessageId = async (messageId: string) => {
    try {
      await navigator.clipboard.writeText(messageId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      setCopiedId(false);
    }
  };

  const handleTemplateSelectionChange = (nextValue: string) => {
    setTemplateSelection(nextValue);
    const preset = PRESET_TEMPLATES.find((item) => item.id === nextValue);
    if (preset && nextValue !== "__custom__") {
      setLanguageSelection(preset.defaultLanguage);
    }
    setFieldErrors((prev) => ({ ...prev, templateName: undefined }));
  };

  const handleAddBodyParam = () => {
    setBodyParams((prev) => [...prev, ""]);
    setFieldErrors((prev) => ({ ...prev, components: undefined }));
  };

  const handleUpdateBodyParam = (idx: number, value: string) => {
    setBodyParams((prev) => prev.map((item, i) => (i === idx ? value : item)));
    setFieldErrors((prev) => ({ ...prev, components: undefined }));
  };

  const handleRemoveBodyParam = (idx: number) => {
    setBodyParams((prev) => prev.filter((_, i) => i !== idx));
    setFieldErrors((prev) => ({ ...prev, components: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitLockRef.current || isSubmitting) {
      return;
    }

    setNotification(null);
    setCopiedId(false);

    const requestPayload = {
      to: recipient,
      templateName: resolvedTemplateName,
      languageCode: resolvedLanguageCode,
      ...(builtComponents.length > 0 ? { components: builtComponents } : {}),
    };

    const validation = validateSendTemplateRequest(requestPayload);
    if (!validation.ok) {
      const code = validation.error.code;
      const msg = validation.error.message;
      if (code === "INVALID_RECIPIENT") {
        setFieldErrors({ to: msg });
      } else if (code === "INVALID_TEMPLATE_NAME") {
        setFieldErrors({ templateName: msg });
      } else if (code === "INVALID_LANGUAGE_CODE") {
        setFieldErrors({ languageCode: msg });
      } else {
        setFieldErrors({ components: msg });
      }
      return;
    }

    setFieldErrors({});
    submitLockRef.current = true;
    setIsSubmitting(true);

    const normalizedTo = normalizeRecipientPhoneNumber(recipient);
    const summaryLabel = `[Template: ${validation.data.templateName} (${validation.data.languageCode})]`;

    try {
      const response = await fetch("/api/whatsapp/template", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(validation.data),
      });

      const payload =
        (await response.json()) as ApiResponse<WhatsAppMessageResponse>;

      if (response.ok && payload.success && payload.data.messageId) {
        const record: MessageActivityRecord = {
          id: crypto.randomUUID(),
          direction: "outgoing",
          to: payload.data.recipientWaId,
          message: summaryLabel,
          messageType: "template",
          templateName: validation.data.templateName,
          status: "accepted",
          httpStatus: response.status,
          messageStatus: payload.data.messageStatus,
          messageId: payload.data.messageId,
          timestamp: payload.timestamp,
        };

        onMessageAttempt(record);
        setNotification({
          type: "success",
          title: "Template message accepted by Meta WhatsApp Cloud API",
          description: `Template '${validation.data.templateName}' (${validation.data.languageCode}) dispatched to +${payload.data.recipientWaId}.`,
          httpStatus: response.status,
          messageStatus: payload.data.messageStatus,
          messageId: payload.data.messageId,
          recipientWaId: payload.data.recipientWaId,
        });
      } else {
        const errorDetail = !payload.success ? payload.error : undefined;
        const details = errorDetail?.details as
          | { metaCode?: number; fbtraceId?: string; details?: string }
          | undefined;

        const errorMessage =
          details?.details ??
          errorDetail?.message ??
          "Meta WhatsApp Cloud API rejected the template message.";

        const record: MessageActivityRecord = {
          id: crypto.randomUUID(),
          direction: "outgoing",
          to: normalizedTo,
          message: summaryLabel,
          messageType: "template",
          templateName: validation.data.templateName,
          status: "failed",
          httpStatus: response.status,
          errorCode: errorDetail?.code,
          errorMessage,
          metaCode: details?.metaCode,
          fbtraceId: details?.fbtraceId,
          timestamp: new Date().toISOString(),
        };

        onMessageAttempt(record);
        setNotification({
          type: "error",
          title: "Template message failed",
          description: errorMessage,
          httpStatus: response.status,
          metaCode: details?.metaCode,
          fbtraceId: details?.fbtraceId,
        });
      }
    } catch {
      const record: MessageActivityRecord = {
        id: crypto.randomUUID(),
        direction: "outgoing",
        to: normalizedTo,
        message: summaryLabel,
        messageType: "template",
        templateName: validation.data.templateName,
        status: "failed",
        errorCode: "NETWORK_ERROR",
        errorMessage: "Unable to reach /api/whatsapp/template.",
        timestamp: new Date().toISOString(),
      };

      onMessageAttempt(record);
      setNotification({
        type: "error",
        title: "Request failed",
        description:
          "Unable to reach /api/whatsapp/template. Check that the server is running and try again.",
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
            <div className="space-y-2">
              <div>
                <p className="text-sm font-semibold">{notification.title}</p>
                <p className="mt-0.5 text-xs opacity-90">
                  {notification.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {notification.httpStatus !== undefined ? (
                  <span className="rounded bg-white/80 px-2 py-0.5 font-mono font-medium dark:bg-black/40">
                    HTTP {notification.httpStatus}
                  </span>
                ) : null}
                {notification.messageStatus ? (
                  <span className="rounded bg-white/80 px-2 py-0.5 font-mono font-medium dark:bg-black/40">
                    Meta Status: {notification.messageStatus}
                  </span>
                ) : null}
              </div>

              {notification.messageId ? (
                <div className="flex flex-wrap items-center gap-2">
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
                <p className="font-mono text-[11px] opacity-80">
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
        title="Send Template Message"
        subtitle="Dispatch approved Meta WhatsApp templates via POST /api/whatsapp/template"
      >
        <div className="mb-5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          Template availability and parameter schemas are verified by Meta&apos;s
          Cloud API when sent. Appearing as a quick preset does not guarantee a
          template is active in your WhatsApp Business Account.
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label
              htmlFor="template-recipient"
              className="block text-sm font-medium text-zinc-900 dark:text-zinc-100"
            >
              Recipient Phone Number
            </label>
            <input
              id="template-recipient"
              type="tel"
              inputMode="tel"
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
              className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-900 outline-hidden placeholder:text-zinc-400 disabled:opacity-60 dark:bg-zinc-900 dark:text-zinc-100 ${
                fieldErrors.to
                  ? "border-rose-400 focus:border-rose-500"
                  : "border-zinc-300 focus:border-emerald-500 dark:border-zinc-700"
              }`}
            />
            {fieldErrors.to ? (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {fieldErrors.to}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="template-select"
                className="block text-sm font-medium text-zinc-900 dark:text-zinc-100"
              >
                Template Name
              </label>
              <select
                id="template-select"
                value={templateSelection}
                disabled={isSubmitting}
                onChange={(event) =>
                  handleTemplateSelectionChange(event.target.value)
                }
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-hidden focus:border-emerald-500 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {PRESET_TEMPLATES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>

              {templateSelection === "__custom__" ? (
                <input
                  type="text"
                  placeholder="order_confirmation"
                  value={customTemplateName}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    setCustomTemplateName(event.target.value);
                    if (fieldErrors.templateName) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        templateName: undefined,
                      }));
                    }
                  }}
                  className="mt-2 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 font-mono text-sm text-zinc-900 outline-hidden focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              ) : null}

              {fieldErrors.templateName ? (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.templateName}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="template-language"
                className="block text-sm font-medium text-zinc-900 dark:text-zinc-100"
              >
                Language Code
              </label>
              <select
                id="template-language"
                value={languageSelection}
                disabled={isSubmitting}
                onChange={(event) => {
                  setLanguageSelection(event.target.value);
                  if (fieldErrors.languageCode) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      languageCode: undefined,
                    }));
                  }
                }}
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-hidden focus:border-emerald-500 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {LANGUAGE_PRESETS.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>

              {languageSelection === "__custom__" ? (
                <input
                  type="text"
                  placeholder="en_US"
                  value={customLanguageCode}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    setCustomLanguageCode(event.target.value);
                    if (fieldErrors.languageCode) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        languageCode: undefined,
                      }));
                    }
                  }}
                  className="mt-2 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 font-mono text-sm text-zinc-900 outline-hidden focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              ) : null}

              {fieldErrors.languageCode ? (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.languageCode}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Template Components &amp; Parameters
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Leave empty for parameter-free templates like{" "}
                <code className="font-mono">hello_world</code>, or configure
                header, body, and button parameters required by your template.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="header-type"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Header Parameter
              </label>
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  id="header-type"
                  value={headerType}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    setHeaderType(event.target.value as HeaderType);
                    setHeaderValue("");
                    setHeaderFilename("");
                    setFieldErrors((prev) => ({
                      ...prev,
                      components: undefined,
                    }));
                  }}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="none">None</option>
                  <option value="text">Text variable</option>
                  <option value="image">Image URL</option>
                  <option value="document">Document URL</option>
                  <option value="video">Video URL</option>
                </select>

                {headerType !== "none" ? (
                  <input
                    type={headerType === "text" ? "text" : "url"}
                    placeholder={
                      headerType === "text"
                        ? "Header variable value"
                        : "https://example.com/media"
                    }
                    value={headerValue}
                    disabled={isSubmitting}
                    onChange={(event) => {
                      setHeaderValue(event.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        components: undefined,
                      }));
                    }}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                ) : null}
              </div>

              {headerType === "document" ? (
                <input
                  type="text"
                  placeholder="Optional document filename (e.g. invoice.pdf)"
                  value={headerFilename}
                  disabled={isSubmitting}
                  onChange={(event) => setHeaderFilename(event.target.value)}
                  className="mt-2 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              ) : null}
            </div>

            <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Body Parameters ({"{{1}}"}, {"{{2}}"}, ...)
                </span>
                <button
                  type="button"
                  onClick={handleAddBodyParam}
                  disabled={isSubmitting}
                  className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  + Add Body Parameter
                </button>
              </div>

              {bodyParams.length > 0 ? (
                <div className="space-y-2">
                  {bodyParams.map((paramValue, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-12 shrink-0 font-mono text-xs text-zinc-500">
                        {`{{${idx + 1}}}`}
                      </span>
                      <input
                        type="text"
                        placeholder={`Value for parameter ${idx + 1}`}
                        value={paramValue}
                        disabled={isSubmitting}
                        onChange={(event) =>
                          handleUpdateBodyParam(idx, event.target.value)
                        }
                        className="block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveBodyParam(idx)}
                        disabled={isSubmitting}
                        className="rounded-md px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
              <label
                htmlFor="button-type"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Button Parameter
              </label>
              <div className="grid gap-2 sm:grid-cols-4">
                <select
                  id="button-type"
                  value={buttonType}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    setButtonType(event.target.value as ButtonType);
                    setButtonValue("");
                    setFieldErrors((prev) => ({
                      ...prev,
                      components: undefined,
                    }));
                  }}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="none">None</option>
                  <option value="url">Dynamic URL suffix</option>
                  <option value="quick_reply">Quick Reply payload</option>
                </select>

                {buttonType !== "none" ? (
                  <>
                    <input
                      type="text"
                      maxLength={1}
                      placeholder="Index (0)"
                      value={buttonIndex}
                      disabled={isSubmitting}
                      onChange={(event) => {
                        setButtonIndex(event.target.value);
                        setFieldErrors((prev) => ({
                          ...prev,
                          components: undefined,
                        }));
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <input
                      type="text"
                      placeholder={
                        buttonType === "url"
                          ? "Dynamic URL suffix (e.g. TRACK_123)"
                          : "Quick reply payload"
                      }
                      value={buttonValue}
                      disabled={isSubmitting}
                      onChange={(event) => {
                        setButtonValue(event.target.value);
                        setFieldErrors((prev) => ({
                          ...prev,
                          components: undefined,
                        }));
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </>
                ) : null}
              </div>
            </div>

            {fieldErrors.components ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {fieldErrors.components}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-900 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => setShowPayloadPreview((prev) => !prev)}
              className="self-start text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              {showPayloadPreview
                ? "Hide Meta JSON Preview"
                : "Preview Meta JSON Payload"}
            </button>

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
                  Sending Template...
                </>
              ) : (
                "Send Template Message"
              )}
            </button>
          </div>

          {showPayloadPreview ? (
            <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-950 p-4 font-mono text-xs text-zinc-100 dark:border-zinc-800">
              {JSON.stringify(
                {
                  messaging_product: "whatsapp",
                  recipient_type: "individual",
                  to: normalizeRecipientPhoneNumber(recipient) || "<recipient>",
                  type: "template",
                  template: {
                    name: resolvedTemplateName || "<template_name>",
                    language: {
                      code: resolvedLanguageCode || "<language_code>",
                    },
                    ...(builtComponents.length > 0
                      ? { components: builtComponents }
                      : {}),
                  },
                },
                null,
                2
              )}
            </pre>
          ) : null}
        </form>
      </Card>
    </div>
  );
}

import type {
  SendWhatsAppTemplateRequestBody,
  SendWhatsAppTextRequestBody,
  WhatsAppTemplateButtonParameter,
  WhatsAppTemplateComponent,
  WhatsAppTemplateParameter,
} from "@/types";

const MAX_WHATSAPP_TEXT_LENGTH = 4096;
const E164_DIGITS_PATTERN = /^[1-9]\d{6,14}$/;
const TEMPLATE_NAME_PATTERN = /^[a-z0-9_]{1,512}$/;
const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(_[A-Za-z0-9]{2,4})?$/;

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

/**
 * Normalizes a phone number by trimming whitespace and removing an optional
 * leading '+' so it matches Meta Cloud API's expected international digit format.
 */
export function normalizeRecipientPhoneNumber(rawPhoneNumber: string): string {
  const trimmed = rawPhoneNumber.trim();
  return trimmed.startsWith("+") ? trimmed.slice(1) : trimmed;
}

/**
 * Validates the JSON payload for sending a WhatsApp text message.
 */
export function validateSendTextRequest(
  payload: unknown
): ValidationResult<SendWhatsAppTextRequestBody> {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      error: {
        code: "INVALID_PAYLOAD",
        message: "Request body must be a JSON object.",
      },
    };
  }

  const record = payload as Record<string, unknown>;

  if (typeof record.to !== "string" || record.to.trim().length === 0) {
    return {
      ok: false,
      error: {
        code: "INVALID_RECIPIENT",
        message:
          "Field 'to' is required and must be a valid international phone number.",
      },
    };
  }

  const normalizedTo = normalizeRecipientPhoneNumber(record.to);
  if (!E164_DIGITS_PATTERN.test(normalizedTo)) {
    return {
      ok: false,
      error: {
        code: "INVALID_RECIPIENT",
        message:
          "Field 'to' must be an international E.164 phone number (7 to 15 digits, optional leading '+').",
      },
    };
  }

  if (typeof record.message !== "string" || record.message.trim().length === 0) {
    return {
      ok: false,
      error: {
        code: "INVALID_MESSAGE",
        message: "Field 'message' is required and must be a non-empty string.",
      },
    };
  }

  const trimmedMessage = record.message.trim();
  if (trimmedMessage.length > MAX_WHATSAPP_TEXT_LENGTH) {
    return {
      ok: false,
      error: {
        code: "MESSAGE_TOO_LONG",
        message: `Field 'message' must not exceed ${MAX_WHATSAPP_TEXT_LENGTH} characters.`,
      },
    };
  }

  if (
    record.previewUrl !== undefined &&
    typeof record.previewUrl !== "boolean"
  ) {
    return {
      ok: false,
      error: {
        code: "INVALID_PREVIEW_URL",
        message: "Field 'previewUrl' must be a boolean when provided.",
      },
    };
  }

  return {
    ok: true,
    data: {
      to: normalizedTo,
      message: trimmedMessage,
      ...(typeof record.previewUrl === "boolean"
        ? { previewUrl: record.previewUrl }
        : {}),
    },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateMediaSource(
  source: unknown,
  label: string
): string | null {
  if (!isPlainObject(source)) {
    return `${label} must be an object containing 'link' or 'id'.`;
  }
  const hasLink = isNonEmptyString(source.link);
  const hasId = isNonEmptyString(source.id);
  if (!hasLink && !hasId) {
    return `${label} requires a non-empty 'link' or 'id'.`;
  }
  if (hasLink) {
    try {
      const parsed = new URL((source.link as string).trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return `${label}.link must use http or https.`;
      }
    } catch {
      return `${label}.link must be a valid URL.`;
    }
  }
  return null;
}

function validateTemplateParameter(
  param: unknown,
  index: number,
  componentLabel: string
): ValidationResult<WhatsAppTemplateParameter> {
  if (!isPlainObject(param) || !isNonEmptyString(param.type)) {
    return {
      ok: false,
      error: {
        code: "INVALID_TEMPLATE_PARAMETER",
        message: `${componentLabel} parameter #${index + 1} must include a valid 'type'.`,
      },
    };
  }

  switch (param.type) {
    case "text": {
      if (!isNonEmptyString(param.text)) {
        return {
          ok: false,
          error: {
            code: "MISSING_TEMPLATE_PARAMETER",
            message: `${componentLabel} text parameter #${index + 1} cannot be empty.`,
          },
        };
      }
      return {
        ok: true,
        data: {
          type: "text",
          text: param.text.trim(),
          ...(isNonEmptyString(param.parameter_name)
            ? { parameter_name: param.parameter_name.trim() }
            : {}),
        },
      };
    }

    case "image":
    case "video":
    case "document": {
      const mediaType = param.type;
      const err = validateMediaSource(
        param[mediaType],
        `${componentLabel} ${mediaType} parameter #${index + 1}`
      );
      if (err) {
        return {
          ok: false,
          error: { code: "INVALID_TEMPLATE_PARAMETER", message: err },
        };
      }
      const media = param[mediaType] as Record<string, unknown>;
      const normalizedMedia = {
        ...(isNonEmptyString(media.link) ? { link: media.link.trim() } : {}),
        ...(isNonEmptyString(media.id) ? { id: media.id.trim() } : {}),
        ...(mediaType === "document" && isNonEmptyString(media.filename)
          ? { filename: media.filename.trim() }
          : {}),
      };
      if (mediaType === "image") {
        return { ok: true, data: { type: "image", image: normalizedMedia } };
      }
      if (mediaType === "video") {
        return { ok: true, data: { type: "video", video: normalizedMedia } };
      }
      return {
        ok: true,
        data: { type: "document", document: normalizedMedia },
      };
    }

    case "currency": {
      if (
        !isPlainObject(param.currency) ||
        !isNonEmptyString(param.currency.fallback_value) ||
        !isNonEmptyString(param.currency.code) ||
        typeof param.currency.amount_1000 !== "number" ||
        !Number.isFinite(param.currency.amount_1000)
      ) {
        return {
          ok: false,
          error: {
            code: "INVALID_TEMPLATE_PARAMETER",
            message: `${componentLabel} currency parameter #${index + 1} requires fallback_value, code, and numeric amount_1000.`,
          },
        };
      }
      return {
        ok: true,
        data: {
          type: "currency",
          currency: {
            fallback_value: param.currency.fallback_value.trim(),
            code: param.currency.code.trim(),
            amount_1000: param.currency.amount_1000,
          },
        },
      };
    }

    case "date_time": {
      if (
        !isPlainObject(param.date_time) ||
        !isNonEmptyString(param.date_time.fallback_value)
      ) {
        return {
          ok: false,
          error: {
            code: "INVALID_TEMPLATE_PARAMETER",
            message: `${componentLabel} date_time parameter #${index + 1} requires fallback_value.`,
          },
        };
      }
      return {
        ok: true,
        data: {
          type: "date_time",
          date_time: {
            fallback_value: param.date_time.fallback_value.trim(),
          },
        },
      };
    }

    default:
      return {
        ok: false,
        error: {
          code: "INVALID_TEMPLATE_PARAMETER",
          message: `Unsupported parameter type '${String(param.type)}' in ${componentLabel}.`,
        },
      };
  }
}

function validateTemplateComponent(
  component: unknown,
  index: number
): ValidationResult<WhatsAppTemplateComponent> {
  if (!isPlainObject(component) || !isNonEmptyString(component.type)) {
    return {
      ok: false,
      error: {
        code: "INVALID_TEMPLATE_COMPONENT",
        message: `Component #${index + 1} must specify 'type' ('header', 'body', or 'button').`,
      },
    };
  }

  if (component.type === "header" || component.type === "body") {
    if (
      !Array.isArray(component.parameters) ||
      component.parameters.length === 0
    ) {
      return {
        ok: false,
        error: {
          code: "MISSING_TEMPLATE_PARAMETER",
          message: `Template ${component.type} component must contain at least one parameter.`,
        },
      };
    }

    const validatedParams: WhatsAppTemplateParameter[] = [];
    for (let i = 0; i < component.parameters.length; i += 1) {
      const paramResult = validateTemplateParameter(
        component.parameters[i],
        i,
        component.type
      );
      if (!paramResult.ok) {
        return paramResult;
      }
      validatedParams.push(paramResult.data);
    }

    return {
      ok: true,
      data: {
        type: component.type,
        parameters: validatedParams,
      },
    };
  }

  if (component.type === "button") {
    if (component.sub_type !== "url" && component.sub_type !== "quick_reply") {
      return {
        ok: false,
        error: {
          code: "INVALID_TEMPLATE_COMPONENT",
          message:
            "Button component 'sub_type' must be either 'url' or 'quick_reply'.",
        },
      };
    }

    if (
      !isNonEmptyString(component.index) ||
      !/^\d$/.test(component.index.trim())
    ) {
      return {
        ok: false,
        error: {
          code: "INVALID_TEMPLATE_COMPONENT",
          message:
            "Button component 'index' must be a single digit string ('0' - '9').",
        },
      };
    }

    if (
      !Array.isArray(component.parameters) ||
      component.parameters.length === 0
    ) {
      return {
        ok: false,
        error: {
          code: "MISSING_TEMPLATE_PARAMETER",
          message: "Button component must include at least one parameter.",
        },
      };
    }

    const buttonParams: WhatsAppTemplateButtonParameter[] = [];
    for (const rawParam of component.parameters) {
      if (!isPlainObject(rawParam)) {
        return {
          ok: false,
          error: {
            code: "INVALID_TEMPLATE_PARAMETER",
            message: "Button parameter must be an object.",
          },
        };
      }
      if (component.sub_type === "url") {
        if (rawParam.type !== "text" || !isNonEmptyString(rawParam.text)) {
          return {
            ok: false,
            error: {
              code: "MISSING_TEMPLATE_PARAMETER",
              message: "URL button parameter requires a non-empty 'text' value.",
            },
          };
        }
        buttonParams.push({ type: "text", text: rawParam.text.trim() });
      } else {
        if (
          rawParam.type !== "payload" ||
          !isNonEmptyString(rawParam.payload)
        ) {
          return {
            ok: false,
            error: {
              code: "MISSING_TEMPLATE_PARAMETER",
              message:
                "Quick reply button parameter requires a non-empty 'payload' value.",
            },
          };
        }
        buttonParams.push({ type: "payload", payload: rawParam.payload.trim() });
      }
    }

    return {
      ok: true,
      data: {
        type: "button",
        sub_type: component.sub_type,
        index: component.index.trim(),
        parameters: buttonParams,
      },
    };
  }

  return {
    ok: false,
    error: {
      code: "INVALID_TEMPLATE_COMPONENT",
      message: `Unsupported component type '${String(component.type)}'.`,
    },
  };
}

/**
 * Validates the JSON payload for sending a WhatsApp template message.
 */
export function validateSendTemplateRequest(
  payload: unknown
): ValidationResult<SendWhatsAppTemplateRequestBody> {
  if (!isPlainObject(payload)) {
    return {
      ok: false,
      error: {
        code: "INVALID_PAYLOAD",
        message: "Request body must be a JSON object.",
      },
    };
  }

  if (!isNonEmptyString(payload.to)) {
    return {
      ok: false,
      error: {
        code: "INVALID_RECIPIENT",
        message:
          "Field 'to' is required and must be a valid international phone number.",
      },
    };
  }

  const normalizedTo = normalizeRecipientPhoneNumber(payload.to);
  if (!E164_DIGITS_PATTERN.test(normalizedTo)) {
    return {
      ok: false,
      error: {
        code: "INVALID_RECIPIENT",
        message:
          "Field 'to' must be an international E.164 phone number (7 to 15 digits, optional leading '+').",
      },
    };
  }

  if (!isNonEmptyString(payload.templateName)) {
    return {
      ok: false,
      error: {
        code: "INVALID_TEMPLATE_NAME",
        message: "Field 'templateName' is required.",
      },
    };
  }

  const templateName = payload.templateName.trim();
  if (!TEMPLATE_NAME_PATTERN.test(templateName)) {
    return {
      ok: false,
      error: {
        code: "INVALID_TEMPLATE_NAME",
        message:
          "Field 'templateName' must use lowercase letters, numbers, and underscores only (e.g. 'hello_world').",
      },
    };
  }

  if (!isNonEmptyString(payload.languageCode)) {
    return {
      ok: false,
      error: {
        code: "INVALID_LANGUAGE_CODE",
        message: "Field 'languageCode' is required (e.g. 'en_US').",
      },
    };
  }

  const languageCode = payload.languageCode.trim();
  if (!LANGUAGE_CODE_PATTERN.test(languageCode)) {
    return {
      ok: false,
      error: {
        code: "INVALID_LANGUAGE_CODE",
        message:
          "Field 'languageCode' must be a valid locale code (e.g. 'en_US', 'en', 'hi_IN').",
      },
    };
  }

  let validatedComponents: WhatsAppTemplateComponent[] | undefined;
  if (payload.components !== undefined) {
    if (!Array.isArray(payload.components)) {
      return {
        ok: false,
        error: {
          code: "INVALID_TEMPLATE_COMPONENT",
          message: "Field 'components' must be an array when provided.",
        },
      };
    }

    if (payload.components.length > 0) {
      validatedComponents = [];
      for (let i = 0; i < payload.components.length; i += 1) {
        const compResult = validateTemplateComponent(payload.components[i], i);
        if (!compResult.ok) {
          return compResult;
        }
        validatedComponents.push(compResult.data);
      }
    }
  }

  return {
    ok: true,
    data: {
      to: normalizedTo,
      templateName,
      languageCode,
      ...(validatedComponents ? { components: validatedComponents } : {}),
    },
  };
}

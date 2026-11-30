# WhatsApp Cloud API Integration — Ramorra Technical Assignment

A full-stack Next.js (App Router + TypeScript + Tailwind CSS) application integrating the official **Meta WhatsApp Business Platform (Cloud API)** for outbound text messaging, template messaging, live account diagnostics, and cryptographically verified incoming webhook handling.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Features](#features)
- [Technology Stack & Open-Source Tools](#technology-stack--open-source-tools)
- [Project Architecture](#project-architecture)
- [How the Integration Works](#how-the-integration-works)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment Variables](#environment-variables)
- [Meta Developer Setup](#meta-developer-setup)
- [Running Locally](#running-locally)
- [API Endpoint Documentation](#api-endpoint-documentation)
- [Webhook Configuration & Local Tunneling](#webhook-configuration--local-tunneling)
- [Testing Instructions](#testing-instructions)
- [Security Considerations](#security-considerations)
- [Completed vs. Pending Features](#completed-vs-pending-features)

---

## Project Overview

This project implements a modular, production-oriented foundation for Meta's WhatsApp Cloud API (`https://graph.facebook.com/{version}/{phone-number-id}/messages`) using **Next.js App Router** Route Handlers and a responsive SaaS dashboard. All Meta credentials remain strictly on the server, every API input is validated before making external calls, and webhook payloads are verified using HMAC-SHA256 signatures before parsing.

---

## Features

- **Modern SaaS Dashboard** (`Overview`, `Send Message`, `Template Message`, `Message History`, `Webhooks`, `Settings`) built with Tailwind CSS v4 and reusable TypeScript React components.
- **Live Account & Connection Diagnostics**: Queries Meta Graph API server-side (`GET /api/whatsapp/status`) to display real connectivity status, verified business name, display phone number, and quality rating without exposing access tokens.
- **Text Messaging (`POST /api/whatsapp/send`)**: E.164 phone normalization/validation, character limits (`<= 4096`), duplicate-submission lock, loading indicators, and real Meta `messageId` (`wamid`) feedback.
- **Template Messaging (`POST /api/whatsapp/template`)**: Supports Meta sample template (`hello_world` · `en_US`) and custom templates with dynamic `header` (text/image/document/video), `body` (`{{1}}`, `{{2}}`, ...), and `button` (`url` / `quick_reply`) components, plus a live Meta JSON payload preview.
- **Authenticated Webhooks (`GET` & `POST /api/whatsapp/webhook`)**:
  - `GET` subscription handshake (`hub.mode`, `hub.verify_token`, `hub.challenge`) using timing-safe comparison.
  - `POST` raw-byte `X-Hub-Signature-256` HMAC-SHA256 verification using `META_APP_SECRET`.
  - Extracts incoming message metadata (`from`, `messageId`, `type`, `text`, `timestamp`), handles unsupported types gracefully, records delivery status updates (`sent`, `delivered`, `read`, `failed`), and suppresses duplicate deliveries in-memory.
- **Automated Tests & Postman Collection**: Vitest test suite (`__tests__/`) and importable Postman collection (`postman/`).

---

## Technology Stack & Open-Source Tools

| Layer | Technology / Tool |
| --- | --- |
| Framework | Next.js `16.4.6` (App Router, Turbopack, Cache Components) |
| Language | TypeScript `^5` (`strict: true`) |
| UI & Styling | React `19.3.0`, Tailwind CSS `v4` |
| Linting | ESLint `^9`, `eslint-config-next` |
| Unit / Integration Testing | Vitest `^3.2.7`, `@vitejs/plugin-react`, `vite-tsconfig-paths` |
| API Testing | Postman Collection v2.1 (`postman/whatsapp-cloud-api.postman_collection.json`) |
| Local HTTPS Tunnel (Docs) | `ngrok` (for testing Meta webhooks locally) |

---

## Project Architecture

```text
whatsapp-api/
├── __tests__/
│   ├── security-hygiene.test.ts      # Secret redaction, client-bundle isolation, .gitignore checks
│   ├── send-api.test.ts              # Text & template route validation, auth, and error handling tests
│   └── webhook-api.test.ts           # Webhook verification, HMAC signatures, dedup, and status tests
├── app/
│   ├── api/
│   │   ├── health/route.ts           # GET /api/health — non-secret env readiness check
│   │   └── whatsapp/
│   │       ├── _route-error.ts       # Shared error mapper & secret scrubber
│   │       ├── send/route.ts         # POST /api/whatsapp/send — outbound text messages
│   │       ├── status/route.ts       # GET /api/whatsapp/status — live Meta account diagnostics
│   │       ├── template/route.ts     # POST /api/whatsapp/template — outbound template messages
│   │       └── webhook/route.ts      # GET/POST /api/whatsapp/webhook — Meta webhook endpoints
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                      # Server-loaded dashboard entry point
├── components/
│   ├── dashboard/                    # Sidebar, Overview, Composers, History, Webhooks, Settings
│   ├── layout/PageShell.tsx
│   ├── ui/                           # Card, StatusBadge
│   └── index.ts
├── postman/
│   └── whatsapp-cloud-api.postman_collection.json
├── services/
│   └── whatsapp/
│       ├── client.ts                 # Meta Cloud API client (text, template, account status)
│       └── index.ts
├── types/
│   ├── api.ts                        # Standard API response envelopes
│   ├── whatsapp.ts                   # Official Meta Cloud API & webhook TypeScript interfaces
│   └── index.ts
├── utils/
│   ├── api-response.ts               # JSON response helpers
│   ├── env.ts                        # Server-only environment config & browser guard
│   ├── logger.ts                     # Structured logger with key & secret-value redaction
│   ├── validation.ts                 # Shared E.164, text, and template payload validation
│   └── index.ts
├── webhooks/
│   └── whatsapp/
│       ├── deduplication.ts          # Bounded TTL in-memory idempotency store
│       ├── handler.ts                # Incoming message & status processor
│       ├── signature.ts              # Timing-safe X-Hub-Signature-256 verifier
│       ├── verify.ts                 # Timing-safe hub.verify_token challenge verifier
│       └── index.ts
├── .env.example                      # Safe placeholder environment template
├── .gitignore                        # Ignores .env* while allowing !.env.example
├── vitest.config.mts
└── package.json
```

---

## How the Integration Works

1. **Outbound Messaging (`Send Message` / `Template Message`)**:
   - The browser submits validated JSON to `/api/whatsapp/send` or `/api/whatsapp/template`.
   - Next.js Route Handlers validate the request body with `utils/validation.ts`, load server-only credentials via `utils/env.ts`, and invoke `services/whatsapp/client.ts`.
   - The service dispatches an HTTPS `POST` request to `https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages` with an `Authorization: Bearer <WHATSAPP_TOKEN>` header.
   - Meta's response (`messageId` / `messageStatus`, or Graph API error `code`, `details`, `fbtrace_id`) is mapped into a clean JSON envelope and returned to the UI.
2. **Account Status Diagnostics (`Overview` / `Settings`)**:
   - Server rendering and `GET /api/whatsapp/status` call `GET https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}?fields=id,display_phone_number,verified_name,quality_rating` on the server and return only non-secret account metadata and boolean env flags.
3. **Inbound Webhooks (`GET` & `POST /api/whatsapp/webhook`)**:
   - `GET` validates `hub.mode === "subscribe"` and compares `hub.verify_token` against `WEBHOOK_VERIFY_TOKEN` using `crypto.timingSafeEqual`, returning the raw `hub.challenge` string on success.
   - `POST` reads the unparsed raw request bytes via `request.arrayBuffer()`, verifies `X-Hub-Signature-256` against `META_APP_SECRET` using `crypto.timingSafeEqual`, parses the Meta webhook envelope, deduplicates by `wamid` / status key, and processes text messages, unsupported message types, and status callbacks (`sent`, `delivered`, `read`, `failed`).

---

## Prerequisites

- **Node.js** `20+` (verified on `v22.14.0`)
- **npm** `10+`
- A **Meta Developer Account** with a Meta App and **WhatsApp** product enabled (test WABA + test phone number)
- Optional for live webhook testing: **ngrok** (or another HTTPS tunnel) and **Postman**

---

## Installation

```bash
git clone <your-repository-url>
cd whatsapp-api
npm install
```

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

| Variable | Required For | Description |
| --- | --- | --- |
| `WHATSAPP_TOKEN` | Outbound messaging & status | Meta temporary or System User Cloud API access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Outbound messaging & status | Numeric Phone Number ID from **WhatsApp > API Setup** |
| `WHATSAPP_API_VERSION` | Outbound messaging & status | Meta Graph API version (e.g., `v21.0` or `v26.0`) |
| `WEBHOOK_VERIFY_TOKEN` | `GET /api/whatsapp/webhook` | Custom secret string entered in Meta Webhook settings |
| `META_APP_SECRET` | `POST /api/whatsapp/webhook` | App Secret from **App Settings > Basic** for HMAC-SHA256 verification |

> `.env.local` is ignored by Git (`.gitignore` rule `.env*` with `!.env.example`). Never prefix any credential with `NEXT_PUBLIC_`.

---

## Meta Developer Setup

1. Create an app at [developers.facebook.com](https://developers.facebook.com/) (Business type) and add the **WhatsApp** product.
2. Open **WhatsApp > API Setup** to locate your **Temporary access token** (or generate a permanent System User token in Business Settings) and your **Phone Number ID**.
3. Under **To** (recipient phone number list), add and verify your test recipient mobile numbers (for example `+91XXXXXXXXXX`) so Meta's test number is permitted to message them.
4. Open **App Settings > Basic** to copy your **App Secret** into `META_APP_SECRET`.
5. Configure **WhatsApp > Configuration > Webhook** after starting your local tunnel (see [Webhook Configuration & Local Tunneling](#webhook-configuration--local-tunneling)).

---

## Running Locally

Start the development server:

```bash
npm run dev
```

Or build and run the production server:

```bash
npm run build
npm run start
```

Open [http://localhost:3000](http://localhost:3000) to use the dashboard.

---

## API Endpoint Documentation

### `GET /api/health`

Returns application health and non-sensitive boolean environment readiness flags.

**Response (`200 OK`)**:

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "ramorra-whatsapp-api",
    "environment": {
      "whatsappToken": true,
      "phoneNumberId": true,
      "apiVersion": true,
      "webhookVerifyToken": true,
      "metaAppSecret": true,
      "allConfigured": true
    }
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

---

### `GET /api/whatsapp/status`

Checks live connectivity against Meta's Graph API phone number endpoint and returns non-secret metadata.

**Response (`200 OK`)**:

```json
{
  "success": true,
  "data": {
    "account": {
      "connectionState": "connected",
      "apiVersion": "v21.0",
      "phoneNumberId": "123456789012345",
      "displayPhoneNumber": "+1 555-010-0000",
      "verifiedName": "Test Number",
      "qualityRating": "GREEN"
    },
    "environment": {
      "whatsappToken": true,
      "phoneNumberId": true,
      "apiVersion": true,
      "webhookVerifyToken": true,
      "metaAppSecret": true,
      "allConfigured": true
    }
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

---

### `POST /api/whatsapp/send`

Sends a text message via Meta WhatsApp Cloud API.

**Request**:

```bash
curl -X POST http://localhost:3000/api/whatsapp/send \
  -H "Content-Type: application/json" \
  -d '{
    "to": "+15551234567",
    "message": "Hello from Next.js WhatsApp Cloud API!"
  }'
```

**Success Response (`200 OK`)**:

```json
{
  "success": true,
  "data": {
    "messagingProduct": "whatsapp",
    "recipientWaId": "15551234567",
    "messageId": "wamid.HBgLMT..."
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

**Validation Error (`400 Bad Request`)**:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_RECIPIENT",
    "message": "Field 'to' must be an international E.164 phone number (7 to 15 digits, optional leading '+')."
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

---

### `POST /api/whatsapp/template`

Sends an approved Meta WhatsApp template message (with optional `components` for `header`, `body`, and `button` parameters).

**Request**:

```bash
curl -X POST http://localhost:3000/api/whatsapp/template \
  -H "Content-Type: application/json" \
  -d '{
    "to": "+15551234567",
    "templateName": "hello_world",
    "languageCode": "en_US"
  }'
```

**Success Response (`200 OK`)**:

```json
{
  "success": true,
  "data": {
    "messagingProduct": "whatsapp",
    "recipientWaId": "15551234567",
    "messageId": "wamid.HBgLMT...",
    "messageStatus": "accepted"
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

**Template Not Found (`404 Not Found`)**:

```json
{
  "success": false,
  "error": {
    "code": "WHATSAPP_API_ERROR",
    "message": "(#132001) Template name does not exist in the translation",
    "details": {
      "metaCode": 132001,
      "metaType": "OAuthException",
      "details": "template name (example_missing) does not exist in en_US",
      "fbtraceId": "A8dnFrO..."
    }
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

---

### `GET /api/whatsapp/webhook`

Handles Meta's webhook ownership verification challenge.

**Request**:

```bash
curl "http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=your_webhook_verify_token_here&hub.challenge=123456"
```

- **Valid (`200 OK`)**: Plain text body `123456`
- **Invalid token or mode (`403 Forbidden`)**: JSON error `{ "success": false, "error": { "code": "WEBHOOK_VERIFICATION_FAILED", ... } }`

---

### `POST /api/whatsapp/webhook`

Receives incoming messages and delivery status updates signed with `X-Hub-Signature-256`.

- **Invalid/missing signature (`401 Unauthorized`)**: JSON error `INVALID_WEBHOOK_SIGNATURE`
- **Valid signed payload (`200 OK`)**:

```json
{
  "success": true,
  "data": {
    "received": true,
    "object": "whatsapp_business_account",
    "processedMessages": [
      {
        "messageId": "wamid.in.example",
        "from": "15551234567",
        "senderName": "Jane Doe",
        "type": "text",
        "text": "Hello",
        "timestamp": "1710000000",
        "timestampIso": "2024-03-09T16:00:00.000Z",
        "supported": true
      }
    ],
    "duplicateMessageIds": [],
    "unsupportedMessageCount": 0,
    "statusUpdatesCount": 0
  },
  "timestamp": "2026-11-30T15:30:00.000Z"
}
```

---

## Webhook Configuration & Local Tunneling

1. Start the app locally (`npm run dev`).
2. Expose port `3000` over HTTPS using `ngrok`:
   ```bash
   ngrok http 3000
   ```
3. In the Meta App Dashboard, navigate to **WhatsApp > Configuration > Webhook > Edit**:
   - **Callback URL**: `https://<your-ngrok-domain>/api/whatsapp/webhook`
   - **Verify token**: Exact value of `WEBHOOK_VERIFY_TOKEN` in `.env.local`
4. Click **Verify and save**, then click **Manage** on **Webhook fields** and subscribe to **`messages`**.

---

## Testing Instructions

### Automated Tests (Vitest)

```bash
npm test
```

Runs `__tests__/send-api.test.ts`, `__tests__/webhook-api.test.ts`, and `__tests__/security-hygiene.test.ts` covering validation, mocked Meta responses/errors, webhook token & HMAC signature checks, duplicate suppression, and credential hygiene.

### Typecheck, Lint, and Production Build

```bash
npm run lint
npx tsc --noEmit
npm run build
```

### Postman Collection

Import `postman/whatsapp-cloud-api.postman_collection.json` into Postman, update `recipientPhone` and `webhookVerifyToken` collection variables, and execute requests against `http://localhost:3000`.

---

## Security Considerations

- **Server-only credentials**: Environment variables are read exclusively on the server via `utils/env.ts` guarded by `assertServerContext()`. No `NEXT_PUBLIC_` variables are used for secrets.
- **No leaked tokens in logs or responses**: `utils/logger.ts` redacts sensitive keys (`token`, `secret`, `authorization`, `password`, `apiKey`, `signature`) as well as `Bearer ...` strings and configured secret values.
- **Timing-safe webhook security**: Both `hub.verify_token` comparison and `X-Hub-Signature-256` HMAC-SHA256 verification against raw request bytes use `crypto.timingSafeEqual`.
- **Git hygiene**: `.gitignore` ignores `.env*` (including `.env.local`) while keeping `.env.example` tracked with placeholder values only.

---

## Completed vs. Pending Features

### Completed
- Project architecture (`app/api/`, `components/`, `services/`, `webhooks/`, `types/`, `utils/`)
- Outbound text messaging (`POST /api/whatsapp/send`) and template messaging (`POST /api/whatsapp/template`) using official Meta Graph API formats
- Live non-secret Meta account diagnostics (`GET /api/whatsapp/status`) and health check (`GET /api/health`)
- Webhook verification (`GET /api/whatsapp/webhook`) and signed event/status ingestion (`POST /api/whatsapp/webhook`) with in-memory TTL deduplication
- Modern responsive SaaS dashboard with Overview, Send Message, Template Message, Message History (session), Webhooks, and Settings
- Automated Vitest test suite, Postman collection, ESLint, TypeScript checks, and production build verification

### Pending / Future Enhancements
- Persistent database storage (e.g., SQLite + Prisma or PostgreSQL) for message history and webhook delivery status tracking across server restarts
- Multi-instance distributed webhook deduplication (e.g., Redis) instead of single-process in-memory TTL store
- Media upload/download endpoints and interactive message builders (buttons/lists)
- Frontend React Testing Library / Playwright end-to-end UI test suite
#   r a m o r r a . i o  
 
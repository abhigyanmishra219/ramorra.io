#  WhatsApp Cloud API Integration

A full-stack WhatsApp messaging application built using **Next.js, TypeScript, MongoDB Atlas and Meta's official WhatsApp Business Platform (Cloud API)**.

This project demonstrates WABA configuration, outbound WhatsApp messaging, incoming message processing, secure webhook verification, persistent message storage and a real-time messaging dashboard.

Developed as part of the WhatsApp API Developer technical assignment for Ramorra.

---

## 1. Project Overview

Ramorra integrates Meta's official WhatsApp Cloud API into a Next.js application.

The application allows users to:

- Send WhatsApp text messages.
- Send approved WhatsApp template messages.
- Receive incoming WhatsApp messages through Meta webhooks.
- Verify webhook requests using HMAC-SHA256.
- Store incoming and outgoing messages in MongoDB Atlas.
- Maintain persistent message history.
- Track message delivery and read statuses.
- View messaging activity through a responsive dashboard.

Only Meta's official WhatsApp Business Platform API is used. No unofficial WhatsApp automation or reverse-engineered solutions are involved.

## 2. Features

### WhatsApp Cloud API Integration
- Official Meta Graph API integration.
- Meta Developer application and WABA configuration.
- Test phone number configuration.
- Secure server-side API credentials.
- Outbound text messaging.
- Approved WhatsApp template messaging.
- API response and message ID handling.

### Incoming Webhook Integration
- Meta webhook subscription verification.
- GET webhook challenge verification.
- POST webhook event processing.
- HMAC-SHA256 signature validation.
- Incoming text message extraction.
- Message type and sender identification.
- Delivery, read and failure status processing.
- Duplicate webhook event handling.

### MongoDB Message Persistence
- MongoDB Atlas integration.
- Persistent incoming and outgoing message history.
- Unique WhatsApp message ID (`wamid`) handling.
- Duplicate message prevention.
- Message direction tracking.
- Message timestamps and delivery status.
- Persistent history across page refreshes and serverless invocations.

### Dashboard
- Overview dashboard.
- Send Message interface.
- Template Message interface.
- Message History.
- Webhook activity.
- WhatsApp account settings.
- Incoming and outgoing message identification.
- Loading, empty and error states.

## 3. Technology Stack and Open-Source Tools

| Category | Technology |
|---|---|
| Frontend | React 19 |
| Framework | Next.js 16 App Router |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Backend | Next.js Route Handlers |
| Database | MongoDB Atlas |
| API | Meta WhatsApp Cloud API |
| HTTP | Fetch API |
| Testing | Vitest |
| Code Quality | ESLint |
| API Testing | Postman |
| Deployment | Vercel |
| Local Webhook Testing | ngrok |

### Open-source tools used

- **Next.js:** Full-stack application framework.
- **TypeScript:** Type-safe application development.
- **MongoDB Node.js Driver / Mongoose:** Database connectivity and message persistence, depending on the implementation used.
- **Vitest:** Automated testing.
- **ESLint:** Code quality and linting.
- **Postman:** API request testing.
- **ngrok:** HTTPS tunnelling for local webhook testing.

## 4. System Architecture

The application uses the following architecture:

```text
                 PERSONAL WHATSAPP
                         |
                         |
                  META CLOUD API
                         |
             +-----------+-----------+
             |                       |
             v                       v
       OUTGOING API             INCOMING WEBHOOK
             |                       |
             v                       v
       NEXT.JS BACKEND          SIGNATURE VALIDATION
             |                       |
             v                       v
       META API REQUEST          MESSAGE PROCESSING
             |                       |
             v                       v
       MESSAGE RESPONSE         MONGODB ATLAS
             |                       |
             v                       v
       MESSAGE STATUS           HISTORY API
             |                       |
             +-----------+-----------+
                         |
                         v
                 RAMORRA DASHBOARD
                         |
                         v
                  MESSAGE HISTORY
```

## 5. How the Integration Works

### 5.1 Outgoing Messages

1. The user enters a recipient phone number and message.
2. The frontend sends a request to the Next.js backend.
3. The backend validates the recipient and message.
4. The WhatsApp service sends an authenticated HTTPS request to Meta Graph API.
5. Meta returns a WhatsApp message ID (`wamid`).
6. The application records the outgoing message in MongoDB.
7. Subsequent webhook status events update the corresponding message record.

### 5.2 Incoming Messages

1. A user sends a WhatsApp message to the configured Meta test number.
2. Meta sends an event to the configured webhook URL.
3. The backend verifies the `X-Hub-Signature-256` header.
4. The webhook handler extracts the message ID, sender, message type, text and timestamp.
5. The message is stored in MongoDB Atlas.
6. Duplicate webhook deliveries are handled using the unique WhatsApp message ID.
7. The dashboard retrieves the stored message through the history API.
8. The incoming message appears in Message History.

### 5.3 Delivery Status Updates

Meta can send webhook status events such as:

- Sent
- Delivered
- Read
- Failed

The application processes these events separately and updates the corresponding message record using its WhatsApp message ID.

## 6. Prerequisites

Before running the project, install:

- Node.js 20 or later.
- npm 10 or later.
- Git.
- MongoDB Atlas account.
- Meta Developer account.
- Meta application with WhatsApp product enabled.
- Meta WhatsApp test number.
- Postman (optional).
- ngrok (optional for local webhook testing).

## 7. Installation

Clone the repository:

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
```

Navigate into the project:

```bash
cd whatsapp-api
```

Install dependencies:

```bash
npm install
```

Create the environment file:

```bash
cp .env.example .env.local
```

Configure the required environment variables.

## 8. Environment Variables

Create a `.env.local` file in the project root.

```env
# WhatsApp Cloud API
WHATSAPP_TOKEN=your_meta_access_token
WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
WHATSAPP_API_VERSION=v26.0

# Webhook Configuration
WEBHOOK_VERIFY_TOKEN=your_custom_verify_token
META_APP_SECRET=your_meta_app_secret

# MongoDB Atlas
MONGODB_URI=your_mongodb_connection_string
```

### Environment Variable Description

| Variable | Purpose |
|---|---|
| `WHATSAPP_TOKEN` | Meta WhatsApp Cloud API access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Configured WhatsApp phone number ID |
| `WHATSAPP_API_VERSION` | Meta Graph API version |
| `WEBHOOK_VERIFY_TOKEN` | Custom webhook verification token |
| `META_APP_SECRET` | Used for webhook HMAC signature validation |
| `MONGODB_URI` | MongoDB Atlas connection string |

**Security:** Never commit `.env.local` or expose credentials in frontend code, screenshots, logs or public repositories.

## 9. MongoDB Atlas Configuration

1. Create or select a MongoDB Atlas cluster.
2. Create a database user.
3. Configure secure network access for your application.
4. Copy the MongoDB connection string.
5. Add the connection string to `MONGODB_URI`.
6. Configure the same environment variable in Vercel.

### Message Collection

The application uses a WhatsApp message collection to retain message history.

| Field | Description |
|---|---|
| `messageId` | Unique WhatsApp message ID (`wamid`) |
| `from` | Sender phone number |
| `to` | Recipient/business phone number |
| `direction` | Incoming or outgoing |
| `type` | Message type |
| `text` | Message text, when applicable |
| `timestamp` | WhatsApp message timestamp |
| `status` | Message delivery status |
| `createdAt` | Database creation timestamp |
| `updatedAt` | Last update timestamp |

A unique index on `messageId` prevents duplicate message records.

## 10. Meta Developer Setup

1. Visit https://developers.facebook.com/.
2. Create a Meta Developer application.
3. Add the WhatsApp product.
4. Configure the WhatsApp Business Account.
5. Obtain the Phone Number ID and access token.
6. Add and verify the recipient number for test messaging.
7. Configure the webhook callback URL.
8. Subscribe to the `messages` webhook field.
9. Subscribe the application to the relevant WhatsApp Business Account.
10. Verify the webhook configuration.

### Webhook Callback URL

For local testing:

```text
https://YOUR_NGROK_DOMAIN/api/whatsapp/webhook
```

For production:

```text
https://YOUR_VERCEL_DOMAIN/api/whatsapp/webhook
```

The configured webhook verification token must match `WEBHOOK_VERIFY_TOKEN`.

## 11. Running the Application

Start the development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

For production testing:

```bash
npm run build
npm run start
```

## 12. API Endpoint Documentation

### Health Check

`GET /api/health`

Checks application health and non-sensitive environment configuration status.

### WhatsApp Account Status

`GET /api/whatsapp/status`

Checks Meta Graph API connectivity and retrieves non-secret phone number information.

### Send Text Message

`POST /api/whatsapp/send`

Example request:

```json
{
  "to": "+919XXXXXXXXX",
  "message": "Hello from Ramorra WhatsApp Integration!"
}
```

The endpoint validates the input and sends a text message through Meta Cloud API.

### Send Template Message

`POST /api/whatsapp/template`

Example request:

```json
{
  "to": "+919XXXXXXXXX",
  "templateName": "hello_world",
  "languageCode": "en_US"
}
```

### Retrieve Message History

`GET /api/whatsapp/history`

Retrieves persisted WhatsApp message history from MongoDB.

Supports pagination and newest-first ordering.

Example:

```text
/api/whatsapp/history?page=1&limit=20
```

The response contains the stored message records and pagination information.

### Webhook Verification

`GET /api/whatsapp/webhook`

Handles Meta's webhook subscription verification challenge.

A valid verification request returns the supplied challenge as plain text.

### Incoming Webhook Events

`POST /api/whatsapp/webhook`

Receives and processes incoming WhatsApp messages and message status updates.

The request signature is validated before the payload is processed.

## 13. Testing Instructions

### Automated Testing

Run:

```bash
npm test
```

### Linting

```bash
npm run lint
```

### TypeScript Validation

```bash
npx tsc --noEmit
```

### Production Build

```bash
npm run build
```

### Manual API Testing

Use Postman to test:

1. WhatsApp account status.
2. Outgoing text messages.
3. Template messages.
4. Webhook verification.
5. Incoming webhook events.
6. Message history retrieval.

### End-to-End Messaging Verification

The complete integration can be verified through this process:

1. Send a WhatsApp message from the application to a test recipient.
2. Confirm that the recipient receives the message.
3. Send a reply from the personal WhatsApp number to the Meta test number.
4. Verify that Meta delivers the webhook event.
5. Confirm that the incoming message is saved in MongoDB.
6. Open the Ramorra dashboard and check Message History.
7. Refresh the page and confirm the message remains available.
8. Verify the message ID and status update handling.

## 14. Security Considerations

- All Meta credentials are stored in server-side environment variables.
- No access tokens are exposed to the frontend.
- Webhook verification uses a dedicated verification token.
- Incoming webhook signatures are validated using HMAC-SHA256.
- Timing-safe comparison is used for security-sensitive token checks.
- MongoDB connection credentials are kept server-side.
- Duplicate message events are handled using unique WhatsApp message IDs.
- Sensitive credentials are excluded from Git commits.
- Structured logs avoid exposing access tokens, App Secrets and message contents.

## 15. Deployment

The application is deployed using Vercel.

Deployment steps:

1. Push the source code to GitHub.
2. Import the repository into Vercel.
3. Configure all required Production environment variables.
4. Deploy the application.
5. Configure the production webhook callback URL in Meta Developer Dashboard.
6. Verify the webhook subscription.
7. Test outgoing and incoming WhatsApp messages.
8. Confirm MongoDB persistence and dashboard message history.

## 16. Project Deliverables

The project submission includes:

- Next.js source code.
- Meta WhatsApp Cloud API integration.
- MongoDB Atlas message persistence.
- Webhook verification and message processing.
- Message history dashboard.
- README setup and configuration guide.
- Automated tests.
- Postman API collection.
- Screenshots or demonstration video of successful messaging.

## 17. Conclusion

This project demonstrates practical integration of Meta's official WhatsApp Business Platform using a full-stack TypeScript application.

It covers WABA configuration, secure API communication, outgoing messaging, incoming webhook processing, signature validation, MongoDB persistence and dashboard-based message history.

The implementation demonstrates the complete messaging workflow between WhatsApp users, Meta Cloud API, a Next.js backend and a persistent database.

---

**Project:** Ramorra WhatsApp API Integration  
**Framework:** Next.js + TypeScript  
**Messaging Platform:** Meta WhatsApp Business Platform (Cloud API)  
**Database:** MongoDB Atlas  
**Deployment:** Vercel



  ## 3. Open-Source Tools and Technologies

The project uses the following open-source tools, libraries, and official APIs:

| Tool / Technology | Purpose |
|---|---|
| Next.js | Framework used to build the application and backend API routes. |
| React | Used to build the dashboard user interface. |
| TypeScript | Provides type safety and better code maintainability. |
| Node.js | JavaScript runtime for backend operations. |
| MongoDB | Stores WhatsApp messages and related conversation data. |
| MongoDB Node.js Driver / Mongoose | Used to connect the application to MongoDB and perform database operations. Include the one actually used in the project. |
| Meta WhatsApp Cloud API | Official API used to send and receive WhatsApp messages. |
| Vitest | Used for automated testing of API routes and application logic. |
| ESLint | Used for code quality checks and identifying potential issues. |
| Vercel | Used to deploy and host the application and webhook endpoints. |
| Postman | Used to test API endpoints and verify request/response behaviour. |

### Meta Developer Platform

Meta Developer Dashboard and WhatsApp Manager were used to configure the application, test phone number, WhatsApp Business Account, access token, webhook callback URL, and message subscriptions.

All WhatsApp messaging operations use Meta's official WhatsApp Cloud API. No unofficial WhatsApp automation libraries or third-party WhatsApp web clients are used.
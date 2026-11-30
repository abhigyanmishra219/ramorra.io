import { connection } from "next/server";
import { createWhatsAppService } from "@/services/whatsapp";
import type { EnvReadinessStatus, WhatsAppAccountStatus } from "@/types";
import { createSuccessResponse, getEnvReadiness } from "@/utils";

export interface WhatsAppStatusResponseData {
  account: WhatsAppAccountStatus;
  environment: EnvReadinessStatus;
}

export async function GET() {
  await connection();

  const service = createWhatsAppService();
  const [account, environment] = await Promise.all([
    service.getAccountStatus(),
    Promise.resolve(getEnvReadiness()),
  ]);

  return createSuccessResponse<WhatsAppStatusResponseData>({
    account,
    environment,
  });
}

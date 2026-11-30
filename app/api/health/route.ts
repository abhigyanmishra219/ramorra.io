import { connection } from "next/server";
import type { HealthCheckData } from "@/types";
import { createSuccessResponse, getEnvReadiness } from "@/utils";

export async function GET() {
  await connection();

  const environment = getEnvReadiness();

  return createSuccessResponse<HealthCheckData>({
    status: "ok",
    service: "ramorra-whatsapp-api",
    environment,
  });
}

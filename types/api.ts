export interface EnvReadinessStatus {
  whatsappToken: boolean;
  phoneNumberId: boolean;
  apiVersion: boolean;
  webhookVerifyToken: boolean;
  metaAppSecret: boolean;
  mongodbUri: boolean;
  allConfigured: boolean;
}

export interface HealthCheckData {
  status: "ok";
  service: string;
  environment: EnvReadinessStatus;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
  timestamp: string;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface DashboardMqttResult {
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string };
}

export interface IDashboardRequestHandler {
  execute(action: unknown, payload: unknown): Promise<DashboardMqttResult>;
}

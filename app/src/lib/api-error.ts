/** Error thrown by lib/api-client.ts (and the mock) — carries the ApiError code + an actionable fix for the UI. */
export class ApiCallError extends Error {
  constructor(public code: string, message: string, public fix?: string, public status?: number) {
    super(message);
  }
}

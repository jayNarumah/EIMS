export const API_BASE =
  (globalThis as { PW_API_BASE?: string }).PW_API_BASE ?? 'http://localhost:3100/api/v1';

import type { Analysis, AnalyzeRequest, Health, Place } from '../types';

const BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields?: Record<string, string[]>,
    readonly service?: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the routing server. Is the backend running?', 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const fields = body?.fields as Record<string, string[]> | undefined;
    const fieldMsg = fields ? Object.entries(fields).map(([k, v]) => `${k}: ${[v].flat().join(' ')}`).join(' · ') : '';
    throw new ApiError(fieldMsg || body?.detail || `Request failed (${res.status})`, res.status, fields, body?.service);
  }
  return body as T;
}

export const api = {
  // /api/health/ answers 503 *with* a full body when every upstream is down, so read it either way.
  health: async (): Promise<Health> => {
    const res = await fetch(`${BASE}/api/health/`);
    if (res.status !== 200 && res.status !== 503) throw new ApiError(`Health check failed (${res.status})`, res.status);
    return res.json();
  },
  geocode: (q: string, signal?: AbortSignal) =>
    request<{ results: Place[] }>(`/api/geocode/?q=${encodeURIComponent(q)}`, { signal }).then((r) => r.results),
  analyze: (body: AnalyzeRequest, signal?: AbortSignal) =>
    request<Analysis>('/api/routes/analyze/', { method: 'POST', body: JSON.stringify(body), signal }),
};

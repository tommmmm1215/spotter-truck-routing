import type { Analysis, AnalyzeRequest, ForecastRequest, Health, Place, RelayedForecasts } from '../types';

const BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields?: Record<string, string[]>,
    readonly service?: string,
    readonly body?: { error?: string; forecast_request?: ForecastRequest },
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
    throw new ApiError(fieldMsg || body?.detail || `Request failed (${res.status})`, res.status, fields, body?.service, body ?? undefined);
  }
  return body as T;
}

interface OpenMeteoLocation {
  hourly?: { time?: string[] };
  reason?: string;
}

/**
 * Some hosts' shared IPs are refused by Open-Meteo. The server then lists the exact requests
 * it needs; the browser makes them (Open-Meteo allows CORS) and the raw answers go back to
 * the server, which parses and scores them as usual. Only the first timestamp is kept, since
 * the series are hourly from it, which keeps the upload small.
 */
async function relayForecasts(req: ForecastRequest, signal?: AbortSignal): Promise<RelayedForecasts> {
  const answers = await Promise.all(
    req.chunks.map(async (chunk) => {
      let res: Response;
      try {
        res = await fetch(`${req.url}?${new URLSearchParams(chunk.params)}`, { signal });
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        throw new ApiError('Open-Meteo is unreachable from the server and from this browser.', 0, undefined, 'open_meteo');
      }
      const data = (await res.json().catch(() => null)) as OpenMeteoLocation | OpenMeteoLocation[] | null;
      if (!res.ok || !data) {
        const reason = data && !Array.isArray(data) ? data.reason : null;
        throw new ApiError(`Open-Meteo: ${reason ?? `request failed (${res.status})`}`, res.status, undefined, 'open_meteo');
      }
      return (Array.isArray(data) ? data : [data]).map((loc) => ({ ...loc, hourly: { ...loc.hourly, time: loc.hourly?.time?.slice(0, 1) } }));
    }),
  );
  return { cells: req.chunks.flatMap((c) => c.cells), locations: answers.flat() };
}

async function analyze(body: AnalyzeRequest, signal?: AbortSignal): Promise<Analysis> {
  const post = (payload: AnalyzeRequest) =>
    request<Analysis>('/api/routes/analyze/', { method: 'POST', body: JSON.stringify(payload), signal });
  try {
    return await post(body);
  } catch (err) {
    const ask = err instanceof ApiError && err.body?.error === 'forecasts_required' ? err.body.forecast_request : undefined;
    if (!ask) throw err;
    return post({ ...body, forecasts: await relayForecasts(ask, signal) });
  }
}

/**
 * When Open-Meteo refuses the server, forecasts still arrive through `relayForecasts`. Test that
 * path with a real request so the status reflects what the user will get.
 */
async function withBrowserRelay(health: Health): Promise<Health> {
  if (health.services.open_meteo.status !== 'down') return health;
  const started = performance.now();
  const ok = await fetch('https://api.open-meteo.com/v1/forecast?latitude=39.74&longitude=-104.99&current=temperature_2m')
    .then((r) => r.ok)
    .catch(() => false);
  if (!ok) return health;
  const services: Health['services'] = {
    ...health.services,
    open_meteo: {
      status: 'ok',
      latency_ms: Math.round(performance.now() - started),
      detail: `Fetched by this browser; the server was refused (${health.services.open_meteo.detail})`,
      via_browser: true,
    },
  };
  const allOk = Object.values(services).every((s) => s.status === 'ok');
  return { ...health, services, status: allOk ? 'ok' : 'degraded' };
}

export const api = {
  // /api/health/ answers 503 *with* a full body when every upstream is down, so read it either way.
  health: async (): Promise<Health> => {
    const res = await fetch(`${BASE}/api/health/`);
    if (res.status !== 200 && res.status !== 503) throw new ApiError(`Health check failed (${res.status})`, res.status);
    return withBrowserRelay(await res.json());
  },
  geocode: (q: string, signal?: AbortSignal) =>
    request<{ results: Place[] }>(`/api/geocode/?q=${encodeURIComponent(q)}`, { signal }).then((r) => r.results),
  analyze,
};

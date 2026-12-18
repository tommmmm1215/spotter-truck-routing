const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export const fmtMiles = (mi: number) => `${mi > 0 && mi < 10 ? nf1.format(mi) : nf0.format(mi)} mi`;

export function fmtDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export const fmtOffset = (hours: number) => `+${hours % 1 === 0 ? hours.toFixed(0) : hours.toFixed(1)}h`;

const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const localFmt = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const utcFmt = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});
const tzNameFmt = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' });

export const fmtLocal = (d: Date | string) => localFmt.format(new Date(d));
export const fmtUtc = (d: Date | string) => `${utcFmt.format(new Date(d))} UTC`;

/** Short zone name at a given instant, e.g. "GMT-3" or "CST". */
export const tzShort = (at: Date = new Date()) => tzNameFmt.formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? '';

export function localTzLabel(at: Date = new Date()): string {
  return `${LOCAL_TZ.replace(/_/g, ' ')} (${tzShort(at)})`;
}

export const fmtNum = (v: number | null | undefined, digits = 0, unit = '') =>
  v == null ? '—' : `${v.toFixed(digits)}${unit ? ` ${unit}` : ''}`;

export const fmtCoord = (lat: number, lon: number) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

/** `datetime-local` value (local wall time) for a Date. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO 8601 with the browser's UTC offset, e.g. 2026-12-18T14:00:00-06:00. */
export function localInputToIso(value: string): string {
  const d = new Date(value);
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${value.length === 16 ? `${value}:00` : value}${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

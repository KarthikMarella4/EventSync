/**
 * Local-time date helpers.
 *
 * The app stores `events.date` as a `YYYY-MM-DD` *text* column, which means it
 * is a wall-clock date with no timezone. Mixing `toISOString().split('T')[0]`
 * (which is UTC) with locally-built strings made "today" disagree between the
 * calendar grid and the stats counters for anyone east of UTC before 05:30 or
 * west of UTC after ~19:00. Everything date-shaped goes through here instead.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` for a Date, in the user's own timezone. */
export const toLocalDateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** `YYYY-MM-DD` for today, in the user's own timezone. */
export const todayKey = (): string => toLocalDateKey(new Date());

/**
 * Parses a `YYYY-MM-DD` key as local midnight.
 * `new Date('2026-09-05')` parses as *UTC* midnight, which is the previous day
 * in the Americas; this avoids that.
 */
export const fromLocalDateKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

/** Accepts a date key or a full ISO timestamp and returns the local date key. */
export const anyToDateKey = (value: string | null | undefined): string | null => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : toLocalDateKey(parsed);
};

export const isSameDay = (a: Date, b: Date): boolean =>
  toLocalDateKey(a) === toLocalDateKey(b);

export const addDays = (d: Date, days: number): Date => {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
};

export const startOfMonth = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), 1);

export const endOfMonth = (d: Date): Date =>
  new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);

/** e.g. "Fri, 5 Sep" */
export const formatDayMonth = (value: string | Date): string => {
  const d = typeof value === 'string' ? fromLocalDateKey(anyToDateKey(value) ?? '') : value;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};

/** e.g. "September 2026" */
export const formatMonthYear = (d: Date): string =>
  d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/** Turns "18:30" or an ISO timestamp into a localised "6:30 PM". */
export const formatTime = (value: string | null | undefined): string => {
  if (!value) return '';
  const hhmm = /^(\d{1,2}):(\d{2})/.exec(value);
  if (hhmm && !value.includes('T')) {
    const d = new Date();
    d.setHours(Number(hhmm[1]), Number(hhmm[2]), 0, 0);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

/** "in 3 days", "2 hours ago", "today". */
export const relativeDay = (dateKey: string): string => {
  const target = fromLocalDateKey(dateKey);
  const today = fromLocalDateKey(todayKey());
  const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  if (diff < -1 && diff > -7) return `${Math.abs(diff)} days ago`;
  return formatDayMonth(dateKey);
};

import type { MealType } from '../src/types.ts';

const IST_TIMEZONE = 'Asia/Kolkata';

export function getTodayIST(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthIST(date: Date = new Date()): string {
  return getTodayIST(date).slice(0, 7);
}

export function getCurrentHourIST(date: Date = new Date()): number {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    hour: 'numeric',
    hour12: false,
  }).format(date);
  return parseInt(hourStr, 10) % 24;
}

export function getCurrentTimeHHMMIST(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}

export function getCurrentMealShiftIST(date: Date = new Date()): MealType {
  return getCurrentHourIST(date) < 16 ? 'LUNCH' : 'DINNER';
}

export function isValidDateStr(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function isValidMonthStr(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}$/.test(s);
}

export function isValidTimeHHMM(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.trim());
}

export function isPastCutoffForDate(dateStr: string, cutoffHHMM: string): boolean {
  const today = getTodayIST();
  if (dateStr < today) return true;
  if (dateStr > today) return false;
  return getCurrentTimeHHMMIST() >= cutoffHHMM;
}

export function parseDateUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatDateUTC(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, deltaDays: number): string {
  return formatDateUTC(parseDateUTC(dateStr) + deltaDays * 86_400_000);
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  const startMs = parseDateUTC(startDate);
  const endMs = parseDateUTC(endDate);
  if (endMs < startMs) return [];
  const out: string[] = [];
  for (let ms = startMs; ms <= endMs; ms += 86_400_000) {
    out.push(formatDateUTC(ms));
  }
  return out;
}

export function getDaysInMonth(monthStr: string): number {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function getMonthBounds(monthStr: string): { start: string; end: string } {
  const days = getDaysInMonth(monthStr);
  return {
    start: `${monthStr}-01`,
    end: `${monthStr}-${String(days).padStart(2, '0')}`,
  };
}

export function getPreviousMonthStr(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function getDayOfWeekIST(dateStr: string): string {
  const dt = new Date(parseDateUTC(dateStr));
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(dt);
}

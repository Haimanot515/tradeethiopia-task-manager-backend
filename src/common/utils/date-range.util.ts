import { BadRequestException } from '@nestjs/common';

/**
 * Application time zone: Africa/Addis_Ababa = UTC+03:00 (no daylight saving).
 * Override with APP_UTC_OFFSET_MINUTES if you ever need another fixed offset.
 * "Today", week boundaries, and year boundaries are all computed in this zone.
 */
const DEFAULT_OFFSET_MINUTES = 180;
const DAY_MS = 86_400_000;

export interface DateRange {
  start: Date; // inclusive
  end: Date; // exclusive
  fromDate: string; // YYYY-MM-DD (local) first day
  toDate: string; // YYYY-MM-DD (local) last day
}

function offsetMinutes(): number {
  const raw = process.env.APP_UTC_OFFSET_MINUTES;
  const n = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(n) ? n : DEFAULT_OFFSET_MINUTES;
}

export function timeZoneLabel(): string {
  const off = offsetMinutes();
  if (off === DEFAULT_OFFSET_MINUTES) return 'Africa/Addis_Ababa (UTC+03:00)';
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

export function parseDateOnly(value: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return { y, m, d };
}

function todayLocal() {
  const l = new Date(Date.now() + offsetMinutes() * 60_000);
  return { y: l.getUTCFullYear(), m: l.getUTCMonth() + 1, d: l.getUTCDate() };
}

/** The instant (as ms since epoch) when the given LOCAL calendar day starts. */
function localMidnight(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d) - offsetMinutes() * 60_000;
}

function formatLocalDate(ms: number): string {
  return new Date(ms + offsetMinutes() * 60_000).toISOString().slice(0, 10);
}

function build(startMs: number, endMs: number): DateRange {
  return {
    start: new Date(startMs),
    end: new Date(endMs),
    fromDate: formatLocalDate(startMs),
    toDate: formatLocalDate(endMs - 1),
  };
}

function resolveDay(date?: string) {
  if (!date) return todayLocal();
  const parsed = parseDateOnly(date);
  if (!parsed) throw new BadRequestException('invalid_date');
  return parsed;
}

/** A single local day. Defaults to today. */
export function dayRange(date?: string): DateRange {
  const { y, m, d } = resolveDay(date);
  const start = localMidnight(y, m, d);
  return build(start, start + DAY_MS);
}

/** Monday to Sunday week containing `date`. Defaults to the current week. */
export function weekRange(date?: string): DateRange {
  const { y, m, d } = resolveDay(date);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  const start = localMidnight(y, m, d) - daysSinceMonday * DAY_MS;
  return build(start, start + 7 * DAY_MS);
}

/** Whole calendar month (month is 1-12). Defaults to the current month. */
export function monthRange(year?: number, month?: number): DateRange {
  const today = todayLocal();
  const y = year ?? today.y;
  const m = month ?? (year === undefined ? today.m : 1);
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new BadRequestException('invalid_month');
  return build(localMidnight(y, m, 1), localMidnight(y, m + 1, 1));
}

/** The local calendar day (YYYY-MM-DD) that an instant falls on. */
export function toLocalDate(d: Date): string {
  return formatLocalDate(d.getTime());
}

/** Whole calendar year. Defaults to the current year. */
export function yearRange(year?: number): DateRange {
  const y = year ?? todayLocal().y;
  return build(localMidnight(y, 1, 1), localMidnight(y + 1, 1, 1));
}

// An instant written as local date and time in the application time zone.
export function formatLocalDateTime(d: Date): { date: string; time: string; dateTime: string; timeZone: string } {
  const iso = new Date(d.getTime() + offsetMinutes() * 60_000).toISOString();
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 19);
  return { date, time, dateTime: `${date} ${time}`, timeZone: timeZoneLabel() };
}

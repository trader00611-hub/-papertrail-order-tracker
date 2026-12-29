const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseUtcDate(iso: string): Date {
  const match = ISO_DATE_RE.exec(iso);
  if (!match || !isValidIsoDate(iso)) {
    throw new Error(`Invalid ISO date: "${iso}"`);
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function toIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Working days are Monday (1) through Friday (5). Public holidays are ignored.
 */
export function isWorkingDay(iso: string): boolean {
  const day = parseUtcDate(iso).getUTCDay();
  return day >= 1 && day <= 5;
}

/**
 * Adds N working days after `startIso`. Day 1 is the first working day after `startIso`.
 * For example, Saturday 2027-01-02 + 1 working day = Monday 2027-01-04.
 */
export function addWorkingDays(startIso: string, count: number): string {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Working days count must be a non-negative integer, got ${count}`);
  }
  const cursor = parseUtcDate(startIso);
  let added = 0;
  while (added < count) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const weekday = cursor.getUTCDay();
    if (weekday >= 1 && weekday <= 5) {
      added += 1;
    }
  }
  return toIsoDate(cursor);
}

/**
 * Computes signed working days from `fromIso` to `toIso`.
 * - Same date => 0
 * - Thu 2027-01-07 -> Mon 2027-01-11 => +2 (Fri Jan 8, Mon Jan 11)
 * - Mon 2027-01-11 -> Thu 2027-01-07 => -2
 */
export function workingDaysBetween(fromIso: string, toIso: string): number {
  const start = parseUtcDate(fromIso);
  const end = parseUtcDate(toIso);
  if (start.getTime() === end.getTime()) return 0;

  const forward = end.getTime() > start.getTime();
  const cursor = new Date((forward ? start : end).getTime());
  const target = forward ? end : start;

  let count = 0;
  while (cursor.getTime() < target.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const weekday = cursor.getUTCDay();
    if (weekday >= 1 && weekday <= 5) {
      count += 1;
    }
  }
  return forward ? count : -count;
}

export function formatShortDate(iso: string): string {
  const date = parseUtcDate(iso);
  return `${SHORT_WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${SHORT_MONTHS[date.getUTCMonth()]}`;
}

export function formatReadableDate(iso: string): string {
  const date = parseUtcDate(iso);
  return `${FULL_WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function formatRelativeWorkingDays(delta: number): string {
  if (delta === 0) return 'Due today';
  if (delta === 1) return 'Due tomorrow';
  if (delta > 1) return `In ${delta} working days`;
  const overdue = Math.abs(delta);
  return overdue === 1 ? '1 working day late' : `${overdue} working days late`;
}

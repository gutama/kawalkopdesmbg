const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Today's calendar date (YYYY-MM-DD) in Asia/Jakarta. */
export function todayInJakarta(now: Date = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** Whether the value is a real calendar date in YYYY-MM-DD form. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Formats an ISO-8601 timestamp as `YYYY-MM-DD HH:mm WIB`. */
export function formatWib(iso: string | null, fallback: string): string {
  if (!iso) {
    return fallback;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const wib = new Date(date.getTime() + WIB_OFFSET_MS).toISOString();
  return `${wib.slice(0, 10)} ${wib.slice(11, 16)} WIB`;
}

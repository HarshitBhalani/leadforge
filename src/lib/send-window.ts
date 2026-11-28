/**
 * When it is polite to email a business: their local working hours on their working days.
 * Approximation: one time zone per country (the main business hub).
 */
const TZ: Record<string, string> = {
  US: "America/Chicago", CA: "America/Toronto", GB: "Europe/London", IE: "Europe/Dublin", AU: "Australia/Sydney",
  NZ: "Pacific/Auckland", DE: "Europe/Berlin", AT: "Europe/Vienna", CH: "Europe/Zurich", KW: "Asia/Kuwait",
  AE: "Asia/Dubai", SA: "Asia/Riyadh", QA: "Asia/Qatar", BH: "Asia/Bahrain", OM: "Asia/Muscat", IN: "Asia/Kolkata",
};
/** Gulf work week is Sunday-Thursday; elsewhere Monday-Friday. */
const SUN_THU = new Set(["KW", "SA", "QA", "BH", "OM"]);
const START_HOUR = 9;
const END_HOUR = 17;

export function countryTimeZone(code: string | null | undefined): string {
  return TZ[code?.toUpperCase() ?? ""] ?? "UTC";
}

function localParts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hour12: false });
  const parts = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { day, hour: Number(parts.hour) % 24 };
}

export function inSendWindow(code: string | null | undefined, at = new Date()): boolean {
  const { day, hour } = localParts(at, countryTimeZone(code));
  const workday = SUN_THU.has(code?.toUpperCase() ?? "") ? day >= 0 && day <= 4 : day >= 1 && day <= 5;
  return workday && hour >= START_HOUR && hour < END_HOUR;
}

/** Local time string for display, e.g. "Sun 10:30". */
export function localTime(code: string | null | undefined, at = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: countryTimeZone(code), weekday: "short", hour: "2-digit", minute: "2-digit" }).format(at);
}

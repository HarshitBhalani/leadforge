export const STAGES = ["new", "contacted", "replied", "meeting", "proposal", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  new: "New", contacted: "Contacted", replied: "Replied", meeting: "Meeting", proposal: "Proposal sent", won: "Won", lost: "Lost",
};
export const STAGE_TONE: Record<Stage, "gray" | "blue" | "violet" | "amber" | "green" | "red"> = {
  new: "gray", contacted: "blue", replied: "violet", meeting: "amber", proposal: "amber", won: "green", lost: "red",
};
/** Days until the next follow-up after a first contact. */
export const DEFAULT_FOLLOWUP_DAYS = 3;

export function isStage(v: unknown): v is Stage {
  return typeof v === "string" && (STAGES as readonly string[]).includes(v);
}

/** 123450 cents + "KWD" -> "KWD 1,234.50" (KWD/BHD/OMR use 3 decimals but we store whole fils/100 consistently). */
export function money(cents: number, currency: string): string {
  const v = cents / 100;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
  } catch {
    return `${currency} ${v.toFixed(2)}`;
  }
}

export const CURRENCIES = ["USD", "CAD", "GBP", "EUR", "AUD", "KWD", "AED", "SAR", "QAR", "BHD", "OMR", "INR"] as const;

/** Today as YYYY-MM-DD in this machine's local time zone. */
export function todayLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

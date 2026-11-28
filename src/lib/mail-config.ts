/** Outreach mailbox settings, read from .env (credentials never go into the database). */
export type MailConfig = {
  smtp: { host: string; port: number; secure: boolean; user: string; pass: string } | null;
  imap: { host: string; port: number; secure: boolean; user: string; pass: string } | null;
  fromName: string;
  fromAddr: string;
  dailyLimit: number;
  minGapMinutes: number;
};

const bool = (v: string | undefined, d: boolean) => (v == null || v === "" ? d : /^(1|true|yes)$/i.test(v));
const int = (v: string | undefined, d: number, min: number, max: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export function mailConfig(): MailConfig {
  const e = process.env;
  const user = e.SMTP_USER?.trim() ?? "";
  const pass = e.SMTP_PASS ?? "";
  return {
    smtp: e.SMTP_HOST?.trim() && user && pass
      ? { host: e.SMTP_HOST.trim(), port: int(e.SMTP_PORT, 465, 1, 65535), secure: bool(e.SMTP_SECURE, true), user, pass }
      : null,
    imap: e.IMAP_HOST?.trim() && user && pass
      ? { host: e.IMAP_HOST.trim(), port: int(e.IMAP_PORT, 993, 1, 65535), secure: bool(e.IMAP_SECURE, true), user, pass }
      : null,
    fromName: e.MAIL_FROM_NAME?.trim() ?? "",
    fromAddr: user,
    dailyLimit: int(e.EMAIL_DAILY_LIMIT, 20, 1, 200),
    minGapMinutes: int(e.EMAIL_MIN_GAP_MINUTES, 4, 0, 120),
  };
}

/** For display: "j***@example.com". */
export function maskEmail(addr: string): string {
  const [u, d] = addr.split("@");
  return d ? `${u.slice(0, 1)}***@${d}` : "***";
}

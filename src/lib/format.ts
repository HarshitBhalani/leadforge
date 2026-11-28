import { displayPhone, toE164 } from "./phone";

/** Display helpers shared by pages. */

/** +14162313331 -> +1 416-231-3331 (North America); other numbers are tidied but kept as given. */
export function formatPhone(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  const nanp = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits.length === 10 && !raw.trim().startsWith("+") ? digits : null;
  if (nanp) return `+1 ${nanp.slice(0, 3)}-${nanp.slice(3, 6)}-${nanp.slice(6)}`;
  return raw.replace(/\s+/g, " ").trim();
}

/** tel: href with only digits and a leading +. */
export function telHref(raw: string): string {
  return `tel:${raw.replace(/[^\d+]/g, "")}`;
}

/** facebook.com/southerncross -> "facebook.com/southerncross" (host + first path part). */
export function socialLabel(url: string): string {
  try {
    const u = new URL(url);
    const first = u.pathname.split("/").filter(Boolean)[0];
    return `${u.hostname.replace(/^(www|m)\./, "")}${first ? `/${first}` : ""}`;
  } catch {
    return url;
  }
}


/** Country-aware display: E.164 when the number can be normalised, otherwise the tidied raw value. */
export function phoneForCountry(raw: string | null, countryCode: string | null): string | null {
  if (!raw) return null;
  const e = toE164(raw, countryCode);
  return e ? displayPhone(e) : formatPhone(raw);
}

/** tel: link using E.164 when possible. */
export function telForCountry(raw: string, countryCode: string | null): string {
  const e = toE164(raw, countryCode);
  return e ? `tel:${e}` : telHref(raw);
}

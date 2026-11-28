import { countryProfile } from "./countries";

/** National number lengths (digits after the country code) we can validate. */
const NATIONAL_LEN: Record<string, number[]> = {
  "1": [10], "44": [10, 9], "61": [9], "64": [8, 9, 10], "353": [9, 8], "49": [10, 11, 7, 8, 9, 12], "43": [10, 11, 12, 7, 8, 9],
  "41": [9], "965": [8], "971": [9, 8], "966": [9, 8], "974": [8], "973": [8], "968": [8],
};

/** Mobile prefixes (national number start) where WhatsApp is near-universal. */
const MOBILE_PREFIX: Record<string, RegExp> = {
  "965": /^[569]/, // Kuwait
  "971": /^5/, // UAE
  "966": /^5/, // Saudi Arabia
  "974": /^[3567]/, // Qatar
  "973": /^3/, // Bahrain
  "968": /^[79]/, // Oman
  "44": /^7/, // UK
  "61": /^4/, // Australia
  "49": /^1[5-7]/, // Germany
};

/**
 * Normalise a phone number to E.164 ("+96560036611") using the business's country.
 * Returns null when the number can't be made valid.
 */
export function toE164(raw: string | null | undefined, countryCode: string | null | undefined): string | null {
  if (!raw) return null;
  const cc = countryProfile(countryCode).callingCode;
  let s = raw.trim().replace(/\s*(ext|x|#)\.?\s*\d+$/i, "");
  const plus = s.startsWith("+");
  let d = s.replace(/\D/g, "");
  if (!d) return null;
  if (!plus && d.startsWith("00")) d = d.slice(2);
  else if (!plus && cc) {
    // National format: drop the trunk "0" (not used in the Gulf or North America) and add the country code.
    if (d.startsWith(cc) && NATIONAL_LEN[cc]?.includes(d.length - cc.length)) {
      // already has the country code without "+"
    } else {
      if (d.startsWith("0") && cc !== "1") d = d.slice(1);
      d = cc + d;
    }
  } else if (plus && cc === "1" && d.length === 10 && !d.startsWith("1")) {
    d = "1" + d; // "+6478018502" style: North American number missing its "1"
  }
  s = d;
  // Validate against the known national lengths for the matching country code.
  const code = Object.keys(NATIONAL_LEN).sort((a, b) => b.length - a.length).find((c) => s.startsWith(c));
  if (code && !NATIONAL_LEN[code].includes(s.length - code.length)) return null;
  if (s.length < 8 || s.length > 15) return null;
  return `+${s}`;
}

/** true = mobile in a WhatsApp-first market, false = landline there, null = can't tell. */
export function likelyWhatsApp(e164: string | null): boolean | null {
  if (!e164) return null;
  const d = e164.slice(1);
  const code = Object.keys(MOBILE_PREFIX).sort((a, b) => b.length - a.length).find((c) => d.startsWith(c));
  if (!code) return null;
  return MOBILE_PREFIX[code].test(d.slice(code.length));
}

/** wa.me link with an optional pre-filled message. */
export function whatsappLink(e164: string, text?: string): string {
  return `https://wa.me/${e164.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Human-friendly display of an E.164 number. */
export function displayPhone(e164: string): string {
  const d = e164.slice(1);
  if (d.startsWith("1") && d.length === 11) return `+1 ${d.slice(1, 4)}-${d.slice(4, 7)}-${d.slice(7)}`;
  const code = Object.keys(NATIONAL_LEN).sort((a, b) => b.length - a.length).find((c) => d.startsWith(c));
  if (!code) return e164;
  const n = d.slice(code.length);
  const groups = n.length === 8 ? [n.slice(0, 4), n.slice(4)] : n.length === 9 ? [n.slice(0, 2), n.slice(2, 5), n.slice(5)] : [n];
  return `+${code} ${groups.join(" ")}`;
}

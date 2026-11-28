/**
 * Outreach rules of thumb per country: language, best channels, and whether cold email is OK.
 * This is practical guidance, not legal advice. Check the rules before scaling a campaign in a country.
 */
export type Lang = "en" | "ar" | "de";
export type Channel = "email" | "whatsapp" | "call" | "instagram" | "linkedin";
export type EmailRule = "ok" | "caution" | "no";

export type CountryProfile = {
  code: string;
  name: string;
  langs: Lang[]; // first = default for messages
  channels: Channel[]; // best first
  email: EmailRule;
  rules: string[];
  callingCode: string;
};

const GULF_RULES = [
  "WhatsApp is the main business channel. Send each message by hand (1-click link), never in bulk: bulk sending gets the number banned.",
  "Many businesses run only on Instagram. A friendly DM in English or Arabic works well.",
  "Email is fine for businesses that publish an address. Always include a way to opt out.",
  "Message during local business hours (Sun-Thu, roughly 9:00-21:00). Avoid Friday prayers and Ramadan iftar time.",
];

const PROFILES: CountryProfile[] = [
  {
    code: "US", name: "United States", langs: ["en"], channels: ["email", "call", "linkedin"], email: "ok", callingCode: "1",
    rules: [
      "CAN-SPAM: cold B2B email is allowed. Use your real postal address in the footer, an honest subject line, and honour opt-outs within 10 days.",
      "Phone calls to business lines are fine. Don't use auto-dialers or pre-recorded calls to mobile numbers (TCPA).",
    ],
  },
  {
    code: "CA", name: "Canada", langs: ["en"], channels: ["email", "call"], email: "caution", callingCode: "1",
    rules: [
      "CASL is strict: email only addresses the business published publicly (website or listing), and only about their business.",
      "Every email needs your name, postal address and a working unsubscribe.",
      "Quebec businesses may prefer French.",
    ],
  },
  { code: "GB", name: "United Kingdom", langs: ["en"], channels: ["email", "call", "linkedin"], email: "ok", callingCode: "44",
    rules: ["B2B email to company addresses is allowed (PECR/UK GDPR legitimate interest). Sole traders count as individuals: be careful.", "Always include an easy opt-out."] },
  { code: "AU", name: "Australia", langs: ["en"], channels: ["email", "call"], email: "ok", callingCode: "61",
    rules: ["Spam Act: a published business address implies consent for relevant offers. Identify yourself and include an unsubscribe."] },
  { code: "NZ", name: "New Zealand", langs: ["en"], channels: ["email", "call"], email: "ok", callingCode: "64",
    rules: ["Similar to Australia: published business address + relevant offer + unsubscribe."] },
  { code: "IE", name: "Ireland", langs: ["en"], channels: ["email", "linkedin"], email: "caution", callingCode: "353",
    rules: ["EU rules: B2B email to corporate addresses is possible with care; individuals/sole traders need consent."] },
  {
    code: "DE", name: "Germany", langs: ["de", "en"], channels: ["linkedin"], email: "no", callingCode: "49",
    rules: [
      "UWG + GDPR: cold email without prior consent is not allowed, even B2B. Fines are real.",
      "Cold calls need 'presumed consent' (a clear business interest). Use LinkedIn or a polite contact-form request instead.",
    ],
  },
  { code: "AT", name: "Austria", langs: ["de", "en"], channels: ["linkedin"], email: "no", callingCode: "43",
    rules: ["Cold email needs prior consent (TKG). Use LinkedIn or a contact-form request."] },
  { code: "CH", name: "Switzerland", langs: ["de", "en"], channels: ["linkedin", "email"], email: "caution", callingCode: "41",
    rules: ["UWG requires consent for mass email; a single, personal, relevant email is a grey area. Prefer LinkedIn."] },
  { code: "KW", name: "Kuwait", langs: ["en", "ar"], channels: ["whatsapp", "instagram", "call", "email"], email: "ok", callingCode: "965",
    rules: [...GULF_RULES, "Kuwait has data-privacy rules for telecom/online providers (CITRA). Keep the contact list private and remove anyone who asks."] },
  { code: "AE", name: "United Arab Emirates", langs: ["en", "ar"], channels: ["whatsapp", "instagram", "email", "call"], email: "ok", callingCode: "971",
    rules: [...GULF_RULES, "UAE telemarketing rules (2024) limit sales calls to 9:00-18:00 and to registered numbers. Prefer WhatsApp/Instagram over cold calls."] },
  { code: "SA", name: "Saudi Arabia", langs: ["ar", "en"], channels: ["whatsapp", "instagram", "email"], email: "caution", callingCode: "966",
    rules: [...GULF_RULES, "Saudi PDPL applies to personal data; business contacts are fine but honour opt-outs. Arabic-first messages get better replies."] },
  { code: "QA", name: "Qatar", langs: ["en", "ar"], channels: ["whatsapp", "instagram", "email"], email: "ok", callingCode: "974", rules: GULF_RULES },
  { code: "BH", name: "Bahrain", langs: ["en", "ar"], channels: ["whatsapp", "instagram", "email"], email: "ok", callingCode: "973", rules: GULF_RULES },
  { code: "OM", name: "Oman", langs: ["en", "ar"], channels: ["whatsapp", "instagram", "email"], email: "ok", callingCode: "968", rules: GULF_RULES },
];

const DEFAULT: CountryProfile = {
  code: "??", name: "Other", langs: ["en"], channels: ["email", "whatsapp", "call"], email: "caution", callingCode: "",
  rules: ["Check this country's cold-email and telemarketing rules before scaling. Always offer an opt-out."],
};

export function countryProfile(code: string | null | undefined): CountryProfile {
  return PROFILES.find((p) => p.code === code?.toUpperCase()) ?? { ...DEFAULT, code: code?.toUpperCase() ?? "??" };
}

export const LANG_LABEL: Record<Lang, string> = { en: "English", ar: "العربية", de: "Deutsch" };

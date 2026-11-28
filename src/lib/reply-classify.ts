/**
 * Rule-based reply classification (English, Arabic, German). Deterministic and explainable:
 * the first matching rule wins, in order of how much it should change what we do.
 */
export type ReplyCategory = "bounce" | "ooo" | "unsubscribe" | "not_interested" | "meeting" | "interested" | "other";

export const CATEGORY_LABEL: Record<ReplyCategory, string> = {
  bounce: "Bounced", ooo: "Out of office", unsubscribe: "Unsubscribe", not_interested: "Not interested",
  meeting: "Wants a call", interested: "Interested", other: "Other reply",
};
export const CATEGORY_TONE: Record<ReplyCategory, "red" | "gray" | "amber" | "green" | "blue" | "violet"> = {
  bounce: "red", ooo: "gray", unsubscribe: "red", not_interested: "amber", meeting: "green", interested: "green", other: "blue",
};

const RULES: [ReplyCategory, RegExp][] = [
  ["unsubscribe", /\b(unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do not (contact|email)|don'?t (contact|email) (me|us)|no more emails|opt[ -]?out)\b|إلغاء الاشتراك|لا ترسل|توقف عن|abmelden|keine (weiteren )?e-?mails/i],
  ["not_interested", /\b(not interested|no,? thanks?|no thank you|we('re| are) (all )?(good|set)|already have (a|an|our) (website|agency|developer)|not (at this|right now)|not needed|no need)\b|لا شكرا|لا شكراً|غير مهتم|مو مهتم|ما نحتاج|kein interesse|nein danke/i],
  ["meeting", /\b(call me|give me a call|let'?s (talk|chat|meet|have a call)|(book|schedule|set up) (a|the)? ?(call|meeting|time)|available (on|at|tomorrow|this)|what time|when (can|are) you|meet (up|tomorrow|next))\b|اتصل (بي|علي)|نتكلم|موعد|اجتماع|telefonieren|termin/i],
  ["interested", /\b(interested|sounds (good|great|interesting)|tell me more|more (info|information|details)|how much|what('s| is) the (price|cost)|pricing|quote|send (it|me|over|the mockup|more)|yes,? please|let me see|i('d| would) like|go ahead)\b|مهتم|كم السعر|كم التكلفة|ارسل|أرسل|ابي|أبغى|نعم|تمام|interessiert|wie viel|angebot/i],
];

const BOUNCE_FROM = /(mailer-daemon|postmaster|mail delivery (sub)?system)/i;
const BOUNCE_SUBJECT = /(undeliver|delivery status notification|mail delivery failed|returned mail|delivery failure|failure notice|could not be delivered|address not found)/i;
const OOO = /(out of (the )?office|automatic reply|auto[- ]?reply|autoreply|on (annual )?(leave|vacation|holiday)|away (until|from)|abwesenheit|abwesend|خارج المكتب|رد تلقائي|في إجازة)/i;

export function classifyReply(input: { from: string; subject: string; text: string; autoSubmitted?: boolean }): ReplyCategory {
  const subject = input.subject ?? "";
  // Only the new part of the reply, not our quoted email below it.
  const body = stripQuoted(input.text ?? "").slice(0, 4000);
  if (BOUNCE_FROM.test(input.from) || BOUNCE_SUBJECT.test(subject)) return "bounce";
  if (input.autoSubmitted || OOO.test(subject) || OOO.test(body.slice(0, 600))) return "ooo";
  for (const [cat, re] of RULES) if (re.test(body) || re.test(subject.replace(/^(re|aw|fwd?)\s*:\s*/i, ""))) return cat;
  return "other";
}

/** Drops quoted history ("On ... wrote:", "> ..." lines, Outlook headers). */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (/^\s*>/.test(l)) continue;
    if (/^\s*(on .+ wrote:|-{2,}\s*original message|from:\s.+|sent from my|am .+ schrieb|في .+ كتب)/i.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

/** A short suggested answer for each category (never sent automatically). */
export function suggestedReply(cat: ReplyCategory, lang: "en" | "ar" | "de", name: string, sender: string): string | null {
  const s = sender || (lang === "ar" ? "[اسمك]" : "[your name]");
  const en: Partial<Record<ReplyCategory, string>> = {
    interested: `Hi ${name} team,\n\nGreat to hear from you! I'll put together the details for you. What's the best number and time for a quick 10-minute call this week?\n\nThanks,\n${s}`,
    meeting: `Hi ${name} team,\n\nPerfect, thank you. Does tomorrow between 11:00 and 13:00 work, or would another time suit you better?\n\nThanks,\n${s}`,
    not_interested: `Hi ${name} team,\n\nNo problem at all, thanks for letting me know. I won't follow up again. Wishing you a great season!\n\n${s}`,
    other: `Hi ${name} team,\n\nThanks for your reply! Happy to answer any questions. Would a quick call be easier?\n\n${s}`,
  };
  const ar: Partial<Record<ReplyCategory, string>> = {
    interested: `أهلاً فريق ${name}،\n\nسعيد بردكم! سأجهز لكم التفاصيل. ما هو أنسب رقم ووقت لمكالمة قصيرة هذا الأسبوع؟\n\nشكراً،\n${s}`,
    meeting: `أهلاً فريق ${name}،\n\nممتاز، شكراً لكم. هل يناسبكم غداً بين الساعة 11 و1 ظهراً، أم تفضلون وقتاً آخر؟\n\n${s}`,
    not_interested: `أهلاً فريق ${name}،\n\nلا مشكلة أبداً، شكراً لإبلاغي. لن أتواصل معكم مرة أخرى. بالتوفيق دائماً!\n\n${s}`,
    other: `أهلاً فريق ${name}،\n\nشكراً لردكم! يسعدني الإجابة على أي سؤال. هل تفضلون مكالمة سريعة؟\n\n${s}`,
  };
  const de: Partial<Record<ReplyCategory, string>> = {
    interested: `Guten Tag,\n\nvielen Dank für Ihre Rückmeldung! Wann passt Ihnen ein kurzes Telefonat von 10 Minuten?\n\nBeste Grüße\n${s}`,
    meeting: `Guten Tag,\n\nsehr gerne. Passt Ihnen morgen zwischen 11 und 13 Uhr?\n\nBeste Grüße\n${s}`,
    not_interested: `Guten Tag,\n\nkein Problem, danke für die Rückmeldung. Ich melde mich nicht wieder.\n\nBeste Grüße\n${s}`,
    other: `Guten Tag,\n\ndanke für Ihre Antwort! Gerne beantworte ich Ihre Fragen.\n\nBeste Grüße\n${s}`,
  };
  return ({ en, ar, de }[lang][cat]) ?? null;
}

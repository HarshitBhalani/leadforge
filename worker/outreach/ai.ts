import { pool } from "../../src/lib/db";
import { countryProfile, type Lang } from "../../src/lib/countries";
import { buildDrafts } from "../../src/lib/outreach";
import { loadLead, loadSender, toFacts } from "./load";

/**
 * Optional AI polishing with a LOCAL model through Ollama (no paid API, nothing leaves the machine).
 * The model only rewrites our template draft: it gets structured facts, never raw website text,
 * and its output is checked before it is saved.
 */
const OLLAMA = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const MODEL = process.env.OLLAMA_MODEL || "qwen2.5:3b";

async function ollamaReady(): Promise<string | null> {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return `Ollama answered HTTP ${r.status}`;
    const tags = (await r.json()) as { models?: { name: string }[] };
    if (!tags.models?.some((m) => m.name === MODEL || m.name.startsWith(`${MODEL}:`) || m.name === `${MODEL}:latest`)) {
      return `Model "${MODEL}" is not installed. Run: ollama pull ${MODEL}`;
    }
    return null;
  } catch {
    return `Ollama is not running at ${OLLAMA}. Install it from ollama.com, then run: ollama pull ${MODEL}`;
  }
}

const LANG_NAME: Record<Lang, string> = { en: "English", ar: "Arabic (Gulf-friendly, polite)", de: "German (formal Sie)" };

export async function polishWithAi(businessId: string): Promise<void> {
  await pool.query("UPDATE businesses SET ai_status = 'running', ai_error = NULL WHERE id = $1", [businessId]);
  try {
    const problem = await ollamaReady();
    if (problem) throw new Error(problem);
    const lead = await loadLead(businessId);
    if (!lead) return;
    const sender = await loadSender(lead.created_by);
    const hasMockup = !!(await pool.query("SELECT 1 FROM mockups WHERE business_id = $1 AND status = 'done'", [businessId])).rowCount;
    const facts = toFacts(lead, hasMockup);
    const langs = countryProfile(lead.country_code).langs;

    for (const lang of langs.slice(0, 2)) {
      const d = buildDrafts(facts, sender, lang);
      const prompt = `You improve cold outreach messages for a freelance web designer.
Rewrite the DRAFT EMAIL and DRAFT SHORT MESSAGE below so they sound natural, warm and human, in ${LANG_NAME[lang]}.
Rules:
- Keep every fact exactly. Do NOT add facts, numbers, prices, guarantees, reviews, links or claims that are not in the drafts.
- Keep the business name "${facts.name}" and the sender's name and signature lines.
- Keep the opt-out sentence.
- Email body: at most 150 words. Short message: at most 60 words, no greeting line breaks.
- Return JSON only: {"subject": string, "email": string, "short": string}

DRAFT SUBJECT: ${d.email.subject}
DRAFT EMAIL:
${d.email.body}

DRAFT SHORT MESSAGE:
${d.whatsapp}`;

      const r = await fetch(`${OLLAMA}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, prompt, format: "json", stream: false, options: { temperature: 0.4, num_ctx: 4096 } }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!r.ok) throw new Error(`Ollama HTTP ${r.status}`);
      const out = (await r.json()) as { response?: string };
      let parsed: { subject?: unknown; email?: unknown; short?: unknown };
      try {
        parsed = JSON.parse(out.response ?? "");
      } catch {
        throw new Error("The model did not return valid JSON. Try again.");
      }
      const subject = typeof parsed.subject === "string" ? parsed.subject.trim().slice(0, 150) : "";
      const email = typeof parsed.email === "string" ? parsed.email.trim() : "";
      const short = typeof parsed.short === "string" ? parsed.short.trim() : "";

      // Guard rails: reject output that invents links or loses the business name.
      const allowedLinks = [sender.website, sender.portfolio_url].filter(Boolean);
      const links = `${email} ${short}`.match(/https?:\/\/\S+|www\.\S+/gi) ?? [];
      if (links.some((l) => !allowedLinks.some((a) => l.includes(a.replace(/^https?:\/\//, ""))))) throw new Error("AI output added a link; discarded.");
      if (!email.includes(facts.name) || email.length < 80 || email.length > 2500 || short.length < 20 || short.length > 700) {
        throw new Error("AI output failed the quality checks; discarded. The template draft is still available.");
      }

      await pool.query("DELETE FROM messages WHERE business_id = $1 AND lang = $2", [businessId, lang]);
      await pool.query(
        "INSERT INTO messages (business_id, channel, lang, subject, body, model) VALUES ($1, 'email', $2, $3, $4, $5), ($1, 'whatsapp', $2, NULL, $6, $5)",
        [businessId, lang, subject || d.email.subject, email, MODEL, short],
      );
    }
    await pool.query("UPDATE businesses SET ai_status = 'done' WHERE id = $1", [businessId]);
  } catch (e) {
    await pool.query("UPDATE businesses SET ai_status = 'failed', ai_error = $2 WHERE id = $1", [
      businessId,
      (e instanceof Error ? e.message : String(e)).slice(0, 400),
    ]);
  }
}

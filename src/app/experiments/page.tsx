import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { compareRates, MIN_PER_VARIANT } from "@/lib/stats";
import { Header } from "@/components/header";
import { Badge, EmptyState, SectionTitle, buttonGhost, card, cardPad } from "@/components/ui";
import { AbForm } from "./ab-form";
import { toggleAbTest } from "./actions";

type Test = { id: number; name: string; subject_a: string; subject_b: string; active: boolean; created_at: Date };
type Stat = { ab_test_id: number; ab_variant: "A" | "B"; sent: number; replied: number; positive: number };

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

export default async function ExperimentsPage() {
  const user = await requireUser();
  const [testsQ, statsQ] = await Promise.all([
    pool.query<Test>("SELECT id, name, subject_a, subject_b, active, created_at FROM ab_tests ORDER BY active DESC, created_at DESC"),
    // Per variant: sequences whose first email went out, and how many got a real reply / a positive one.
    pool.query<Stat>(
      `SELECT s.ab_test_id, s.ab_variant,
              count(*)::int AS sent,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM email_events e WHERE e.sequence_id = s.id AND e.direction = 'in'
                                              AND e.category NOT IN ('ooo', 'bounce')))::int AS replied,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM email_events e WHERE e.sequence_id = s.id AND e.direction = 'in'
                                              AND e.category IN ('interested', 'meeting')))::int AS positive
       FROM sequences s
       WHERE s.ab_test_id IS NOT NULL AND EXISTS (SELECT 1 FROM sequence_steps st WHERE st.sequence_id = s.id AND st.step_no = 1 AND st.status = 'sent')
       GROUP BY 1, 2`,
    ),
  ]);
  const stat = (id: number, v: "A" | "B") => statsQ.rows.find((r) => r.ab_test_id === id && r.ab_variant === v) ?? { sent: 0, replied: 0, positive: 0 };

  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">A/B tests</h1>
          <p className="text-sm text-zinc-500">
            Test two subject lines for the first email. Each new sequence gets A or B at random. A winner is shown only when the
            difference is statistically clear (95%) with at least {MIN_PER_VARIANT} emails per side.
          </p>
        </div>

        {testsQ.rows.length === 0 ? (
          <EmptyState title="No tests yet">Create one below, then choose it when you start a sequence.</EmptyState>
        ) : (
          testsQ.rows.map((t) => {
            const a = stat(t.id, "A");
            const b = stat(t.id, "B");
            const v = compareRates(a.replied, a.sent, b.replied, b.sent);
            return (
              <section key={t.id} className={card}>
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-6">
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold">{t.name}</h2>
                    <Badge tone={t.active ? "green" : "gray"}>{t.active ? "running" : "stopped"}</Badge>
                  </div>
                  <form action={toggleAbTest}>
                    <input type="hidden" name="id" value={t.id} />
                    <button className={`${buttonGhost} text-xs`}>{t.active ? "Stop test" : "Restart"}</button>
                  </form>
                </div>
                <div className="overflow-x-auto">
                  <table className="mt-3 w-full text-sm">
                    <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
                      <tr>
                        <th className="px-5 py-2 sm:px-6">Variant</th>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2 text-right">Sent</th>
                        <th className="px-3 py-2 text-right">Reply rate</th>
                        <th className="px-5 py-2 text-right sm:px-6">Positive</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {(["A", "B"] as const).map((k) => {
                        const s = k === "A" ? a : b;
                        return (
                          <tr key={k} className={v?.winner === k ? "bg-emerald-50/60 dark:bg-emerald-950/20" : ""}>
                            <td className="px-5 py-2 font-semibold sm:px-6">{k}{v?.winner === k && <span className="ms-2"><Badge tone="green">winner</Badge></span>}</td>
                            <td className="px-3 py-2">{k === "A" ? t.subject_a : t.subject_b}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{s.sent}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{pct(s.replied, s.sent)} <span className="text-xs text-zinc-500">({s.replied})</span></td>
                            <td className="px-5 py-2 text-right tabular-nums sm:px-6">{pct(s.positive, s.sent)} <span className="text-xs text-zinc-500">({s.positive})</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="px-5 py-3 text-xs text-zinc-500 sm:px-6">
                  {!v
                    ? `Not enough data yet: needs ${MIN_PER_VARIANT}+ sent per variant (now ${a.sent} / ${b.sent}).`
                    : v.significant
                      ? `Variant ${v.winner} gets clearly more replies (z = ${v.z.toFixed(2)}). Use it as your default subject.`
                      : `No clear difference yet (z = ${v.z.toFixed(2)}). Keep testing or try a bolder change.`}
                </p>
              </section>
            );
          })
        )}

        <section className={cardPad}>
          <SectionTitle>New test</SectionTitle>
          <AbForm />
        </section>
      </main>
    </>
  );
}

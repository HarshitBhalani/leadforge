import Link from "next/link";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { STAGES, STAGE_LABEL, STAGE_TONE, todayLocal, type Stage } from "@/lib/crm";
import { Header } from "@/components/header";
import { StageSelect } from "@/components/stage-select";
import { Badge, EmptyState, ScorePill, card, cardPad } from "@/components/ui";

type Row = {
  id: string; name: string; city: string | null; country_code: string | null; stage: Stage; next_followup: string | null;
  owner_id: string | null; owner_name: string | null; website_score: number | null; marketing_score: number | null;
  stage_changed_at: Date | null; last_activity: Date | null;
};

const ymd = (d: Date | string | null) => (!d ? null : typeof d === "string" ? d.slice(0, 10) : d.toLocaleDateString("en-CA"));

export default async function PipelinePage(props: PageProps<"/pipeline">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const mine = sp.owner === "me";
  const { rows } = await pool.query<Row>(
    `SELECT b.id, b.name, b.city, b.country_code, b.stage, b.next_followup, b.owner_id, u.name AS owner_name,
            b.website_score, b.marketing_score, b.stage_changed_at,
            (SELECT max(created_at) FROM activities a WHERE a.business_id = b.id) AS last_activity
     FROM businesses b LEFT JOIN "user" u ON u.id = b.owner_id
     WHERE b.stage <> 'new' ${mine ? "AND b.owner_id = $1" : ""}
     ORDER BY b.next_followup NULLS LAST, b.stage_changed_at DESC NULLS LAST
     LIMIT 600`,
    mine ? [user.id] : [],
  );
  const today = todayLocal();
  const due = rows.filter((r) => r.next_followup && ymd(r.next_followup)! <= today && r.stage !== "won" && r.stage !== "lost");
  const columns = STAGES.filter((s) => s !== "new");

  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
            <p className="text-sm text-zinc-500">Leads move here once you contact them. Sending from a lead page logs it automatically.</p>
          </div>
          <div className="flex gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
            <Link href="/pipeline" className={`rounded-lg px-3 py-1.5 font-medium ${!mine ? "bg-white shadow-sm dark:bg-zinc-950" : "text-zinc-600 dark:text-zinc-400"}`}>Everyone</Link>
            <Link href="/pipeline?owner=me" className={`rounded-lg px-3 py-1.5 font-medium ${mine ? "bg-white shadow-sm dark:bg-zinc-950" : "text-zinc-600 dark:text-zinc-400"}`}>Mine</Link>
          </div>
        </div>

        <section className={cardPad}>
          <h2 className="mb-3 text-base font-semibold">
            Follow-ups due <span className="ms-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{due.length}</span>
          </h2>
          {due.length === 0 ? (
            <p className="text-sm text-zinc-500">Nothing due today.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {due.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <Link href={`/leads/${r.id}`} className="font-medium hover:text-blue-600">{r.name}</Link>
                  <span className="text-xs text-zinc-500">{[r.city, r.country_code].filter(Boolean).join(", ")}</span>
                  <Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>
                  <span className={`ms-auto text-xs font-medium ${ymd(r.next_followup) === today ? "text-amber-600" : "text-red-600"}`}>
                    {ymd(r.next_followup) === today ? "today" : `overdue since ${ymd(r.next_followup)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {rows.length === 0 ? (
          <EmptyState title="No leads in the pipeline yet">Open a lead and send a message: it appears here as Contacted.</EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            {columns.map((stage) => {
              const items = rows.filter((r) => r.stage === stage);
              return (
                <div key={stage} className={`${card} min-w-0 p-3`}>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge>
                    <span className="text-xs tabular-nums text-zinc-500">{items.length}</span>
                  </div>
                  <ul className="space-y-2">
                    {items.slice(0, 60).map((r) => {
                      const f = ymd(r.next_followup);
                      return (
                        <li key={r.id} className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
                          <div className="flex items-start gap-2">
                            <ScorePill score={Math.max(r.website_score ?? 0, r.marketing_score ?? 0) || null} />
                            <div className="min-w-0">
                              <Link href={`/leads/${r.id}`} className="block truncate text-sm font-medium hover:text-blue-600">{r.name}</Link>
                              <div className="truncate text-xs text-zinc-500">{[r.city, r.country_code].filter(Boolean).join(", ")}</div>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <StageSelect id={r.id} stage={r.stage} compact />
                            <span className={`text-xs ${f && f <= today && stage !== "won" && stage !== "lost" ? "font-medium text-red-600" : "text-zinc-500"}`}>
                              {f ? `↻ ${f.slice(5)}` : ""}
                            </span>
                          </div>
                          {r.owner_name && <div className="mt-1 text-xs text-zinc-400">{r.owner_id === user.id ? "You" : r.owner_name}</div>}
                        </li>
                      );
                    })}
                    {items.length === 0 && <li className="px-1 text-xs text-zinc-400">Empty</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}

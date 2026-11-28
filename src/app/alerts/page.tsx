import Link from "next/link";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { STAGE_LABEL, STAGE_TONE, type Stage } from "@/lib/crm";
import { Header } from "@/components/header";
import { Badge, EmptyState, buttonGhost, cardPad } from "@/components/ui";
import { markAlertSeen, markAllAlertsSeen, runChangeChecksNow } from "./actions";

type Row = { id: number; kind: string; detail: string; seen: boolean; created_at: Date; business_id: string; name: string; city: string | null; stage: Stage };

const KIND: Record<string, { label: string; tone: "red" | "green" | "blue" | "amber" | "violet" }> = {
  site_down: { label: "Site went down", tone: "red" },
  site_back: { label: "Site is back", tone: "green" },
  new_website: { label: "Got a website", tone: "blue" },
  website_changed: { label: "Website moved", tone: "violet" },
  platform_changed: { label: "Platform changed", tone: "amber" },
};

export default async function AlertsPage(props: PageProps<"/alerts">) {
  const user = await requireUser();
  const all = (await props.searchParams).f === "all";
  const [rowsQ, lastQ] = await Promise.all([
    pool.query<Row>(
      `SELECT a.id, a.kind, a.detail, a.seen, a.created_at, b.id AS business_id, b.name, b.city, b.stage
       FROM alerts a JOIN businesses b ON b.id = a.business_id ${all ? "" : "WHERE NOT a.seen"}
       ORDER BY a.created_at DESC LIMIT 300`,
    ),
    pool.query<{ last: Date | null; refreshed: Date | null }>("SELECT (SELECT max(last_change_check) FROM businesses) AS last, (SELECT max(refreshed_at) FROM searches) AS refreshed"),
  ]);
  const last = lastQ.rows[0];
  const fmt = (d: Date | null) => (d ? d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never");

  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Change alerts</h1>
            <p className="text-sm text-zinc-500">
              Websites of pipeline and hot leads are re-checked weekly; a new Overture release is checked daily for businesses that got a website.
              Last website check: {fmt(last.last)} · last data refresh: {fmt(last.refreshed)}.
            </p>
          </div>
          <div className="flex gap-2">
            <form action={runChangeChecksNow}><button className={buttonGhost}>Check now</button></form>
            {!all && rowsQ.rows.length > 0 && <form action={markAllAlertsSeen}><button className={buttonGhost}>Mark all seen</button></form>}
            <Link href={all ? "/alerts" : "/alerts?f=all"} className={buttonGhost}>{all ? "Unseen only" : "Show all"}</Link>
          </div>
        </div>

        {rowsQ.rows.length === 0 ? (
          <EmptyState title={all ? "No alerts yet" : "No new alerts"}>Alerts appear when a lead&apos;s website goes down, comes back, moves, changes platform or appears for the first time.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {rowsQ.rows.map((r) => (
              <li key={r.id} className={`${cardPad} flex flex-wrap items-start gap-3 ${r.seen ? "opacity-60" : ""}`}>
                <Badge tone={KIND[r.kind]?.tone ?? "gray"}>{KIND[r.kind]?.label ?? r.kind}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/leads/${r.business_id}`} className="font-semibold hover:text-blue-600">{r.name}</Link>
                    {r.city && <span className="text-xs text-zinc-500">{r.city}</span>}
                    <Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{r.detail}</p>
                  <p className="mt-1 text-xs text-zinc-500">{fmt(r.created_at)}</p>
                </div>
                {!r.seen && (
                  <form action={markAlertSeen}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className={`${buttonGhost} text-xs`}>Seen</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}

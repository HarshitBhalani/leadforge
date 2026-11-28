import Link from "next/link";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { money } from "@/lib/crm";
import { getNiche } from "@/lib/niches";
import { countryProfile } from "@/lib/countries";
import { Header } from "@/components/header";
import { EmptyState, StatCard, card, cardPad } from "@/components/ui";

const RANGES = { "30": "Last 30 days", "90": "Last 90 days", "365": "Last 12 months", all: "All time" } as const;
type RangeKey = keyof typeof RANGES;

type Funnel = { contacted: number; replied: number; meeting: number; proposal: number; won: number };
type Money = { currency: string; cents: number };
type Group = { key: string; contacted: number; replied: number; won: number };

/** Series colour (one series, so one hue), light + dark steps from the reference palette. */
const BAR = "bg-[#257de0] dark:bg-[#338ced]";

function pct(a: number, b: number) {
  return b ? `${Math.round((a / b) * 100)}%` : "–";
}

function moneyList(items: Money[]) {
  return items.length ? items.map((m) => money(m.cents, m.currency)).join(" · ") : "–";
}

export default async function RevenuePage(props: PageProps<"/revenue">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const range: RangeKey = typeof sp.range === "string" && sp.range in RANGES ? (sp.range as RangeKey) : "90";
  const since = range === "all" ? null : `now() - interval '${Number(range)} days'`;
  const contactedSince = since ? `AND b.first_contacted_at >= ${since}` : "";
  const wonSince = since ? `AND d.won_at >= ${since}` : "";

  const [funnelQ, revQ, monthsQ, nicheQ, countryQ, nicheRevQ, countryRevQ, serviceQ, cycleQ] = await Promise.all([
    pool.query<Funnel>(
      `SELECT count(*) FILTER (WHERE furthest_stage >= 1)::int AS contacted, count(*) FILTER (WHERE furthest_stage >= 2)::int AS replied,
              count(*) FILTER (WHERE furthest_stage >= 3)::int AS meeting, count(*) FILTER (WHERE furthest_stage >= 4)::int AS proposal,
              count(*) FILTER (WHERE furthest_stage >= 5)::int AS won
       FROM businesses b WHERE b.first_contacted_at IS NOT NULL ${contactedSince}`,
    ),
    pool.query<Money>(`SELECT currency, sum(amount_cents)::int AS cents FROM deals d WHERE true ${wonSince} GROUP BY currency ORDER BY cents DESC`),
    pool.query<{ month: string; currency: string; cents: number }>(
      `SELECT to_char(date_trunc('month', won_at), 'YYYY-MM') AS month, currency, sum(amount_cents)::int AS cents
       FROM deals WHERE won_at >= date_trunc('month', now()) - interval '11 months' GROUP BY 1, 2 ORDER BY 1`,
    ),
    pool.query<Group>(
      `SELECT s.niche AS key, count(*) FILTER (WHERE b.furthest_stage >= 1)::int AS contacted,
              count(*) FILTER (WHERE b.furthest_stage >= 2)::int AS replied, count(*) FILTER (WHERE b.furthest_stage >= 5)::int AS won
       FROM businesses b JOIN searches s ON s.id = b.search_id WHERE b.first_contacted_at IS NOT NULL ${contactedSince}
       GROUP BY 1 ORDER BY contacted DESC`,
    ),
    pool.query<Group>(
      `SELECT coalesce(b.country_code, '??') AS key, count(*) FILTER (WHERE b.furthest_stage >= 1)::int AS contacted,
              count(*) FILTER (WHERE b.furthest_stage >= 2)::int AS replied, count(*) FILTER (WHERE b.furthest_stage >= 5)::int AS won
       FROM businesses b WHERE b.first_contacted_at IS NOT NULL ${contactedSince} GROUP BY 1 ORDER BY contacted DESC`,
    ),
    pool.query<{ key: string } & Money>(
      `SELECT s.niche AS key, d.currency, sum(d.amount_cents)::int AS cents FROM deals d
       JOIN businesses b ON b.id = d.business_id JOIN searches s ON s.id = b.search_id WHERE true ${wonSince} GROUP BY 1, 2`,
    ),
    pool.query<{ key: string } & Money>(
      `SELECT coalesce(b.country_code, '??') AS key, d.currency, sum(d.amount_cents)::int AS cents FROM deals d
       JOIN businesses b ON b.id = d.business_id WHERE true ${wonSince} GROUP BY 1, 2`,
    ),
    pool.query<{ service: string; deals: number } & Money>(
      `SELECT service, currency, count(*)::int AS deals, sum(amount_cents)::int AS cents FROM deals d WHERE true ${wonSince} GROUP BY 1, 2 ORDER BY 1`,
    ),
    pool.query<{ days: number | null }>(
      `SELECT round(avg(extract(epoch FROM d.won_at - b.first_contacted_at) / 86400))::int AS days
       FROM deals d JOIN businesses b ON b.id = d.business_id WHERE b.first_contacted_at IS NOT NULL ${wonSince}`,
    ),
  ]);

  const f = funnelQ.rows[0];
  const steps: { label: string; n: number }[] = [
    { label: "Contacted", n: f.contacted },
    { label: "Replied", n: f.replied },
    { label: "Meeting", n: f.meeting },
    { label: "Proposal sent", n: f.proposal },
    { label: "Won", n: f.won },
  ];
  const revBy = (rows: ({ key: string } & Money)[]) => {
    const m = new Map<string, Money[]>();
    for (const r of rows) m.set(r.key, [...(m.get(r.key) ?? []), { currency: r.currency, cents: r.cents }]);
    return m;
  };
  const nicheRev = revBy(nicheRevQ.rows);
  const countryRev = revBy(countryRevQ.rows);

  // Monthly revenue chart: the currency with the most revenue (others are listed under it).
  const mainCurrency = revQ.rows[0]?.currency ?? null;
  const monthRows: { key: string; cents: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - i);
    const key = d.toISOString().slice(0, 7);
    monthRows.push({ key, cents: monthsQ.rows.find((r) => r.month === key && r.currency === mainCurrency)?.cents ?? 0 });
  }
  const maxMonth = Math.max(1, ...monthRows.map((m) => m.cents));

  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Revenue &amp; performance</h1>
            <p className="text-sm text-zinc-500">Leads counted by first contact date, deals by win date. Amounts stay in their own currency.</p>
          </div>
          <nav className="flex gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
            {(Object.keys(RANGES) as RangeKey[]).map((k) => (
              <Link key={k} href={`/revenue?range=${k}`} className={`rounded-lg px-3 py-1.5 font-medium ${range === k ? "bg-white shadow-sm dark:bg-zinc-950" : "text-zinc-600 dark:text-zinc-400"}`}>
                {RANGES[k]}
              </Link>
            ))}
          </nav>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Leads contacted" value={f.contacted} />
          <StatCard label="Reply rate" value={pct(f.replied, f.contacted)} hint={`${f.replied} replied`} tone="blue" />
          <StatCard label="Deals won" value={f.won} hint={`win rate ${pct(f.won, f.contacted)}`} tone="blue" />
          <StatCard label="Revenue" value={<span className="text-lg">{moneyList(revQ.rows)}</span>} />
          <StatCard label="Days to close" value={cycleQ.rows[0]?.days ?? "–"} hint="first contact → won, average" />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardPad}>
            <h2 className="mb-1 text-base font-semibold">Funnel</h2>
            <p className="mb-4 text-xs text-zinc-500">Furthest stage each contacted lead reached. Percent = share of the step above.</p>
            {f.contacted === 0 ? (
              <EmptyState title="No contacted leads in this period">Send a message from a lead page to start the funnel.</EmptyState>
            ) : (
              <ul className="space-y-3" aria-label="Funnel: contacted to won">
                {steps.map((s, i) => (
                  <li key={s.label} className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-3 text-sm">
                    <span className="text-zinc-600 dark:text-zinc-400">{s.label}</span>
                    <div className="group relative h-6">
                      <div className={`h-full rounded-e ${BAR}`} style={{ width: `${Math.max(1.5, (s.n / f.contacted) * 100)}%` }} />
                      <div className="pointer-events-none invisible absolute -top-9 start-0 z-10 whitespace-nowrap rounded-lg bg-zinc-900 px-2 py-1 text-xs text-white shadow group-hover:visible dark:bg-zinc-100 dark:text-zinc-900">
                        {s.label}: {s.n} ({pct(s.n, f.contacted)} of contacted)
                      </div>
                    </div>
                    <span className="text-right tabular-nums">
                      <b>{s.n}</b> <span className="text-xs text-zinc-500">{i ? pct(s.n, steps[i - 1].n) : ""}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={cardPad}>
            <h2 className="mb-1 text-base font-semibold">Revenue by month{mainCurrency ? ` (${mainCurrency})` : ""}</h2>
            <p className="mb-4 text-xs text-zinc-500">
              Last 12 months.{revQ.rows.length > 1 ? ` Other currencies: ${revQ.rows.slice(1).map((r) => money(r.cents, r.currency)).join(", ")}.` : ""}
            </p>
            {!mainCurrency ? (
              <EmptyState title="No deals yet">Mark a proposal as accepted to record a deal.</EmptyState>
            ) : (
              <div className="flex h-48 items-end gap-1.5 border-b border-zinc-200 dark:border-zinc-800" role="img" aria-label={`Monthly revenue in ${mainCurrency}`}>
                {monthRows.map((m) => (
                  <div key={m.key} className="group relative flex h-full flex-1 flex-col justify-end">
                    {m.cents > 0 && <div className={`rounded-t ${BAR}`} style={{ height: `${(m.cents / maxMonth) * 100}%` }} />}
                    <div className="pointer-events-none invisible absolute bottom-full start-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg bg-zinc-900 px-2 py-1 text-xs text-white shadow group-hover:visible dark:bg-zinc-100 dark:text-zinc-900">
                      {m.key}: {money(m.cents, mainCurrency)}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {mainCurrency && (
              <div className="mt-1 flex gap-1.5 text-xs text-zinc-500">
                {monthRows.map((m) => <span key={m.key} className="flex-1 text-center">{m.key.slice(5)}</span>)}
              </div>
            )}
          </section>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <BreakdownTable title="By niche" rows={nicheQ.rows} label={(k) => getNiche(k)?.label ?? k} revenue={nicheRev} />
          <BreakdownTable title="By country" rows={countryQ.rows} label={(k) => countryProfile(k).name === "Other" ? k : countryProfile(k).name} revenue={countryRev} />
        </div>

        <section className={card}>
          <h2 className="px-5 pt-5 text-base font-semibold sm:px-6">By service</h2>
          {serviceQ.rows.length === 0 ? (
            <div className="p-6"><EmptyState title="No deals yet" /></div>
          ) : (
            <table className="mt-3 w-full text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
                <tr><th className="px-5 py-2 sm:px-6">Service</th><th className="px-4 py-2 text-right">Deals</th><th className="px-5 py-2 text-right sm:px-6">Revenue</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {serviceQ.rows.map((r) => (
                  <tr key={r.service + r.currency}>
                    <td className="px-5 py-2 capitalize sm:px-6">{r.service}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.deals}</td>
                    <td className="px-5 py-2 text-right tabular-nums sm:px-6">{money(r.cents, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}

function BreakdownTable({ title, rows, label, revenue }: { title: string; rows: Group[]; label: (k: string) => string; revenue: Map<string, Money[]> }) {
  return (
    <section className={card}>
      <h2 className="px-5 pt-5 text-base font-semibold sm:px-6">{title}</h2>
      {rows.length === 0 ? (
        <div className="p-6"><EmptyState title="No contacted leads in this period" /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-3 w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
              <tr>
                <th className="px-5 py-2 sm:px-6">{title.replace("By ", "")}</th>
                <th className="px-3 py-2 text-right">Contacted</th>
                <th className="px-3 py-2 text-right">Reply rate</th>
                <th className="px-3 py-2 text-right">Won</th>
                <th className="px-5 py-2 text-right sm:px-6">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="px-5 py-2 sm:px-6">{label(r.key)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.contacted}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(r.replied, r.contacted)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.won}</td>
                  <td className="px-5 py-2 text-right text-xs tabular-nums sm:px-6">{moneyList(revenue.get(r.key) ?? [])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

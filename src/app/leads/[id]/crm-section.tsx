import { pool } from "@/lib/db";
import { money, STAGE_LABEL, STAGE_TONE, todayLocal, type Stage } from "@/lib/crm";
import { StageSelect } from "@/components/stage-select";
import { Badge, EmptyState, SectionTitle, button, buttonGhost, cardPad, input, link } from "@/components/ui";
import { addLeadToDnc, addNote, claimLead, createProposal, logContact, setFollowup, setProposalStatus } from "../crm-actions";

type Lead = {
  id: string; stage: Stage; owner_id: string | null; next_followup: Date | string | null; country_code: string | null;
  lost_reason: string | null; first_contacted_at: Date | null;
};
type Activity = { id: number; kind: string; channel: string | null; body: string | null; created_at: Date; user_name: string | null };
type Proposal = {
  id: string; title: string; lang: string; currency: string; price_cents: number; discount_cents: number; status: string;
  pdf_status: string; pdf_error: string | null; valid_until: string; created_at: Date;
};
type Pkg = { id: number; name: string; price_cents: number; currency: string; service: string };

const ymd = (d: Date | string | null) => (!d ? "" : typeof d === "string" ? d.slice(0, 10) : d.toLocaleDateString("en-CA"));
const when = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
const KIND_LABEL: Record<string, string> = { stage: "Stage", note: "Note", contacted: "Contacted", followup: "Follow-up", proposal: "Proposal", deal: "Deal", dnc: "Do not contact" };

export async function CrmSection({ lead, userId, blocked }: { lead: Lead; userId: string; blocked: boolean }) {
  const [actQ, propQ, pkgQ, ownerQ] = await Promise.all([
    pool.query<Activity>(
      `SELECT a.id, a.kind, a.channel, a.body, a.created_at, u.name AS user_name
       FROM activities a LEFT JOIN "user" u ON u.id = a.user_id WHERE a.business_id = $1 ORDER BY a.created_at DESC LIMIT 50`,
      [lead.id],
    ),
    pool.query<Proposal>(
      "SELECT id, title, lang, currency, price_cents, discount_cents, status, pdf_status, pdf_error, valid_until, created_at FROM proposals WHERE business_id = $1 ORDER BY created_at DESC",
      [lead.id],
    ),
    pool.query<Pkg>("SELECT id, name, price_cents, currency, service FROM packages WHERE active ORDER BY service, price_cents"),
    pool.query<{ name: string }>('SELECT name FROM "user" WHERE id = $1', [lead.owner_id]),
  ]);
  const today = todayLocal();
  const due = lead.next_followup ? ymd(lead.next_followup) : null;
  const overdue = !!due && due <= today && lead.stage !== "won" && lead.stage !== "lost";

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className={`${cardPad} lg:col-span-2`}>
        <SectionTitle action={<StageSelect id={lead.id} stage={lead.stage} />}>Pipeline</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Stage</div>
            <Badge tone={STAGE_TONE[lead.stage]}>{STAGE_LABEL[lead.stage]}</Badge>
            {lead.stage === "lost" && lead.lost_reason && <div className="mt-1 text-xs text-zinc-500">{lead.lost_reason}</div>}
          </div>
          <div>
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Owner</div>
            <form action={claimLead} className="flex items-center gap-2 text-sm">
              <input type="hidden" name="id" value={lead.id} />
              {lead.owner_id ? (
                <>
                  <span>{lead.owner_id === userId ? "You" : ownerQ.rows[0]?.name ?? "Partner"}</span>
                  {lead.owner_id === userId && <input type="hidden" name="release" value="1" />}
                  <button className={`${buttonGhost} text-xs`}>{lead.owner_id === userId ? "Release" : "Take over"}</button>
                </>
              ) : (
                <button className={`${buttonGhost} text-xs`}>Assign to me</button>
              )}
            </form>
          </div>
          <div>
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Next follow-up</div>
            <form action={setFollowup} className="flex items-center gap-2">
              <input type="hidden" name="id" value={lead.id} />
              <input key={due ?? "none"} type="date" name="date" defaultValue={due ?? ""} className={`${input} py-1 ${overdue ? "border-red-400 text-red-700" : ""}`} />
              <button className={`${buttonGhost} text-xs`}>Save</button>
            </form>
            {overdue && <div className="mt-1 text-xs font-medium text-red-600">Due {due === today ? "today" : `since ${due}`}</div>}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <span className="text-xs text-zinc-500">Log a contact:</span>
          {(["whatsapp", "email", "call", "instagram", "linkedin"] as const).map((c) => (
            <form key={c} action={logContact}>
              <input type="hidden" name="id" value={lead.id} />
              <input type="hidden" name="channel" value={c} />
              <button className={`${buttonGhost} text-xs capitalize`} disabled={blocked}>{c}</button>
            </form>
          ))}
          {!blocked && (
            <form action={addLeadToDnc} className="ms-auto">
              <input type="hidden" name="id" value={lead.id} />
              <button className={`${buttonGhost} text-xs text-red-600 dark:text-red-400`} title="Adds their phone, email and domain to the do-not-contact list">
                Do not contact
              </button>
            </form>
          )}
        </div>

        <form action={addNote} className="mt-4 flex gap-2">
          <input type="hidden" name="id" value={lead.id} />
          <input name="body" required maxLength={2000} placeholder="Add a note (what they said, budget, next step...)" className={input} />
          <button className={button}>Add</button>
        </form>

        <ol className="mt-4 space-y-3">
          {actQ.rows.length === 0 && <li className="text-sm text-zinc-500">No activity yet. Sending a message logs it automatically.</li>}
          {actQ.rows.map((a) => (
            <li key={a.id} className="flex gap-3 text-sm">
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-500" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{KIND_LABEL[a.kind] ?? a.kind}</span>
                  {a.channel && <Badge>{a.channel}</Badge>}
                  <span className="text-xs text-zinc-500">{when(a.created_at)}{a.user_name ? ` · ${a.user_name}` : ""}</span>
                </div>
                {a.body && <p className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{a.body}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className={cardPad}>
        <SectionTitle>Proposals</SectionTitle>
        {propQ.rows.length > 0 && (
          <ul className="mb-4 space-y-3">
            {propQ.rows.map((p) => (
              <li key={p.id} className="rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{p.title}</div>
                    <div className="text-xs text-zinc-500">{when(p.created_at)} · valid to {ymd(p.valid_until)} · {p.lang.toUpperCase()}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold tabular-nums">{money(p.price_cents - p.discount_cents, p.currency)}</div>
                    <Badge tone={p.status === "accepted" ? "green" : p.status === "declined" ? "red" : p.status === "sent" ? "blue" : "gray"}>{p.status}</Badge>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.pdf_status === "done" ? (
                    <a className={`${buttonGhost} text-xs`} href={`/api/proposals/${p.id}/pdf`} target="_blank" rel="noopener noreferrer">Open PDF</a>
                  ) : p.pdf_status === "failed" ? (
                    <span className="text-xs text-red-600">PDF failed: {p.pdf_error}</span>
                  ) : (
                    <span className="text-xs text-blue-600">Making PDF...</span>
                  )}
                  {p.status === "draft" && (
                    <form action={setProposalStatus}>
                      <input type="hidden" name="proposal_id" value={p.id} />
                      <input type="hidden" name="status" value="sent" />
                      <button className={`${buttonGhost} text-xs`}>Mark sent</button>
                    </form>
                  )}
                  {(p.status === "draft" || p.status === "sent") && (
                    <>
                      <form action={setProposalStatus}>
                        <input type="hidden" name="proposal_id" value={p.id} />
                        <input type="hidden" name="status" value="accepted" />
                        <button className={`${buttonGhost} text-xs text-emerald-700 dark:text-emerald-400`}>Accepted (won)</button>
                      </form>
                      <form action={setProposalStatus}>
                        <input type="hidden" name="proposal_id" value={p.id} />
                        <input type="hidden" name="status" value="declined" />
                        <button className={`${buttonGhost} text-xs`}>Declined</button>
                      </form>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {pkgQ.rows.length === 0 ? (
          <EmptyState title="No packages yet">
            Add your prices in <a className={link} href="/settings/packages">Settings → Packages</a> first.
          </EmptyState>
        ) : (
          <form action={createProposal} className="space-y-3">
            <input type="hidden" name="id" value={lead.id} />
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-zinc-500">Package</span>
              <select name="package_id" className={input}>
                {pkgQ.rows.map((k) => (
                  <option key={k.id} value={k.id}>{k.name} · {money(k.price_cents, k.currency)}</option>
                ))}
              </select>
            </label>
            <div className="flex gap-3">
              <label className="block flex-1 text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-500">Discount</span>
                <input name="discount" type="number" min={0} step="0.01" defaultValue={0} className={input} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-500">Language</span>
                <select name="lang" className={input} defaultValue="en">
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </label>
            </div>
            <button className={`${button} w-full`}>Create proposal PDF</button>
            <p className="text-xs text-zinc-500">Uses the package price and the audit findings. Valid for 14 days.</p>
          </form>
        )}
      </section>
    </div>
  );
}

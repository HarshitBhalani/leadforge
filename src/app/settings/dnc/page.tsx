import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Header } from "@/components/header";
import { Badge, EmptyState, SectionTitle, buttonGhost, cardPad } from "@/components/ui";
import { SettingsNav } from "../settings-nav";
import { removeDnc } from "../../leads/crm-actions";

type Row = { id: number; kind: string; value: string; reason: string | null; created_at: Date };

export default async function DncPage() {
  const user = await requireUser();
  const { rows } = await pool.query<Row>("SELECT id, kind, value, reason, created_at FROM dnc ORDER BY created_at DESC LIMIT 1000");
  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <SettingsNav active="dnc" />
        <section className={cardPad}>
          <SectionTitle>Do-not-contact list</SectionTitle>
          <p className="-mt-2 mb-4 text-sm text-zinc-500">
            Leads matching any of these show a red warning and their send buttons are disabled. Add entries from a lead page with the
            Do not contact button.
          </p>
          {rows.length === 0 ? (
            <EmptyState title="Nobody on the list yet" />
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rows.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                  <Badge>{r.kind}</Badge>
                  <span className="flex-1 truncate" dir="ltr">{r.value}</span>
                  <span className="hidden text-xs text-zinc-500 sm:inline">{r.reason}</span>
                  <span className="text-xs text-zinc-400">{r.created_at.toLocaleDateString("en-GB")}</span>
                  <form action={removeDnc}>
                    <input type="hidden" name="dnc_id" value={r.id} />
                    <button className={`${buttonGhost} text-xs`}>Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}

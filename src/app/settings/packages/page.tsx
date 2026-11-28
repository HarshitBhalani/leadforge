import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { money } from "@/lib/crm";
import { Header } from "@/components/header";
import { Badge, EmptyState, SectionTitle, buttonGhost, cardPad } from "@/components/ui";
import { SettingsNav } from "../settings-nav";
import { PackageForm } from "./package-form";
import { togglePackage } from "../package-actions";

type Pkg = {
  id: number; name: string; service: string; price_cents: number; currency: string; description: string;
  deliverables: string[]; timeline_days: number; active: boolean;
};

export default async function PackagesPage() {
  const user = await requireUser();
  const { rows } = await pool.query<Pkg>("SELECT * FROM packages ORDER BY active DESC, service, price_cents");
  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <SettingsNav active="packages" />
        <section className={cardPad}>
          <SectionTitle>Your packages</SectionTitle>
          <p className="-mt-2 mb-4 text-sm text-zinc-500">Proposals take their price and deliverables from here. Shared by both of you.</p>
          {rows.length === 0 ? (
            <EmptyState title="No packages yet">Add your first one below, e.g. Website Starter, Website Pro, Google Ads Setup.</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {rows.map((p) => (
                <div key={p.id} className={`rounded-xl border p-4 ${p.active ? "border-zinc-200 dark:border-zinc-800" : "border-dashed border-zinc-300 opacity-60 dark:border-zinc-700"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-zinc-500">{p.description}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold tabular-nums">{money(p.price_cents, p.currency)}</div>
                      <div className="text-xs text-zinc-500">{p.timeline_days} days</div>
                    </div>
                  </div>
                  <ul className="mt-2 list-disc space-y-0.5 ps-5 text-sm text-zinc-700 dark:text-zinc-300">
                    {p.deliverables.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center justify-between">
                    <Badge tone={p.service === "website" ? "blue" : "amber"}>{p.service}</Badge>
                    <form action={togglePackage}>
                      <input type="hidden" name="id" value={p.id} />
                      <button className={`${buttonGhost} text-xs`}>{p.active ? "Archive" : "Restore"}</button>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className={cardPad}>
          <SectionTitle>Add a package</SectionTitle>
          <PackageForm />
        </section>
      </main>
    </>
  );
}

import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import type { Sender } from "@/lib/outreach";
import { Header } from "@/components/header";
import { cardPad } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { SettingsNav } from "./settings-nav";

export default async function SettingsPage() {
  const user = await requireUser();
  const { rows } = await pool.query<Sender>("SELECT * FROM sender_settings WHERE user_id = $1", [user.id]);
  const s = rows[0] ?? { sender_name: user.name ?? "", agency_name: "", email: "", phone: "", website: "", postal_address: "", portfolio_url: "", sender_title: "", meta_proof: "" };
  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <SettingsNav active="profile" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Sender profile</h1>
          <p className="mt-1 text-sm text-zinc-500">Used in every outreach draft and on mockups. Each user has their own.</p>
        </div>
        <section className={cardPad}>
          <SettingsForm initial={s} />
        </section>
      </main>
    </>
  );
}

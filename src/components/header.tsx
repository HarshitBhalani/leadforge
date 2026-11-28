import Link from "next/link";
import { pool } from "@/lib/db";
import { SignOutButton } from "./sign-out-button";

const navClass =
  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

function Count({ n, tone }: { n: number; tone: "blue" | "red" }) {
  if (!n) return null;
  return (
    <span className={`rounded-full px-1.5 text-xs font-semibold tabular-nums text-white ${tone === "red" ? "bg-red-600" : "bg-blue-600"}`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

export async function Header({ email }: { email: string }) {
  const { rows } = await pool.query<{ replies: number; alerts: number }>(
    `SELECT (SELECT count(*)::int FROM email_events WHERE direction = 'in' AND NOT handled AND category IN ('interested', 'meeting', 'other')) AS replies,
            (SELECT count(*)::int FROM alerts WHERE NOT seen) AS alerts`,
  );
  const c = rows[0];
  const items: { href: string; label: string; count?: number; tone?: "blue" | "red" }[] = [
    { href: "/", label: "Searches" },
    { href: "/pipeline", label: "Pipeline" },
    { href: "/inbox", label: "Inbox", count: c.replies, tone: "blue" },
    { href: "/alerts", label: "Alerts", count: c.alerts, tone: "red" },
    { href: "/revenue", label: "Revenue" },
    { href: "/experiments", label: "A/B tests" },
    { href: "/settings", label: "Settings" },
  ];
  return (
    <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/85">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <span className="inline-flex size-7 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">L</span>
          LeadForge
        </Link>
        <div className="flex items-center gap-3 text-sm text-zinc-500 md:order-last">
          <span className="hidden lg:inline">{email}</span>
          <SignOutButton />
        </div>
        {/* Scrolls sideways on phones instead of hiding. */}
        <nav className="-mx-1 flex w-full items-center gap-1 overflow-x-auto text-sm md:mx-0 md:w-auto md:flex-1">
          {items.map((i) => (
            <Link key={i.href} href={i.href} className={navClass}>
              {i.label}
              {i.count != null && i.tone && <Count n={i.count} tone={i.tone} />}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { scoreBand, type Severity } from "@/lib/scoring";

// ---- class helpers ---------------------------------------------------------------------------
export const card = "rounded-2xl border border-zinc-200/80 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900";
export const cardPad = `${card} p-5 sm:p-6`;
export const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";
export const button =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-500/25 disabled:cursor-not-allowed disabled:opacity-50";
export const buttonGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 shadow-sm transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800";
export const link = "font-medium text-blue-600 hover:underline dark:text-blue-400";

// ---- badges ------------------------------------------------------------------------------------
const tones = {
  gray: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700",
  blue: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-900",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900",
  amber: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900",
  red: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-900",
  violet: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-900",
};
export type Tone = keyof typeof tones;

export function Badge({ tone = "gray", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Tone = status === "done" ? "green" : status === "failed" ? "red" : status === "running" ? "blue" : "gray";
  return (
    <Badge tone={tone}>
      {status === "running" && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
      {status}
    </Badge>
  );
}

export function WebsiteBadge({ status, reachability }: { status: string; reachability?: string | null }) {
  if (status === "none") return <Badge tone="red">No website</Badge>;
  if (status === "social_only") return <Badge tone="amber">Social page only</Badge>;
  const broken: Record<string, string> = {
    down: "Site down", dns_error: "Domain dead", timeout: "Not responding", parked: "Parked domain",
    ssl_error: "SSL error", invalid_url: "Bad URL",
  };
  if (reachability && broken[reachability]) return <Badge tone="red">{broken[reachability]}</Badge>;
  if (reachability === "blocked") return <Badge tone="gray" title="Bot protection blocked the check">Unverified</Badge>;
  return <Badge tone="green">Has website</Badge>;
}

const severityTone: Record<Severity, Tone> = { high: "red", medium: "amber", low: "gray" };
export function IssueChip({ severity, children }: { severity: Severity; children: ReactNode }) {
  return <Badge tone={severityTone[severity]}>{children}</Badge>;
}

// ---- score -------------------------------------------------------------------------------------
export function ScorePill({ score, size = "md" }: { score: number | null; size?: "md" | "lg" }) {
  const band = scoreBand(score);
  const color =
    band.tone === "red"
      ? "bg-red-600 text-white"
      : band.tone === "amber"
        ? "bg-amber-400 text-amber-950"
        : "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200";
  const dims = size === "lg" ? "h-14 w-14 text-xl" : "h-9 w-9 text-sm";
  return (
    <span title={`${band.label} lead`} className={`inline-flex shrink-0 items-center justify-center rounded-xl font-bold tabular-nums ${dims} ${color}`}>
      {score ?? "–"}
    </span>
  );
}

export function ScoreBar({ value, max = 100, tone = "blue" }: { value: number; max?: number; tone?: "blue" | "green" | "amber" | "red" }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const bg = { blue: "bg-blue-600", green: "bg-emerald-500", amber: "bg-amber-400", red: "bg-red-500" }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
      <div className={`h-full rounded-full ${bg} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

// ---- layout pieces -----------------------------------------------------------------------------
export function StatCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "red" | "amber" | "blue" }) {
  const accent = tone === "red" ? "text-red-600 dark:text-red-400" : tone === "amber" ? "text-amber-600 dark:text-amber-400" : tone === "blue" ? "text-blue-600 dark:text-blue-400" : "";
  return (
    <div className={`${card} p-4`}>
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${accent}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

export function Tabs({ items }: { items: { href: string; label: string; count?: number; active: boolean }[] }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            t.active
              ? "border-blue-600 text-blue-700 dark:text-blue-400"
              : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          {t.label}
          {t.count != null && (
            <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${t.active ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"}`}>
              {t.count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 px-6 py-10 text-center dark:border-zinc-700">
      <p className="font-medium text-zinc-700 dark:text-zinc-300">{title}</p>
      {children && <div className="mt-1 text-sm text-zinc-500">{children}</div>}
    </div>
  );
}

export function Check({ ok, label, detail }: { ok: boolean | null; label: string; detail?: ReactNode }) {
  const icon = ok == null ? "–" : ok ? "✓" : "✕";
  const color = ok == null ? "bg-zinc-100 text-zinc-500 dark:bg-zinc-800" : ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300";
  return (
    <div className="flex items-start gap-3 py-2">
      <span className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${color}`}>{icon}</span>
      <div className="min-w-0">
        <div className="text-sm text-zinc-800 dark:text-zinc-200">{label}</div>
        {detail && <div className="truncate text-xs text-zinc-500">{detail}</div>}
      </div>
    </div>
  );
}

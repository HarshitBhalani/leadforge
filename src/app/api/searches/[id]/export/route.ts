import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { pool, audit } from "@/lib/db";
import { leadQuery, parseLeadFilters } from "@/lib/leads";
import type { Issue } from "@/lib/scoring";

/** Quote a CSV cell and neutralise spreadsheet formulas (=, +, -, @ at the start). */
function cell(v: unknown): string {
  let s = v == null ? "" : Array.isArray(v) ? v.join(" ") : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const COLS = [
  "name", "website_score", "marketing_score", "website_status", "site_check", "issues", "category", "phone", "email",
  "website", "socials", "address", "city", "region", "postcode", "country_code", "is_chain", "tech", "lat", "lng", "sources",
] as const;

export async function GET(request: Request, ctx: RouteContext<"/api/searches/[id]/export">) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !session.user.twoFactorEnabled) return new Response("Unauthorized", { status: 401 });

  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  const f = parseLeadFilters(Object.fromEntries(new URL(request.url).searchParams));
  const q = leadQuery(id, f);

  const { rows } = await pool.query<Record<string, unknown> & { issues: Issue[] | null; tech: { name: string }[] | null }>(
    `SELECT b.name, b.website_score, b.marketing_score, b.website_status, a.reachability AS site_check, a.issues,
            b.category, b.phone, b.email, b.website, b.socials, b.address, b.city, b.region, b.postcode, b.country_code,
            b.is_chain, a.tech, b.lat, b.lng, b.sources
     FROM businesses b LEFT JOIN audits a ON a.business_id = b.id
     WHERE ${q.where} ORDER BY ${q.order}`,
    q.values,
  );
  await audit(session.user.id, "search.export", { id, tab: f.tab, rows: rows.length });

  const lines = rows.map((r) =>
    COLS.map((c) => {
      if (c === "issues") return cell((r.issues ?? []).filter((i) => i.points > 0).map((i) => i.label).join("; "));
      if (c === "tech") return cell((r.tech ?? []).map((t) => t.name).join(", "));
      return cell(r[c]);
    }).join(","),
  );
  const csv = [COLS.join(","), ...lines].join("\r\n");

  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${id.slice(0, 8)}-${f.tab}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

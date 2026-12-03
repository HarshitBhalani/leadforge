import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/db";
import { metaSheetCsv } from "@/lib/meta-sheet";

export async function GET(_request: Request, ctx: RouteContext<"/api/searches/[id]/meta-export">) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !session.user.twoFactorEnabled) return new Response("Unauthorized", { status: 401 });

  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });

  const csv = await metaSheetCsv(id, session.user.id);
  await audit(session.user.id, "search.meta_export", { id, rows: csv.rows });

  return new Response("﻿" + csv.text, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="meta-leads-${id.slice(0, 8)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

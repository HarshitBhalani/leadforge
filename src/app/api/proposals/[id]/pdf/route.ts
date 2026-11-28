import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";

/** Serves a proposal PDF to signed-in users only. */
export async function GET(_request: Request, ctx: RouteContext<"/api/proposals/[id]/pdf">) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !session.user.twoFactorEnabled) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  try {
    const file = await readFile(join(process.cwd(), "data", "proposals", `${id}.pdf`));
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="proposal-${id.slice(0, 8)}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";

/** Serves a lead's mockup PNG to signed-in users only. ?v=m for the mobile version. */
export async function GET(request: Request, ctx: RouteContext<"/api/leads/[id]/mockup">) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !session.user.twoFactorEnabled) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  const mobile = new URL(request.url).searchParams.get("v") === "m";
  const download = new URL(request.url).searchParams.get("download") === "1";
  try {
    const file = await readFile(join(process.cwd(), "data", "mockups", `${id}${mobile ? "-m" : ""}.png`));
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, no-store",
        ...(download ? { "Content-Disposition": `attachment; filename="mockup-${id.slice(0, 8)}${mobile ? "-mobile" : ""}.png"` } : {}),
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

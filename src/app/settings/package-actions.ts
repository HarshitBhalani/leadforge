"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CURRENCIES } from "@/lib/crm";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  service: z.enum(["website", "marketing"]),
  price: z.coerce.number().min(0).max(1_000_000),
  currency: z.enum(CURRENCIES),
  description: z.string().trim().max(300),
  deliverables: z.string().trim().max(2000),
  timeline_days: z.coerce.number().int().min(1).max(365),
});

export type PackageState = { ok?: boolean; error?: string };

export async function savePackage(_prev: PackageState, formData: FormData): Promise<PackageState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: `${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}` };
  const v = parsed.data;
  const deliverables = v.deliverables
    .split("\n")
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 20);
  if (!deliverables.length) return { error: "Add at least one deliverable (one per line)." };
  await pool.query(
    `INSERT INTO packages (name, service, price_cents, currency, description, deliverables, timeline_days)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [v.name, v.service, Math.round(v.price * 100), v.currency, v.description, deliverables, v.timeline_days],
  );
  await audit(user.id, "package.create", { name: v.name });
  revalidatePath("/settings/packages");
  return { ok: true };
}

export async function togglePackage(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = z.coerce.number().int().positive().parse(formData.get("id"));
  await pool.query("UPDATE packages SET active = NOT active WHERE id = $1", [id]);
  await audit(user.id, "package.toggle", { id });
  revalidatePath("/settings/packages");
}

"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  subject_a: z.string().trim().min(3).max(150),
  subject_b: z.string().trim().min(3).max(150),
});

export type AbState = { ok?: boolean; error?: string };

export async function createAbTest(_prev: AbState, formData: FormData): Promise<AbState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: `${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}` };
  const v = parsed.data;
  if (v.subject_a.toLowerCase() === v.subject_b.toLowerCase()) return { error: "Subjects A and B must be different." };
  await pool.query("INSERT INTO ab_tests (name, subject_a, subject_b, created_by) VALUES ($1, $2, $3, $4)", [v.name, v.subject_a, v.subject_b, user.id]);
  await audit(user.id, "abtest.create", { name: v.name });
  revalidatePath("/experiments");
  return { ok: true };
}

export async function toggleAbTest(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = z.coerce.number().int().positive().parse(formData.get("id"));
  await pool.query("UPDATE ab_tests SET active = NOT active WHERE id = $1", [id]);
  await audit(user.id, "abtest.toggle", { id });
  revalidatePath("/experiments");
}

"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { enqueueSearch } from "@/lib/queue";
import { CUSTOM_KEYWORD_RE, CUSTOM_NICHE, NICHES } from "@/lib/niches";

const schema = z
  .object({
    niche: z.string().refine((v) => v === CUSTOM_NICHE || NICHES.some((n) => n.key === v), "Unknown niche."),
    customKeyword: z.string().trim().optional(),
    location: z.string().trim().min(2, "Enter a city.").max(120),
  })
  .refine((v) => v.niche !== CUSTOM_NICHE || CUSTOM_KEYWORD_RE.test(v.customKeyword ?? ""), {
    message: "Custom keyword: 2-40 letters, numbers, spaces or hyphens.",
    path: ["customKeyword"],
  });

export type SearchFormState = { error?: string };

export async function createSearch(_prev: SearchFormState, formData: FormData): Promise<SearchFormState> {
  const user = await requireUser();
  const parsed = schema.safeParse({
    niche: formData.get("niche"),
    customKeyword: formData.get("customKeyword") ?? undefined,
    location: formData.get("location"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { niche, customKeyword, location } = parsed.data;

  const waiting = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM searches WHERE status IN ('queued', 'running')",
  );
  if (waiting.rows[0].n >= 5) return { error: "5 searches are already waiting. Let them finish first." };

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO searches (created_by, niche, custom_keyword, location_query, progress)
     VALUES ($1, $2, $3, $4, 'Waiting for the worker...') RETURNING id`,
    [user.id, niche, niche === CUSTOM_NICHE ? customKeyword : null, location],
  );
  const id = rows[0].id;
  await enqueueSearch({ searchId: id });
  await audit(user.id, "search.create", { id, niche, location });
  redirect(`/searches/${id}`);
}

export async function deleteSearch(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = z.uuid().parse(formData.get("id"));
  await pool.query("DELETE FROM searches WHERE id = $1 AND status IN ('done', 'failed')", [id]);
  await audit(user.id, "search.delete", { id });
  redirect("/");
}

"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { enqueueNamed } from "@/lib/queue";
import { CHANGE_SWEEP, REFRESH_SWEEP } from "@/lib/queue-names";

export async function markAlertSeen(formData: FormData): Promise<void> {
  await requireUser();
  const id = z.coerce.number().int().positive().parse(formData.get("id"));
  await pool.query("UPDATE alerts SET seen = true WHERE id = $1", [id]);
  revalidatePath("/alerts");
}

export async function markAllAlertsSeen(): Promise<void> {
  await requireUser();
  await pool.query("UPDATE alerts SET seen = true WHERE NOT seen");
  revalidatePath("/alerts");
}

/** Run the weekly website re-check and the "got a website?" refresh now instead of waiting. */
export async function runChangeChecksNow(): Promise<void> {
  const user = await requireUser();
  await enqueueNamed(CHANGE_SWEEP);
  await enqueueNamed(REFRESH_SWEEP);
  await audit(user.id, "alerts.check_now");
  revalidatePath("/alerts");
}

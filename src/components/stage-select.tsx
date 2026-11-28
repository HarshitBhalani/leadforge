"use client";
import { useRef } from "react";
import { STAGES, STAGE_LABEL, type Stage } from "@/lib/crm";
import { setStage } from "@/app/leads/crm-actions";

/** Pipeline stage dropdown that saves as soon as it changes. "Lost" asks for a reason. */
export function StageSelect({ id, stage, compact = false }: { id: string; stage: Stage; compact?: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const reason = useRef<HTMLInputElement>(null);
  return (
    <form ref={form} action={setStage}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="lost_reason" ref={reason} />
      <select
        key={stage /* remount when the server-side stage changes */}
        name="stage"
        defaultValue={stage}
        aria-label="Pipeline stage"
        onChange={(e) => {
          if (e.target.value === "lost") {
            const r = window.prompt("Why was it lost? (optional)", "Not interested");
            if (r === null) {
              e.target.value = stage;
              return;
            }
            if (reason.current) reason.current.value = r;
          }
          form.current?.requestSubmit();
        }}
        className={`rounded-lg border border-zinc-300 bg-white font-medium dark:border-zinc-700 dark:bg-zinc-950 ${compact ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm"}`}
      >
        {STAGES.map((s) => (
          <option key={s} value={s}>
            {STAGE_LABEL[s]}
          </option>
        ))}
      </select>
    </form>
  );
}

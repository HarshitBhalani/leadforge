"use client";
import { useActionState } from "react";
import { buttonGhost } from "@/components/ui";
import { testMailbox, type TestState } from "./actions";

export function TestMailbox() {
  const [state, action, pending] = useActionState<TestState, FormData>(testMailbox, {});
  return (
    <form action={action} className="flex items-center gap-3">
      {state.smtp && <span className={`text-xs ${state.smtp === "ok" ? "text-emerald-600" : "text-red-600"}`}>SMTP: {state.smtp}</span>}
      {state.imap && <span className={`text-xs ${state.imap === "ok" ? "text-emerald-600" : "text-red-600"}`}>IMAP: {state.imap}</span>}
      <button className={buttonGhost} disabled={pending}>{pending ? "Testing..." : "Test connection"}</button>
    </form>
  );
}

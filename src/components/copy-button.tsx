"use client";
import { useState } from "react";
import { buttonGhost } from "./ui";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`${buttonGhost} text-xs`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked: user can select the text */
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

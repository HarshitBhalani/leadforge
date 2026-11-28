"use client";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { buttonGhost } from "./ui";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className={buttonGhost}
      onClick={async () => {
        await authClient.signOut();
        router.replace("/login");
      }}
    >
      Sign out
    </button>
  );
}

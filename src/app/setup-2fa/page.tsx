import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { Setup2fa } from "./setup-2fa";

export default async function Setup2faPage() {
  const user = await requireUser({ allowWithout2fa: true });
  if (user.twoFactorEnabled) redirect("/");
  return <Setup2fa />;
}

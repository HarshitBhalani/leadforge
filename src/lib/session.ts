import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

/** Returns the signed-in user, or redirects. 2FA must be enabled unless `allowWithout2fa` is set. */
export async function requireUser(opts: { allowWithout2fa?: boolean } = {}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (!session.user.twoFactorEnabled && !opts.allowWithout2fa) redirect("/setup-2fa");
  return session.user;
}

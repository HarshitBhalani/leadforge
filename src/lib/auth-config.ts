import { betterAuth } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import type { BetterAuthPlugin } from "better-auth";
import { pool } from "./db";

/**
 * Shared auth settings. Public sign-up is OFF: users are created only with `npm run user:create`.
 * The `allowSignUp` flag exists solely for that script.
 */
export function createAuth(opts: { allowSignUp?: boolean; extraPlugins?: BetterAuthPlugin[] } = {}) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");

  return betterAuth({
    appName: "LeadForge",
    secret,
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    // The public link (ngrok) and this machine both work for login.
    trustedOrigins: ["http://localhost:3000", "http://127.0.0.1:3000"],
    database: pool,
    emailAndPassword: {
      enabled: true,
      disableSignUp: !opts.allowSignUp,
      minPasswordLength: 12,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24,
    },
    rateLimit: { enabled: true, window: 60, max: 30 },
    plugins: [twoFactor({ issuer: "LeadForge" }), ...(opts.extraPlugins ?? [])],
  });
}

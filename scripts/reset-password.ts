// Usage: npm run user:reset-password -- you@example.com [--reset-2fa]
// Prompts for the new password (hidden). Signs the user out everywhere.
// --reset-2fa also removes 2FA, so the next login asks to set it up again (use if the authenticator app is lost).
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { pool, audit } from "../src/lib/db";
import { createAuth } from "../src/lib/auth-config";

function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, enc, cb) {
      if (!muted) process.stdout.write(chunk, enc);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith("--"))?.toLowerCase();
  const reset2fa = args.includes("--reset-2fa");
  if (!email) {
    console.error("Usage: npm run user:reset-password -- you@example.com [--reset-2fa]");
    process.exit(1);
  }
  const u = (await pool.query<{ id: string }>('SELECT id FROM "user" WHERE lower(email) = $1', [email])).rows[0];
  if (!u) throw new Error(`No user with email ${email}.`);

  const password = process.env.LEADFORGE_NEW_PASSWORD ?? (await askHidden("New password (min 12 chars): "));
  if (password.length < 12) throw new Error("Password must be at least 12 characters.");
  if (!process.env.LEADFORGE_NEW_PASSWORD) {
    const again = await askHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords do not match.");
  }

  const ctx = await createAuth().$context;
  const hash = await ctx.password.hash(password);
  const res = await pool.query(`UPDATE account SET password = $2, "updatedAt" = now() WHERE "userId" = $1 AND "providerId" = 'credential'`, [u.id, hash]);
  if (!res.rowCount) throw new Error("This user has no password login.");
  await pool.query('DELETE FROM session WHERE "userId" = $1', [u.id]); // sign out everywhere
  if (reset2fa) {
    await pool.query('DELETE FROM "twoFactor" WHERE "userId" = $1', [u.id]);
    await pool.query('UPDATE "user" SET "twoFactorEnabled" = false WHERE id = $1', [u.id]);
  }
  await audit(u.id, "user.reset_password", { reset2fa });
  console.log(`Password reset for ${email}.${reset2fa ? " 2FA removed: set it up again after login." : ""} Sign in again.`);
}

main()
  .then(() => pool.end())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : e);
    await pool.end();
    process.exit(1);
  });

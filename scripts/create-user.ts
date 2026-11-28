// Usage: npm run user:create -- <email> "<name>"
// Prompts for the password (hidden). Public sign-up stays disabled in the app.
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
  const [email, name] = process.argv.slice(2);
  if (!email || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: npm run user:create -- you@example.com "Your Name"');
    process.exit(1);
  }
  const password = process.env.LEADFORGE_NEW_PASSWORD ?? (await askHidden("Password (min 12 chars): "));
  if (password.length < 12) throw new Error("Password must be at least 12 characters.");
  if (!process.env.LEADFORGE_NEW_PASSWORD) {
    const again = await askHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords do not match.");
  }

  const auth = createAuth({ allowSignUp: true });
  const res = await auth.api.signUpEmail({ body: { email, password, name } });
  await audit(res.user.id, "user.create", { email });
  console.log(`Created user ${email}. Sign in at http://localhost:3000 and set up 2FA.`);
}

main()
  .then(() => pool.end())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : e);
    await pool.end();
    process.exit(1);
  });

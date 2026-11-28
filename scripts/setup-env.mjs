// Creates .env with strong random secrets. Refuses to overwrite an existing .env.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (existsSync(".env")) {
  console.log(".env already exists, leaving it untouched.");
  process.exit(0);
}
const pg = randomBytes(24).toString("hex");
const secret = randomBytes(32).toString("base64url");
const out = readFileSync(".env.example", "utf8")
  .split("\n")
  .filter((l) => !l.startsWith("# Copy to .env"))
  .join("\n")
  .replace("POSTGRES_PASSWORD=change-me", `POSTGRES_PASSWORD=${pg}`)
  .replace("leadforge:change-me@", `leadforge:${pg}@`)
  .replace("BETTER_AUTH_SECRET=change-me", `BETTER_AUTH_SECRET=${secret}`);
writeFileSync(".env", out, { mode: 0o600 });
console.log("Created .env with random secrets.");

// Link for the app via ngrok (no separate download: uses the official @ngrok/ngrok package).
// Needs NGROK_AUTHTOKEN in .env. NGROK_DOMAIN is optional: empty = your account's free dev domain.
// Run: npm run tunnel  (keep it running, like the worker)
import ngrok from "@ngrok/ngrok";

async function main() {
  const authtoken = process.env.NGROK_AUTHTOKEN?.trim();
  const domain = process.env.NGROK_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!authtoken) {
    console.error("Set NGROK_AUTHTOKEN in .env (https://dashboard.ngrok.com/get-started/your-authtoken).");
    process.exit(1);
  }
  const listener = await ngrok.forward({ addr: 3000, authtoken, ...(domain ? { domain } : {}) });
  const url = listener.url() ?? "";
  console.log(`LeadForge is live at ${url} (forwarding to localhost:3000). Keep this running.`);
  if (process.env.BETTER_AUTH_URL?.replace(/\/$/, "") !== url) {
    console.warn(`\nPut this line in .env, then restart the app (npm start):\nBETTER_AUTH_URL=${url}\nOtherwise login fails on the link.\n`);
  }
  process.stdin.resume(); // stay alive
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

// Private-ish public link for the app via ngrok (no separate download: uses the official @ngrok/ngrok package).
// Needs NGROK_AUTHTOKEN and NGROK_DOMAIN in .env. Run: npm run tunnel  (keep it running, like the worker)
import ngrok from "@ngrok/ngrok";

async function main() {
  const authtoken = process.env.NGROK_AUTHTOKEN?.trim();
  const domain = process.env.NGROK_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!authtoken || !domain) {
    console.error("Set NGROK_AUTHTOKEN and NGROK_DOMAIN in .env (see README: Hosting).");
    process.exit(1);
  }
  const expected = `https://${domain}`;
  if (process.env.BETTER_AUTH_URL?.replace(/\/$/, "") !== expected) {
    console.warn(`Warning: BETTER_AUTH_URL should be ${expected}, otherwise login will fail on the link.`);
  }
  const listener = await ngrok.forward({ addr: 3000, authtoken, domain });
  console.log(`LeadForge is live at ${listener.url()} (forwarding to localhost:3000). Keep this running.`);
  process.stdin.resume(); // stay alive
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

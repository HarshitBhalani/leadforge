// Dev tool: print the first bytes of a page's HTML as the auditor sees it.
import { fetchPage } from "../../worker/audit/net";
async function main() {
  for (const u of process.argv.slice(2)) {
    const p = await fetchPage(u).catch((e) => ({ status: 0, finalUrl: u, html: String(e) }));
    console.log(`--- ${u} -> ${p.finalUrl} [${p.status}]\n${p.html.slice(0, 400)}`);
  }
}
main();

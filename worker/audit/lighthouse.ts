import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export type LighthouseResult = {
  performance: number;
  accessibility: number;
  bestPractices: number;
  seo: number;
  lcpMs: number | null;
  cls: number | null;
  tbtMs: number | null;
};

const projectRequire = createRequire(join(process.cwd(), "package.json"));
const LH_CLI = join(dirname(projectRequire.resolve("lighthouse/package.json")), "cli", "index.js");
const TIMEOUT_MS = 120_000;

function killTree(pid: number) {
  if (process.platform === "win32") spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
}

/**
 * Mobile Lighthouse run in a separate Node process with headless Chrome (installed Chrome, or CHROME_PATH).
 * The URL is passed as an argument array (no shell), and must be http(s).
 */
export function runLighthouse(url: string): Promise<LighthouseResult> {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") return Promise.reject(new Error("Only http(s) URLs"));

  const args = [
    LH_CLI,
    u.toString(),
    "--output=json",
    "--output-path=stdout",
    "--only-categories=performance,accessibility,best-practices,seo",
    "--max-wait-for-load=45000",
    "--quiet",
    // Headless Chrome; refuse to resolve local names so a page can't probe this machine's network.
    `--chrome-flags=--headless=new --disable-gpu --no-first-run --host-resolver-rules="MAP localhost ~NOTFOUND, MAP *.local ~NOTFOUND, MAP *.internal ~NOTFOUND"`,
  ];

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    const timer = setTimeout(() => {
      if (child.pid) killTree(child.pid);
      reject(new Error("Speed test timed out"));
    }, TIMEOUT_MS);

    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        const r = JSON.parse(Buffer.concat(out).toString("utf8"));
        if (r.runtimeError?.code) {
          const friendly: Record<string, string> = {
            NO_FCP: "The page never showed any content in the test browser (blank page, preloader or broken scripts).",
            ERRORED_DOCUMENT_REQUEST: "The page failed to load during the test.",
            FAILED_DOCUMENT_REQUEST: "The page failed to load during the test.",
            PROTOCOL_TIMEOUT: "The test browser timed out on this page.",
          };
          throw new Error(friendly[r.runtimeError.code] ?? `${r.runtimeError.code}: ${r.runtimeError.message ?? ""}`.slice(0, 300));
        }
        const cat = (k: string) => (typeof r.categories?.[k]?.score === "number" ? r.categories[k].score : 0);
        const num = (k: string) => (typeof r.audits?.[k]?.numericValue === "number" ? r.audits[k].numericValue : null);
        resolve({
          performance: cat("performance"),
          accessibility: cat("accessibility"),
          bestPractices: cat("best-practices"),
          seo: cat("seo"),
          lcpMs: num("largest-contentful-paint") == null ? null : Math.round(num("largest-contentful-paint")!),
          cls: num("cumulative-layout-shift"),
          tbtMs: num("total-blocking-time") == null ? null : Math.round(num("total-blocking-time")!),
        });
      } catch (e) {
        reject(new Error(e instanceof SyntaxError ? `Speed test failed (exit ${code}): ${err.trim().split("\n").pop() ?? ""}` : (e as Error).message));
      }
    });
  });
}

import { lookup } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch, type Response } from "undici";

/**
 * Safe HTTP client for auditing third-party websites.
 * - Every connection (including redirects) resolves DNS through `guardedLookup`, which refuses private,
 *   loopback, link-local and metadata addresses. A malicious listing can't make us hit our own network.
 * - Body size and time are capped. Nothing is executed; we only read HTML text.
 */

function isPrivateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) return isPrivateV4(ip);
  const v6 = ip.toLowerCase();
  if (v6 === "::" || v6 === "::1") return true;
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateV4(mapped[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v6);
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | { address: string; family: number }[], family?: number) => void;

function guardedLookup(hostname: string, options: { all?: boolean } | number, cb: LookupCb) {
  lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return cb(err, []);
    const bad = addresses.find((a) => isPrivateIp(a.address));
    if (bad || !addresses.length) {
      const e: NodeJS.ErrnoException = new Error(`Blocked private address for ${hostname}`);
      e.code = "EPRIVATEADDR";
      return cb(e, []);
    }
    if (typeof options === "object" && options.all) return cb(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
}

const agent = new Agent({
  connect: { lookup: guardedLookup as never, timeout: 10_000 },
  headersTimeout: 15_000,
  bodyTimeout: 15_000,
});

export const AUDIT_UA = "Mozilla/5.0 (compatible; LeadForgeAudit/0.2; website quality check)";
const MAX_BYTES = 3 * 1024 * 1024;

export type FetchResult = {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  setCookieNames: string[];
  html: string;
  bytes: number;
  ttfbMs: number;
};

export class FetchError extends Error {
  constructor(public kind: "dns" | "timeout" | "ssl" | "refused" | "private" | "invalid" | "other", message: string) {
    super(message);
  }
}

function classify(err: unknown): FetchError {
  const e = err as { name?: string; code?: string; cause?: { code?: string; message?: string }; message?: string };
  const code = e.cause?.code ?? e.code ?? "";
  const msg = e.cause?.message ?? e.message ?? String(err);
  if (code === "EPRIVATEADDR") return new FetchError("private", msg);
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") return new FetchError("dns", msg);
  if (/TIMEOUT|ETIMEDOUT/i.test(code) || e.name === "TimeoutError" || e.name === "AbortError") return new FetchError("timeout", msg);
  if (/CERT|SSL|TLS|SELF_SIGNED|ERR_TLS|UNABLE_TO_VERIFY|EPROTO/i.test(code + " " + msg)) return new FetchError("ssl", msg);
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "EHOSTUNREACH" || code === "ENETUNREACH") {
    return new FetchError("refused", msg);
  }
  return new FetchError("other", msg);
}

/** GET a page, following up to 6 redirects (each hop re-checked), reading at most 3 MB of HTML. */
export async function fetchPage(startUrl: string, totalTimeoutMs = 25_000): Promise<FetchResult> {
  const signal = AbortSignal.timeout(totalTimeoutMs);
  let url = startUrl;
  const started = Date.now();
  for (let hop = 0; hop <= 6; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new FetchError("invalid", `Invalid URL: ${url}`);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new FetchError("invalid", `Unsupported scheme: ${parsed.protocol}`);
    if (isIP(parsed.hostname.replace(/^\[|\]$/g, "")) && isPrivateIp(parsed.hostname.replace(/^\[|\]$/g, ""))) {
      throw new FetchError("private", `Blocked private address ${parsed.hostname}`);
    }

    let res: Response;
    try {
      res = await fetch(parsed, {
        dispatcher: agent,
        redirect: "manual",
        signal,
        headers: {
          "User-Agent": AUDIT_UA,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "en;q=0.9",
        },
      });
    } catch (err) {
      throw classify(err);
    }

    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel().catch(() => {});
      url = new URL(res.headers.get("location")!, parsed).toString();
      continue;
    }

    const ttfbMs = Date.now() - started;
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      if (res.body) {
        for await (const chunk of res.body) {
          bytes += chunk.byteLength;
          if (bytes > MAX_BYTES) break;
          chunks.push(chunk);
        }
      }
    } catch (err) {
      if (!chunks.length) throw classify(err);
    }
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => (headers[k] = v));
    const setCookieNames = res.headers.getSetCookie().map((c) => c.split("=")[0].trim());
    const ctype = headers["content-type"] ?? "";
    const html = /html|xml|text\/plain|^$/i.test(ctype) ? Buffer.concat(chunks).toString("utf8") : "";
    return { url: startUrl, finalUrl: url, status: res.status, headers, setCookieNames, html, bytes, ttfbMs };
  }
  throw new FetchError("other", "Too many redirects");
}

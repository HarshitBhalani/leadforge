/** fetch with a timeout and our identifying User-Agent (required by OSM usage policies). */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 60_000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: {
        "User-Agent": process.env.OSM_USER_AGENT || "LeadForge/0.1 (self-hosted business research tool)",
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(t);
  }
}

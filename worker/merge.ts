import type { RawPlace } from "./sources/types";

export type WebsiteStatus = "none" | "social_only" | "has_site";

export type MergedBusiness = {
  name: string;
  nameLocal: string | null;
  category: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  postcode: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  websiteStatus: WebsiteStatus;
  socials: string[];
  sources: string[];
  sourceIds: Record<string, string[]>;
  confidence: number | null;
  operatingStatus: string | null;
};

/** Hosts that are profiles/listings, not a business's own website. */
const SOCIAL_HOSTS = [
  "facebook.com", "fb.com", "fb.me", "instagram.com", "twitter.com", "x.com", "linkedin.com",
  "tiktok.com", "youtube.com", "yelp.com", "linktr.ee", "nextdoor.com", "yellowpages.com",
  "google.com", "goo.gl", "g.page", "business.site", "foursquare.com", "tripadvisor.com",
  "pinterest.com", "threads.net", "wa.me", "whatsapp.com",
];

export function hostOf(url: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isSocialHost(host: string): boolean {
  return SOCIAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function normalizeUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

const STOP_WORDS = new Set(["llc", "inc", "ltd", "co", "corp", "pllc", "pc", "dds", "dmd", "md", "the", "and", "of"]);

export function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP_WORDS.has(w))
    .join("");
}

function phoneKey(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : null;
}

const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i;

function distanceM(a: RawPlace, b: RawPlace): number {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return Infinity;
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Group duplicates across sources (same phone, same website, or same name within 300 m) and merge them. */
export function mergePlaces(places: RawPlace[]): MergedBusiness[] {
  const parent = places.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // A shared phone/website/name alone is not enough: chains share websites and phone lines across
  // branches, and booking platforms share one domain. Two records merge only when they are also close.
  const byPhone = new Map<string, number[]>();
  const bySite = new Map<string, number[]>();
  const byName = new Map<string, number[]>();
  const link = (index: Map<string, number[]>, key: string, i: number, maxM: number, allowNoCoords: boolean) => {
    const list = index.get(key) ?? [];
    for (const j of list) {
      const d = distanceM(places[j], places[i]);
      if (d < maxM || (allowNoCoords && d === Infinity)) union(j, i);
    }
    list.push(i);
    index.set(key, list);
  };

  places.forEach((p, i) => {
    for (const k of new Set(p.phones.map(phoneKey).filter((k): k is string => !!k))) {
      link(byPhone, k, i, 1000, true);
    }
    for (const h of new Set(p.websites.map(hostOf).filter((h): h is string => !!h && !isSocialHost(h)))) {
      link(bySite, h, i, 300, false);
    }
    const nk = nameKey(p.name);
    if (nk) link(byName, nk, i, 300, false);
  });

  const groups = new Map<number, RawPlace[]>();
  places.forEach((p, i) => {
    const r = find(i);
    const g = groups.get(r) ?? [];
    g.push(p);
    groups.set(r, g);
  });

  const out: MergedBusiness[] = [];
  for (const group of groups.values()) {
    // Prefer Overture (richer addresses), then the highest confidence.
    group.sort(
      (a, b) =>
        (a.source === "overture" ? 0 : 1) - (b.source === "overture" ? 0 : 1) ||
        (b.confidence ?? 0) - (a.confidence ?? 0),
    );
    const first = <K extends keyof RawPlace>(k: K) => group.find((p) => p[k] != null && p[k] !== "")?.[k] ?? null;

    const urls = [...new Set(group.flatMap((p) => [...p.websites, ...p.socials]).map(normalizeUrl).filter((u): u is string => !!u))];
    const realSite = urls.find((u) => {
      const h = hostOf(u);
      return h && !isSocialHost(h);
    });
    const socials = urls.filter((u) => {
      const h = hostOf(u);
      return h && isSocialHost(h);
    });
    const websiteStatus: WebsiteStatus = realSite ? "has_site" : socials.length ? "social_only" : "none";

    const sourceIds: Record<string, string[]> = {};
    for (const p of group) (sourceIds[p.source] ??= []).push(p.sourceId);

    const email = group.flatMap((p) => p.emails).map((e) => e.trim().toLowerCase()).find((e) => EMAIL_RE.test(e)) ?? null;
    const confidences = group.map((p) => p.confidence).filter((c): c is number => c != null);

    out.push({
      name: group[0].name,
      nameLocal: group.find((p) => p.nameLocal)?.nameLocal ?? null,
      category: first("category") as string | null,
      address: first("address") as string | null,
      city: first("city") as string | null,
      region: first("region") as string | null,
      postcode: first("postcode") as string | null,
      countryCode: first("countryCode") as string | null,
      lat: first("lat") as number | null,
      lng: first("lng") as number | null,
      phone: group.flatMap((p) => p.phones).find((ph) => phoneKey(ph)) ?? null,
      email,
      website: realSite ?? null,
      websiteStatus,
      socials,
      sources: [...new Set(group.map((p) => p.source))].sort(),
      sourceIds,
      confidence: confidences.length ? Math.max(...confidences) : null,
      operatingStatus: first("operatingStatus") as string | null,
    });
  }
  return out;
}

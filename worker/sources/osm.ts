import type { BBox } from "./geocode";
import type { RawPlace } from "./types";
import { fetchWithTimeout } from "./http";
import { LATIN_RE } from "../../src/lib/text";

// Public Overpass mirrors, fastest first (measured: mail.ru ~7 s, overpass-api.de ~40 s for one city).
// Queries carry only a map area + tags, no personal data. OVERPASS_URL in .env overrides the list.
const OVERPASS_ENDPOINTS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"];

type OsmElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

function buildQuery(bbox: BBox, tags: [string, string][], keyword: string | null): string {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const parts = tags.map(([k, v]) => `nwr["${esc(k)}"="${esc(v)}"](${b});`);
  if (keyword) {
    // Name match, limited to things that are businesses.
    parts.push(`nwr["name"~"${esc(keyword)}",i][~"^(shop|amenity|office|craft|healthcare|leisure)$"~"."](${b});`);
  }
  return `[out:json][timeout:90];(${parts.join("")});out center tags 5000;`;
}

function splitMulti(v: string | undefined): string[] {
  if (!v) return [];
  return v.split(";").map((s) => s.trim()).filter(Boolean);
}

function toPlace(el: OsmElement): RawPlace | null {
  const t = el.tags ?? {};
  const local = t.name?.trim();
  const en = t["name:en"]?.trim();
  const useEn = !!(local && en && !LATIN_RE.test(local) && LATIN_RE.test(en));
  const name = useEn ? en : local ?? en;
  if (!name) return null;
  const lat = el.lat ?? el.center?.lat ?? null;
  const lng = el.lon ?? el.center?.lon ?? null;
  const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
  const socials = [t["contact:facebook"], t.facebook, t["contact:instagram"], t.instagram, t["contact:twitter"], t["contact:linkedin"]]
    .flatMap(splitMulti);
  const category =
    t.craft ?? t.amenity ?? t.shop ?? t.office ?? t.healthcare ?? t.leisure ?? null;

  return {
    source: "osm",
    sourceId: `${el.type}/${el.id}`,
    name,
    nameLocal: useEn ? local! : null,
    category,
    lat,
    lng,
    address: street || null,
    city: t["addr:city"] ?? null,
    region: t["addr:state"] ?? null,
    postcode: t["addr:postcode"] ?? null,
    countryCode: t["addr:country"]?.toUpperCase() ?? null,
    phones: [...splitMulti(t.phone), ...splitMulti(t["contact:phone"]), ...splitMulti(t["contact:mobile"])],
    emails: [...splitMulti(t.email), ...splitMulti(t["contact:email"])],
    websites: [...splitMulti(t.website), ...splitMulti(t["contact:website"]), ...splitMulti(t.url)],
    socials,
    confidence: null,
    operatingStatus: t.disused || t["disused:shop"] ? "closed" : null,
  };
}

/** Find businesses in OpenStreetMap through the Overpass API. */
export async function searchOsm(bbox: BBox, tags: [string, string][], keyword: string | null): Promise<RawPlace[]> {
  const body = new URLSearchParams({ data: buildQuery(bbox, tags, keyword) });
  let lastErr: unknown;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } },
        100_000,
      );
      if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
      const json = (await res.json()) as { elements?: OsmElement[] };
      return (json.elements ?? []).map(toPlace).filter((p): p is RawPlace => p !== null);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`OpenStreetMap search failed: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}

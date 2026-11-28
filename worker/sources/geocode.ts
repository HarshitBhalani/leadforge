import { fetchWithTimeout } from "./http";

export type BBox = { south: number; north: number; west: number; east: number };
export type GeoResult = { label: string; countryCode: string | null; bbox: BBox };

/** Largest search area allowed, in square degrees (~ a big metro area). Keeps queries fast and polite. */
export const MAX_AREA_DEG2 = 1.0;

let lastCall = 0;

/** Look up a city with OpenStreetMap Nominatim (max 1 request/second per their policy). */
export async function geocode(query: string): Promise<GeoResult> {
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const res = await fetchWithTimeout(url.toString(), {}, 30_000);
  if (!res.ok) throw new Error(`Location lookup failed (HTTP ${res.status}).`);
  const data = (await res.json()) as Array<{
    display_name: string;
    boundingbox: [string, string, string, string];
    address?: { country_code?: string };
  }>;
  if (!data.length) throw new Error(`Location "${query}" not found. Try "City, State, Country".`);

  const [s, n, w, e] = data[0].boundingbox.map(Number);
  const bbox = { south: s, north: n, west: w, east: e };
  const area = (n - s) * (e - w);
  if (!(area > 0) || area > MAX_AREA_DEG2) {
    throw new Error(
      `"${data[0].display_name}" is too large an area to search. Use a city (e.g. "Austin, Texas, USA"), not a state or country.`,
    );
  }
  return {
    label: data[0].display_name,
    countryCode: data[0].address?.country_code?.toUpperCase() ?? null,
    bbox,
  };
}

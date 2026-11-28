import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { pool } from "../../src/lib/db";
import type { BBox } from "./geocode";
import type { RawPlace } from "./types";
import { fetchWithTimeout } from "./http";
import { LATIN_RE } from "../../src/lib/text";

/**
 * Overture Maps Places, read straight from Overture's public Azure Blob mirror (no account, no download):
 * DuckDB fetches only the byte ranges a query needs, over HTTPS, in memory. Nothing is written to disk.
 * (Azure is used instead of the AWS S3 copy because S3 was ~900x slower from our network.)
 */
const CONTAINER = "https://overturemapswestus2.blob.core.windows.net/release";
const RELEASE_RE = /^\d{4}-\d{2}-\d{2}\.\d+$/;

let conn: DuckDBConnection | null = null;
let cachedRelease: string | null = null;

async function getConn(): Promise<DuckDBConnection> {
  if (conn) return conn;
  const instance = await DuckDBInstance.create(":memory:");
  const c = await instance.connect();
  await c.run(`
    INSTALL httpfs; LOAD httpfs;
    SET enable_http_metadata_cache=true;
    SET enable_object_cache=true;
    SET http_timeout=120;
    SET http_retries=6;
    SET http_retry_wait_ms=1000;
    SET memory_limit='1GB';
  `);
  conn = c;
  return c;
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** List blob names in the public container (Azure "List Blobs" REST call, anonymous). */
async function listBlobs(prefix: string, delimiter?: string): Promise<string[]> {
  const names: string[] = [];
  let marker = "";
  do {
    const url = new URL(CONTAINER);
    url.searchParams.set("restype", "container");
    url.searchParams.set("comp", "list");
    url.searchParams.set("prefix", prefix);
    if (delimiter) url.searchParams.set("delimiter", delimiter);
    if (marker) url.searchParams.set("marker", marker);
    const res = await fetchWithTimeout(url.toString(), {}, 60_000);
    if (!res.ok) throw new Error(`Overture listing failed (HTTP ${res.status}).`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<Name>([^<]+)<\/Name>/g)) names.push(m[1]);
    marker = xml.match(/<NextMarker>([^<]*)<\/NextMarker>/)?.[1] ?? "";
  } while (marker);
  return names;
}

/** Release from OVERTURE_RELEASE, or the newest one published. */
export async function getRelease(): Promise<string> {
  const fromEnv = process.env.OVERTURE_RELEASE?.trim();
  if (fromEnv) {
    if (!RELEASE_RE.test(fromEnv)) throw new Error("OVERTURE_RELEASE must look like 2026-11-18.0");
    return fromEnv;
  }
  if (cachedRelease) return cachedRelease;
  const rels = (await listBlobs("", "/")).map((n) => n.replace(/\/$/, "")).filter((n) => RELEASE_RE.test(n)).sort();
  if (!rels.length) throw new Error("No Overture release found.");
  cachedRelease = rels.at(-1)!;
  return cachedRelease;
}

type FileExtent = { file: string; xmin: number; xmax: number; ymin: number; ymax: number };

const fileListCache = new Map<string, string[]>();

async function listFiles(release: string): Promise<string[]> {
  const cached = fileListCache.get(release);
  if (cached) return cached;
  const files = (await listBlobs(`${release}/theme=places/type=place/`))
    .filter((n) => n.endsWith(".parquet"))
    .sort()
    .map((n) => `${CONTAINER}/${n}`);
  if (!files.length) throw new Error(`Overture release ${release} has no place files.`);
  fileListCache.set(release, files);
  return files;
}

/** Area covered by one file, from its Parquet footer statistics (metadata only, no place data). */
async function readFileExtent(file: string): Promise<FileExtent> {
  const c = await getConn();
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await c.runAndReadAll(`
        SELECT min(TRY_CAST(stats_min AS DOUBLE)) FILTER (WHERE path_in_schema = 'bbox, xmin') AS xmin,
               max(TRY_CAST(stats_max AS DOUBLE)) FILTER (WHERE path_in_schema = 'bbox, xmax') AS xmax,
               min(TRY_CAST(stats_min AS DOUBLE)) FILTER (WHERE path_in_schema = 'bbox, ymin') AS ymin,
               max(TRY_CAST(stats_max AS DOUBLE)) FILTER (WHERE path_in_schema = 'bbox, ymax') AS ymax
        FROM parquet_metadata(${q(file)})
        WHERE path_in_schema IN ('bbox, xmin', 'bbox, xmax', 'bbox, ymin', 'bbox, ymax')`);
      const x = r.getRowObjectsJson()[0] ?? {};
      const ext = { file, xmin: Number(x.xmin), xmax: Number(x.xmax), ymin: Number(x.ymin), ymax: Number(x.ymax) };
      if (![ext.xmin, ext.xmax, ext.ymin, ext.ymax].every(Number.isFinite)) {
        throw new Error(`No bbox statistics in ${file}`);
      }
      return ext;
    } catch (e) {
      lastErr = e;
      await new Promise((res) => setTimeout(res, 3000 * attempt));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * Per-file area index (metadata only). Built once per release and saved file by file in Postgres,
 * so a slow or broken connection resumes where it stopped instead of starting over.
 */
async function getFileIndex(release: string, onProgress: (m: string) => Promise<void>): Promise<FileExtent[]> {
  const files = await listFiles(release);
  const existing = await pool.query<FileExtent>(
    "SELECT file, min_x AS xmin, max_x AS xmax, min_y AS ymin, max_y AS ymax FROM overture_file_index WHERE release = $1",
    [release],
  );
  const have = new Map(existing.rows.map((r) => [r.file, r]));
  const missing = files.filter((f) => !have.has(f));
  if (!missing.length) return files.map((f) => have.get(f)!);

  await pool.query("DELETE FROM overture_file_index WHERE release <> $1", [release]);
  for (const [i, file] of missing.entries()) {
    await onProgress(
      `Overture ${release}: one-time index, file ${files.length - missing.length + i + 1} of ${files.length} (only on first use of a new release)...`,
    );
    const ext = await readFileExtent(file);
    await pool.query(
      `INSERT INTO overture_file_index (release, file, min_x, max_x, min_y, max_y)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [release, ext.file, ext.xmin, ext.xmax, ext.ymin, ext.ymax],
    );
    have.set(file, ext);
  }
  return files.map((f) => have.get(f)!);
}

const intersects = (f: FileExtent, b: BBox) =>
  f.xmin <= b.east && f.xmax >= b.west && f.ymin <= b.north && f.ymax >= b.south;

const asStrings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];

export async function searchOverture(
  bbox: BBox,
  patterns: string[],
  keyword: string | null,
  onProgress: (m: string) => Promise<void>,
): Promise<RawPlace[]> {
  const release = await getRelease();
  const index = await getFileIndex(release, onProgress);
  const files = index.filter((f) => intersects(f, bbox)).map((f) => f.file);
  if (!files.length) return [];

  await onProgress(`Overture ${release}: reading ${files.length} of ${index.length} files for this area...`);

  const values: (string | number)[] = [bbox.east, bbox.west, bbox.north, bbox.south];
  const conds: string[] = [];
  const catText =
    "lower(coalesce(basic_category, '') || ' ' || coalesce(taxonomy.primary, '') || ' ' || coalesce(array_to_string(taxonomy.hierarchy, ' '), ''))";
  for (const p of patterns) {
    values.push(p);
    conds.push(`${catText} ILIKE $${values.length}`);
  }
  if (keyword) {
    values.push(`%${keyword}%`);
    conds.push(`names.primary ILIKE $${values.length}`);
    values.push(`%${keyword.replace(/\s+/g, "_")}%`);
    conds.push(`${catText} ILIKE $${values.length}`);
  }
  if (!conds.length) return [];

  const c = await getConn();
  const r = await c.runAndReadAll(
    `SELECT id,
            names.primary AS name,
            names.common['en'] AS name_en,
            coalesce(taxonomy.primary, basic_category) AS category,
            (bbox.ymin + bbox.ymax) / 2 AS lat,
            (bbox.xmin + bbox.xmax) / 2 AS lng,
            addresses[1].freeform AS address,
            addresses[1].locality AS city,
            addresses[1].region AS region,
            addresses[1].postcode AS postcode,
            addresses[1].country AS country,
            phones, emails, websites, socials, confidence, operating_status
     FROM read_parquet([${files.map(q).join(", ")}])
     WHERE bbox.xmin <= $1 AND bbox.xmax >= $2 AND bbox.ymin <= $3 AND bbox.ymax >= $4
       AND coalesce(operating_status, 'open') <> 'permanently_closed'
       AND names.primary IS NOT NULL
       AND (${conds.join(" OR ")})
     LIMIT 5000`,
    values,
  );

  return r.getRowObjectsJson().map((x) => ({
    source: "overture" as const,
    sourceId: String(x.id),
    ...pickNames(String(x.name), typeof x.name_en === "string" ? x.name_en : Array.isArray(x.name_en) ? String(x.name_en[0] ?? "") : null),
    category: x.category ? String(x.category) : null,
    lat: x.lat == null ? null : Number(x.lat),
    lng: x.lng == null ? null : Number(x.lng),
    address: x.address ? String(x.address) : null,
    city: x.city ? String(x.city) : null,
    region: x.region ? String(x.region) : null,
    postcode: x.postcode ? String(x.postcode) : null,
    countryCode: x.country ? String(x.country).toUpperCase() : null,
    phones: asStrings(x.phones),
    emails: asStrings(x.emails),
    websites: asStrings(x.websites),
    socials: asStrings(x.socials),
    confidence: x.confidence == null ? null : Number(x.confidence),
    operatingStatus: x.operating_status ? String(x.operating_status) : null,
  }));
}

/** Prefer the English name for display when the main name is in another script; keep the local one. */
function pickNames(primary: string, en: string | null): { name: string; nameLocal: string | null } {
  const english = en?.trim();
  if (english && !LATIN_RE.test(primary) && LATIN_RE.test(english)) return { name: english, nameLocal: primary };
  return { name: primary, nameLocal: null };
}

import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

export const BACKUP_DIR = join(process.cwd(), "data", "backups");
const KEEP = 14;

/**
 * Nightly database backup: pg_dump inside the Postgres container, gzipped to data/backups/ (git-ignored).
 * Keeps the newest 14 files. Restore: gunzip -c <file> | docker exec -i leadforge-db-1 psql -U leadforge -d leadforge
 */
export async function backupDatabase(): Promise<string> {
  await mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const file = join(BACKUP_DIR, `leadforge-${stamp}.sql.gz`);
  const container = process.env.PG_CONTAINER || "leadforge-db-1";
  const dump = spawn("docker", ["exec", container, "pg_dump", "-U", "leadforge", "-d", "leadforge", "--no-owner", "--clean", "--if-exists"], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let err = "";
  dump.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-1000)));
  const exited = new Promise<number>((res) => dump.on("close", (code) => res(code ?? 1)));
  await pipeline(dump.stdout, createGzip(), createWriteStream(file, { mode: 0o600 }));
  const code = await exited;
  if (code !== 0) {
    await rm(file, { force: true });
    throw new Error(`pg_dump failed (exit ${code}): ${err.trim()}`);
  }
  const files = (await readdir(BACKUP_DIR)).filter((f) => /^leadforge-.*\.sql\.gz$/.test(f)).sort();
  for (const old of files.slice(0, Math.max(0, files.length - KEEP))) await rm(join(BACKUP_DIR, old), { force: true });
  return file;
}

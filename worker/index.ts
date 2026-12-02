import { PgBoss } from "pg-boss";
import { ADS_QUEUE, AI_QUEUE, AUDIT_QUEUE, BACKUP_QUEUE, CHANGE_SWEEP, REFRESH_QUEUE, REFRESH_SWEEP, EMAIL_IMAP_TICK, EMAIL_SEND_TICK, MOCKUP_QUEUE, PROPOSAL_QUEUE, SEARCH_QUEUE, SPEED_QUEUE, type BusinessJob, type SearchJob } from "../src/lib/queue-names";
import { pool } from "../src/lib/db";
import { runSearch } from "./search";
import { auditBusiness, speedTestBusiness } from "./audit/run";
import { enqueueAudits, maybeQueueSpeedTests } from "./audit/schedule";
import { renderMockup } from "./outreach/mockup";
import { polishWithAi } from "./outreach/ai";
import { renderProposalPdf } from "./outreach/proposal";
import { sendTick } from "./email/send";
import { imapTick } from "./email/imap";
import { mailConfig } from "../src/lib/mail-config";
import { changeSweep, refreshSearch, refreshSweep } from "./changes/refresh";
import { backupDatabase } from "./changes/backup";
import { scanAds } from "./ads/scan";

async function ensureQueue(boss: PgBoss, name: string, opts: Parameters<PgBoss["createQueue"]>[1]) {
  if (!(await boss.getQueue(name))) await boss.createQueue(name, opts);
}

async function main() {
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, max: 8 });
  boss.on("error", (err) => console.error("[pg-boss]", err));
  await boss.start();

  await ensureQueue(boss, SEARCH_QUEUE, { retryLimit: 1, retryDelay: 30, expireInSeconds: 60 * 45 });
  await ensureQueue(boss, AUDIT_QUEUE, { retryLimit: 1, retryDelay: 60, expireInSeconds: 120 });
  await ensureQueue(boss, SPEED_QUEUE, { retryLimit: 0, expireInSeconds: 300 });
  await ensureQueue(boss, MOCKUP_QUEUE, { retryLimit: 0, expireInSeconds: 180 });
  await ensureQueue(boss, AI_QUEUE, { retryLimit: 0, expireInSeconds: 600 });
  await ensureQueue(boss, ADS_QUEUE, { retryLimit: 1, retryDelay: 120, expireInSeconds: 180 });
  await ensureQueue(boss, PROPOSAL_QUEUE, { retryLimit: 1, expireInSeconds: 180 });
  // Short-lived ticks: never retried (the next tick runs anyway), policy "singleton" so ticks never overlap.
  await ensureQueue(boss, EMAIL_SEND_TICK, { retryLimit: 0, expireInSeconds: 120, policy: "singleton" });
  await ensureQueue(boss, EMAIL_IMAP_TICK, { retryLimit: 0, expireInSeconds: 240, policy: "singleton" });
  await ensureQueue(boss, CHANGE_SWEEP, { retryLimit: 1, expireInSeconds: 300, policy: "singleton" });
  await ensureQueue(boss, REFRESH_SWEEP, { retryLimit: 1, expireInSeconds: 300, policy: "singleton" });
  await ensureQueue(boss, REFRESH_QUEUE, { retryLimit: 1, retryDelay: 600, expireInSeconds: 60 * 30 });
  await ensureQueue(boss, BACKUP_QUEUE, { retryLimit: 2, retryDelay: 600, expireInSeconds: 60 * 20, policy: "singleton" });

  // Work that was mid-run when the worker last stopped.
  await pool.query(
    "UPDATE searches SET status = 'failed', error = 'Worker restarted during this search. Run it again.' WHERE status = 'running'",
  );
  await pool.query("UPDATE audits SET lighthouse_status = 'failed', lighthouse_error = 'Interrupted' WHERE lighthouse_status = 'running'");
  await pool.query("UPDATE mockups SET status = 'failed', error = 'Interrupted' WHERE status = 'running'");
  await pool.query("UPDATE businesses SET ai_status = 'failed', ai_error = 'Interrupted' WHERE ai_status = 'running'");
  await pool.query("UPDATE ad_scans SET status = 'failed', error = 'Interrupted' WHERE status = 'running'");

  await boss.work<SearchJob>(SEARCH_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
    await runSearch(job.data.searchId);
    const { rows } = await pool.query<{ status: string }>("SELECT status FROM searches WHERE id = $1", [job.data.searchId]);
    if (rows[0]?.status === "done") {
      const n = await enqueueAudits(boss, job.data.searchId);
      console.log(`[search ${job.data.searchId.slice(0, 8)}] queued ${n} website audits`);
    }
  });

  // Network-bound: several sites in parallel.
  await boss.work<BusinessJob>(AUDIT_QUEUE, { batchSize: 1, localConcurrency: 6 }, async ([job]) => {
    await auditBusiness(job.data.businessId);
    await maybeQueueSpeedTests(boss, job.data.businessId);
    await boss.send(ADS_QUEUE, { businessId: job.data.businessId });
  });

  // Headless Chrome is heavy: one at a time.
  await boss.work<BusinessJob>(SPEED_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
    await speedTestBusiness(job.data.businessId);
  });

  // Ads & social: a real-browser visit of each website (2 at a time, Chrome is heavy).
  await boss.work<BusinessJob>(ADS_QUEUE, { batchSize: 1, localConcurrency: 2 }, async ([job]) => {
    await scanAds(job.data.businessId);
  });

  // Chrome-based and model-based work: one at a time each.
  await boss.work<BusinessJob>(MOCKUP_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
    await renderMockup(job.data.businessId);
  });
  await boss.work<BusinessJob>(AI_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
    await polishWithAi(job.data.businessId);
  });

  await boss.work<{ proposalId: string }>(PROPOSAL_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
    await renderProposalPdf(job.data.proposalId);
  });

  // Email: send at most one due email per minute; read the inbox every 3 minutes.
  await boss.schedule(EMAIL_SEND_TICK, "* * * * *");
  await boss.schedule(EMAIL_IMAP_TICK, "*/3 * * * *");
  await boss.work(EMAIL_SEND_TICK, { batchSize: 1, localConcurrency: 1 }, async () => {
    await sendTick();
  });
  await boss.work(EMAIL_IMAP_TICK, { batchSize: 1, localConcurrency: 1 }, async () => {
    await imapTick();
  });
  // Change alerts: weekly website re-check of pipeline/hot leads; daily check for a new Overture release ("got a website?").
  // Nightly database backup to data/backups/. Cron times are UTC.
  await boss.schedule(CHANGE_SWEEP, "0 6 * * 1");
  await boss.schedule(REFRESH_SWEEP, "0 4 * * *");
  await boss.schedule(BACKUP_QUEUE, "30 21 * * *");
  await boss.work(CHANGE_SWEEP, { batchSize: 1, localConcurrency: 1 }, async () => {
    console.log(`[changes] re-checking ${await changeSweep(boss)} websites`);
  });
  await boss.work(REFRESH_SWEEP, { batchSize: 1, localConcurrency: 1 }, async () => {
    await refreshSweep(boss);
  });
  await boss.work<{ searchId: string }>(REFRESH_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
    await refreshSearch(boss, job.data.searchId);
  });
  await boss.work(BACKUP_QUEUE, { batchSize: 1, localConcurrency: 1 }, async () => {
    console.log(`[backup] saved ${await backupDatabase()}`);
  });

  const mc = mailConfig();
  console.log(mc.smtp ? `Email sending ON (limit ${mc.dailyLimit}/day)` : "Email sending OFF (SMTP not set in .env)", mc.imap ? "· reply reading ON" : "· reply reading OFF");

  console.log("LeadForge worker ready. Waiting for searches, audits and speed tests...");

  const shutdown = async () => {
    console.log("Stopping worker...");
    await boss.stop({ graceful: true, timeout: 20_000 });
    await pool.end();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

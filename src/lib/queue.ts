import "server-only";
import { PgBoss } from "pg-boss";
import { ADS_QUEUE, AI_QUEUE, AUDIT_QUEUE, MOCKUP_QUEUE, PROPOSAL_QUEUE, SEARCH_QUEUE, SPEED_QUEUE, type SearchJob } from "./queue-names";

// Send-only pg-boss instance for the web app: it never runs maintenance, schedules or migrations
// (the worker and `npm run db:migrate` own those).
const g = globalThis as unknown as { __leadforgeBoss?: Promise<PgBoss> };

function getBoss(): Promise<PgBoss> {
  g.__leadforgeBoss ??= (async () => {
    const boss = new PgBoss({
      connectionString: process.env.DATABASE_URL,
      supervise: false,
      schedule: false,
      migrate: false,
      max: 2,
    });
    boss.on("error", (err) => console.error("[pg-boss]", err));
    await boss.start();
    return boss;
  })().catch((err) => {
    g.__leadforgeBoss = undefined;
    throw err;
  });
  return g.__leadforgeBoss;
}

export async function enqueueSearch(job: SearchJob) {
  await (await getBoss()).send(SEARCH_QUEUE, job);
}

export async function enqueueAudit(businessIds: string[]) {
  if (!businessIds.length) return;
  await (await getBoss()).insert(AUDIT_QUEUE, businessIds.map((businessId) => ({ data: { businessId } })));
}

export async function enqueueSpeedTests(businessIds: string[]) {
  if (!businessIds.length) return;
  await (await getBoss()).insert(SPEED_QUEUE, businessIds.map((businessId) => ({ data: { businessId } })));
}

export async function enqueueMockup(businessId: string) {
  await (await getBoss()).send(MOCKUP_QUEUE, { businessId });
}

export async function enqueueAi(businessId: string) {
  await (await getBoss()).send(AI_QUEUE, { businessId });
}

export async function enqueueProposalPdf(proposalId: string) {
  await (await getBoss()).send(PROPOSAL_QUEUE, { proposalId });
}

/** Queue a job with no payload (used for "run now" buttons on scheduled sweeps). */
export async function enqueueNamed(queue: string) {
  await (await getBoss()).send(queue, {});
}

export async function enqueueAdsScan(businessIds: string[]) {
  if (!businessIds.length) return;
  await (await getBoss()).insert(ADS_QUEUE, businessIds.map((businessId) => ({ data: { businessId } })));
}

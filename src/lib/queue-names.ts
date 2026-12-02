export const SEARCH_QUEUE = "lead-search";
export type SearchJob = { searchId: string };
export const AUDIT_QUEUE = "site-audit";
export const SPEED_QUEUE = "speed-test";
export type BusinessJob = { businessId: string };
/** How many top leads per search get an automatic Lighthouse speed test. */
export const AUTO_SPEEDTESTS_PER_SEARCH = 30;
export const MOCKUP_QUEUE = "mockup";
export const AI_QUEUE = "ai-messages";
export const PROPOSAL_QUEUE = "proposal-pdf";
export const EMAIL_SEND_TICK = "email-send-tick";
export const EMAIL_IMAP_TICK = "email-imap-tick";
export const CHANGE_SWEEP = "change-sweep";
export const REFRESH_SWEEP = "refresh-sweep";
export const REFRESH_QUEUE = "search-refresh";
export const BACKUP_QUEUE = "db-backup";
export const ADS_QUEUE = "ads-scan";

-- Phase 5: email sequences (sent from our own SMTP mailbox) and reply tracking (IMAP).

CREATE TABLE IF NOT EXISTS sequences (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  to_email      text NOT NULL,
  lang          text NOT NULL DEFAULT 'en',
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'stopped')),
  stop_reason   text,
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- At most one running sequence per lead.
CREATE UNIQUE INDEX IF NOT EXISTS sequences_one_active ON sequences (business_id) WHERE status IN ('active', 'paused');

CREATE TABLE IF NOT EXISTS sequence_steps (
  id           bigserial PRIMARY KEY,
  sequence_id  uuid NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  step_no      smallint NOT NULL,                -- 1 = first email, 2-3 = follow-ups
  delay_days   smallint NOT NULL,                -- days after step 1
  subject      text NOT NULL,
  body         text NOT NULL,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  due_at       timestamptz NOT NULL,
  sent_at      timestamptz,
  message_id   text,
  error        text,
  UNIQUE (sequence_id, step_no)
);
CREATE INDEX IF NOT EXISTS sequence_steps_due_idx ON sequence_steps (status, due_at);

-- Every email in or out that belongs to a lead.
CREATE TABLE IF NOT EXISTS email_events (
  id            bigserial PRIMARY KEY,
  business_id   uuid REFERENCES businesses(id) ON DELETE CASCADE,
  sequence_id   uuid REFERENCES sequences(id) ON DELETE SET NULL,
  direction     text NOT NULL CHECK (direction IN ('out', 'in')),
  message_id    text,
  in_reply_to   text,
  from_addr     text,
  to_addr       text,
  subject       text,
  snippet       text,                         -- first ~800 characters of the plain text
  category      text,                         -- in: interested | meeting | not_interested | unsubscribe | ooo | bounce | other
  handled       boolean NOT NULL DEFAULT false,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  imap_uid      bigint
);
CREATE UNIQUE INDEX IF NOT EXISTS email_events_msgid ON email_events (direction, message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_events_business_idx ON email_events (business_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS email_events_inbox_idx ON email_events (direction, handled, occurred_at DESC);

-- Small key/value store for mailbox bookkeeping (last IMAP UID, next allowed send time, last errors).
CREATE TABLE IF NOT EXISTS mailbox_state (
  key         text PRIMARY KEY,
  value       text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE contacts ADD COLUMN IF NOT EXISTS bounced boolean NOT NULL DEFAULT false;

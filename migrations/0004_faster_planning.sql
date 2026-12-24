-- Saved instruction lists, stop locations, attachments, reminders and push subscriptions. Additive.
CREATE TABLE instruction_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE instruction_list_items (
  list_id TEXT NOT NULL REFERENCES instruction_lists (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  detail TEXT,
  moment TEXT NOT NULL,
  must_know INTEGER NOT NULL,
  map_url TEXT,
  PRIMARY KEY (list_id, position)
);

-- Both set or both NULL.
ALTER TABLE stops ADD COLUMN latitude REAL;
ALTER TABLE stops ADD COLUMN longitude REAL;

-- The bytes are in R2 under r2_key.
CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  instruction_id TEXT NOT NULL REFERENCES instructions (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  -- The guest link it was added through; NULL means the owner.
  added_by_link_id TEXT
);
CREATE INDEX attachments_by_instruction ON attachments (instruction_id);

ALTER TABLE instructions ADD COLUMN remind_kind TEXT NOT NULL DEFAULT 'none';
-- Local to the stop, only for remind_kind 'at'.
ALTER TABLE instructions ADD COLUMN remind_at TEXT;
-- The instant the reminder is due, recalculated by every change that can move it.
ALTER TABLE instructions ADD COLUMN remind_at_utc TEXT;
-- The instant already claimed for sending, so that it is sent once.
ALTER TABLE instructions ADD COLUMN reminder_sent_for TEXT;
ALTER TABLE instructions ADD COLUMN reminder_claimed_at TEXT;
CREATE INDEX instructions_by_reminder ON instructions (remind_at_utc) WHERE remind_at_utc IS NOT NULL;

CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Where a scheduled job left off.
CREATE TABLE job_state (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

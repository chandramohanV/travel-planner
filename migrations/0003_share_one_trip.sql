-- Guest links to one trip, and who added a stop or instruction. Additive.
CREATE TABLE share_links (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('view', 'edit')),
  -- Only the hash: the token is shown once and cannot be recovered.
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  stopped_at TEXT,
  -- Set the first time the trip is seen to have ended. A closed link never opens again.
  closed_at TEXT
);
CREATE INDEX share_links_by_trip ON share_links (trip_id);

-- The guest's name; NULL means the owner.
ALTER TABLE stops ADD COLUMN added_by TEXT;
ALTER TABLE instructions ADD COLUMN added_by TEXT;

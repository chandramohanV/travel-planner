-- Core planner tables. Stop dates are calculated from the start date and the nights, never stored.
CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX trips_by_start_date ON trips (start_date);

-- position is deliberately not unique: a unique index would make reordering need temporary positions.
CREATE TABLE stops (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  nights INTEGER NOT NULL CHECK (nights >= 1),
  time_zone TEXT NOT NULL,
  stay_name TEXT,
  stay_note TEXT,
  stay_map_url TEXT
);
CREATE INDEX stops_by_trip ON stops (trip_id, position);

CREATE TABLE transports (
  id TEXT PRIMARY KEY,
  from_stop_id TEXT NOT NULL REFERENCES stops (id) ON DELETE CASCADE,
  to_stop_id TEXT NOT NULL REFERENCES stops (id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  departs_at TEXT,
  booked INTEGER NOT NULL,
  note TEXT,
  ticket_url TEXT,
  UNIQUE (from_stop_id, to_stop_id)
);
CREATE INDEX transports_by_destination ON transports (to_stop_id);

CREATE TABLE instructions (
  id TEXT PRIMARY KEY,
  stop_id TEXT NOT NULL REFERENCES stops (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  detail TEXT,
  moment TEXT NOT NULL,
  at TEXT,
  must_know INTEGER NOT NULL,
  map_url TEXT
);
CREATE INDEX instructions_by_stop ON instructions (stop_id, position);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);

CREATE TABLE sign_in_attempts (
  id TEXT PRIMARY KEY,
  address_hash TEXT NOT NULL,
  attempted_at TEXT NOT NULL
);
CREATE INDEX sign_in_attempts_by_address ON sign_in_attempts (address_hash, attempted_at);
CREATE INDEX sign_in_attempts_by_time ON sign_in_attempts (attempted_at);

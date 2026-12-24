-- How many booking emails were imported per UTC day. Additive.
CREATE TABLE import_counts (
  day TEXT PRIMARY KEY,
  count INTEGER NOT NULL
);

-- A small square copy of a picture, for lists. Additive.
-- The bytes are in R2 under preview_key; preview_size counts towards the storage limits.
ALTER TABLE attachments ADD COLUMN preview_key TEXT;
ALTER TABLE attachments ADD COLUMN preview_size INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX attachments_by_preview ON attachments (preview_key) WHERE preview_key IS NOT NULL;

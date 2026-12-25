-- Previews so far were cropped to a square. Forgetting them makes these pictures show from their original;
-- the daily sweep then removes the unused objects. The originals are not touched.
UPDATE attachments SET preview_key = NULL, preview_size = 0 WHERE preview_key IS NOT NULL;

-- Ticking off instructions and each stop's emergency number. Additive, so the previous Worker keeps working.
ALTER TABLE instructions ADD COLUMN done INTEGER NOT NULL DEFAULT 0;
ALTER TABLE instructions ADD COLUMN done_changed_at TEXT;
ALTER TABLE stops ADD COLUMN emergency_number TEXT;

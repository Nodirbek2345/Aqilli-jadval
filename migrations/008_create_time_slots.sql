PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS time_slots (
    id TEXT PRIMARY KEY NOT NULL,
    institution_id TEXT NOT NULL,
    slot_number INTEGER NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    slot_type TEXT NOT NULL DEFAULT 'lesson',
    label TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    CONSTRAINT uq_time_slots_institution_slot UNIQUE (institution_id, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_time_slots_institution_id ON time_slots(institution_id);
CREATE INDEX IF NOT EXISTS idx_time_slots_inst_slot ON time_slots(institution_id, slot_number);

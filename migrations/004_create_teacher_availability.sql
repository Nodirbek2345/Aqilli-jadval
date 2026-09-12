PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS teacher_availability (
    id TEXT PRIMARY KEY NOT NULL,
    teacher_id TEXT NOT NULL,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    slot_id TEXT,
    is_available INTEGER NOT NULL DEFAULT 1,
    reason TEXT,
    effective_from TEXT,
    effective_until TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE,
    FOREIGN KEY (slot_id) REFERENCES time_slots(id) ON DELETE SET NULL,
    CONSTRAINT uq_teacher_availability UNIQUE (teacher_id, day_of_week, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_teacher_availability_teacher_id ON teacher_availability(teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_availability_teacher_day ON teacher_availability(teacher_id, day_of_week);

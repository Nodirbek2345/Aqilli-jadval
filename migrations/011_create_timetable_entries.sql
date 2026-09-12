PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS timetable_entries (
    id TEXT PRIMARY KEY NOT NULL,
    timetable_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    room_id TEXT NOT NULL,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    slot_id TEXT NOT NULL,
    is_locked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (timetable_id) REFERENCES timetables(id) ON DELETE CASCADE,
    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE,
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT,
    FOREIGN KEY (slot_id) REFERENCES time_slots(id) ON DELETE RESTRICT,
    CONSTRAINT uq_timetable_entries_room_slot UNIQUE (timetable_id, room_id, day_of_week, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_timetable_entries_timetable_id ON timetable_entries(timetable_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_time ON timetable_entries(timetable_id, day_of_week, slot_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_lesson_id ON timetable_entries(lesson_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_room_id ON timetable_entries(room_id);

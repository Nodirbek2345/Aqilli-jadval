PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY NOT NULL,
    institution_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    short_name TEXT,
    phone TEXT,
    email TEXT,
    department TEXT,
    min_hours_per_week INTEGER NOT NULL DEFAULT 0,
    max_hours_per_week INTEGER,
    preferred_days TEXT,
    preferred_slots TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_teachers_institution_id ON teachers(institution_id);
CREATE INDEX IF NOT EXISTS idx_teachers_full_name ON teachers(full_name);
CREATE INDEX IF NOT EXISTS idx_teachers_department ON teachers(department);
CREATE INDEX IF NOT EXISTS idx_teachers_is_deleted ON teachers(is_deleted);

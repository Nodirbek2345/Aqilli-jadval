PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS institutions (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    short_name TEXT,
    address TEXT,
    phone TEXT,
    email TEXT,
    academic_year TEXT NOT NULL,
    current_semester TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Asia/Tashkent',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_deleted INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_institutions_name ON institutions(name);
CREATE INDEX IF NOT EXISTS idx_institutions_is_deleted ON institutions(is_deleted);

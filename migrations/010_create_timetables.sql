PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS timetables (
    id TEXT PRIMARY KEY NOT NULL,
    institution_id TEXT NOT NULL,
    name TEXT NOT NULL,
    academic_year TEXT NOT NULL,
    semester TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    version INTEGER NOT NULL DEFAULT 1,
    parent_version_id TEXT,
    quality_score REAL,
    hard_conflicts INTEGER NOT NULL DEFAULT 0,
    soft_violations INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    published_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (parent_version_id) REFERENCES timetables(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_timetables_institution_id ON timetables(institution_id);
CREATE INDEX IF NOT EXISTS idx_timetables_status ON timetables(status);

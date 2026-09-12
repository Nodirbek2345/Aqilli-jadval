PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS optimization_runs (
    id TEXT PRIMARY KEY NOT NULL,
    timetable_id TEXT NOT NULL,
    mode TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    started_at TEXT NOT NULL,
    completed_at TEXT,
    iterations INTEGER,
    initial_score REAL,
    final_score REAL,
    initial_conflicts INTEGER,
    final_conflicts INTEGER,
    parameters TEXT,
    result_summary TEXT,
    FOREIGN KEY (timetable_id) REFERENCES timetables(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_optimization_runs_timetable_id ON optimization_runs(timetable_id);
CREATE INDEX IF NOT EXISTS idx_optimization_runs_status ON optimization_runs(status);

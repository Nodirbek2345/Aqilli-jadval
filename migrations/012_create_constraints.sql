PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS constraints (
    id TEXT PRIMARY KEY NOT NULL,
    institution_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    constraint_type TEXT NOT NULL,
    category TEXT,
    rule_type TEXT,
    parameters TEXT,
    priority TEXT NOT NULL DEFAULT 'medium',
    weight REAL NOT NULL DEFAULT 0.5,
    is_active INTEGER NOT NULL DEFAULT 1,
    entity_type TEXT,
    entity_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_constraints_institution_id ON constraints(institution_id);
CREATE INDEX IF NOT EXISTS idx_constraints_constraint_type ON constraints(constraint_type);
CREATE INDEX IF NOT EXISTS idx_constraints_entity_id ON constraints(entity_id);
CREATE INDEX IF NOT EXISTS idx_constraints_is_active ON constraints(is_active);

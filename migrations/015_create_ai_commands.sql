PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ai_commands (
    id TEXT PRIMARY KEY NOT NULL,
    institution_id TEXT,
    user_message TEXT NOT NULL,
    parsed_intent TEXT,
    structured_command TEXT,
    validation_result TEXT,
    execution_result TEXT,
    ai_explanation TEXT,
    status TEXT NOT NULL DEFAULT 'parsed',
    created_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ai_commands_inst_status ON ai_commands(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_ai_commands_created_at ON ai_commands(created_at);

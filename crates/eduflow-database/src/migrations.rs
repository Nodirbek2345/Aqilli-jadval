use sqlx::SqlitePool;
use anyhow::Result;

const MIGRATIONS: &[&str] = &[
    "CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY, name TEXT);",
    "CREATE TABLE IF NOT EXISTS institutions (id TEXT PRIMARY KEY, name TEXT, short_name TEXT, address TEXT, phone TEXT, email TEXT, academic_year TEXT, current_semester TEXT, timezone TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, institution_id TEXT, username TEXT, password_hash TEXT, full_name TEXT, email TEXT, role TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS teachers (id TEXT PRIMARY KEY, institution_id TEXT, full_name TEXT, short_name TEXT, phone TEXT, email TEXT, department TEXT, min_hours_per_week INTEGER, max_hours_per_week INTEGER, preferred_days TEXT, notes TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS teacher_availability (id TEXT PRIMARY KEY, teacher_id TEXT, day_of_week TEXT, slot_id TEXT, is_available BOOLEAN, reason TEXT, effective_from TEXT, effective_until TEXT, created_at TEXT);",
    "CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, institution_id TEXT, name TEXT, code TEXT, year INTEGER, department TEXT, shift TEXT, student_count INTEGER, parent_group_id TEXT, notes TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS subjects (id TEXT PRIMARY KEY, institution_id TEXT, name TEXT, short_name TEXT, code TEXT, subject_type TEXT, default_duration INTEGER, required_room_features TEXT, color TEXT, notes TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, institution_id TEXT, name TEXT, number TEXT, building TEXT, floor INTEGER, capacity INTEGER, room_type TEXT, features TEXT, is_active BOOLEAN, notes TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS time_slots (id TEXT PRIMARY KEY, institution_id TEXT, slot_number INTEGER, start_time TEXT, end_time TEXT, slot_type TEXT, label TEXT, created_at TEXT);",
    "CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, institution_id TEXT, subject_id TEXT, teacher_ids TEXT, primary_teacher_id TEXT, group_id TEXT, preferred_room_id TEXT, hours_per_week INTEGER, duration_slots INTEGER, lesson_type TEXT, workload_mode TEXT, teaching_mode TEXT, notes TEXT, created_at TEXT, updated_at TEXT, is_deleted BOOLEAN);",
    "CREATE TABLE IF NOT EXISTS timetables (id TEXT PRIMARY KEY, institution_id TEXT, name TEXT, academic_year TEXT, semester TEXT, status TEXT, version INTEGER, parent_version_id TEXT, quality_score REAL, hard_conflicts INTEGER, soft_violations INTEGER, created_by TEXT, published_at TEXT, created_at TEXT, updated_at TEXT);",
    "CREATE TABLE IF NOT EXISTS timetable_entries (id TEXT PRIMARY KEY, timetable_id TEXT, lesson_id TEXT, room_id TEXT, day_of_week TEXT, slot_id TEXT, is_locked BOOLEAN, created_at TEXT, updated_at TEXT);",
    "CREATE TABLE IF NOT EXISTS constraints (id TEXT PRIMARY KEY, institution_id TEXT, name TEXT, description TEXT, constraint_type TEXT, category TEXT, rule_type TEXT, parameters TEXT, priority TEXT, weight REAL, is_active BOOLEAN, entity_type TEXT, entity_id TEXT, created_at TEXT, updated_at TEXT);",
    "CREATE TABLE IF NOT EXISTS conflicts (id TEXT PRIMARY KEY, timetable_id TEXT, conflict_type TEXT, severity TEXT, entity_ids TEXT, entry_ids TEXT, description TEXT, suggested_fix TEXT, status TEXT, resolved_by TEXT, resolved_at TEXT, created_at TEXT);",
    "CREATE TABLE IF NOT EXISTS optimization_runs (id TEXT PRIMARY KEY, timetable_id TEXT, started_at TEXT, completed_at TEXT, status TEXT, initial_score REAL, final_score REAL, iterations INTEGER);",
    "CREATE TABLE IF NOT EXISTS ai_commands (id TEXT PRIMARY KEY, user_id TEXT, command TEXT, response TEXT, status TEXT, created_at TEXT);",
    "CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, entity_id TEXT, entity_type TEXT, action TEXT, changes TEXT, user_id TEXT, timestamp TEXT);",
    "CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, message TEXT, is_read BOOLEAN, created_at TEXT);",
    "CREATE TABLE IF NOT EXISTS backups (id TEXT PRIMARY KEY, file_path TEXT, size INTEGER, created_at TEXT, status TEXT);",
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, category TEXT, value TEXT, updated_at TEXT);"
];

pub async fn run_migrations(pool: &SqlitePool) -> Result<()> {
    for query in MIGRATIONS {
        sqlx::query(query).execute(pool).await?;
    }
    Ok(())
}

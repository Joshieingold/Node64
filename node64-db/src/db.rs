use rusqlite::{params, Connection};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::chess::movegen::legal_moves;
use crate::chess::san::{move_to_san, parse_san};
use crate::chess::{Board, START_FEN};
use crate::models::DatabaseInfo;
use crate::pgn;
use crate::zobrist::{hash_board, hash_to_i64};

const SCHEMA_SQL: &str = include_str!("../schema.sql");
pub const DB_EXTENSION: &str = "n64db";

/// Global app state: at most one database is open at a time, matching the
/// Node64 philosophy of a single "current database" per session.
pub struct DbState {
    pub inner: Mutex<Option<OpenDb>>,
}

pub struct OpenDb {
    pub conn: Connection,
    pub path: PathBuf,
}

impl Default for DbState {
    fn default() -> Self {
        DbState {
            inner: Mutex::new(None),
        }
    }
}

impl DbState {
    /// Open (or create) a database file and make it the current database,
    /// closing whatever was previously open.
    pub fn open(&self, path: &Path) -> Result<(), String> {
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|e| e.to_string())?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .map_err(|e| e.to_string())?;
        conn.execute_batch(SCHEMA_SQL).map_err(|e| e.to_string())?;
        run_migrations(&conn)?;

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "db lock poisoned".to_string())?;
        *guard = Some(OpenDb {
            conn,
            path: path.to_path_buf(),
        });
        Ok(())
    }

    pub fn close(&self) -> Result<(), String> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "db lock poisoned".to_string())?;
        *guard = None;
        Ok(())
    }

    pub fn current_path(&self) -> Option<PathBuf> {
        let guard = self.inner.lock().ok()?;
        guard.as_ref().map(|d| d.path.clone())
    }

    /// Run a closure with access to the currently open connection.
    pub fn with_conn<T>(
        &self,
        f: impl FnOnce(&Connection) -> Result<T, String>,
    ) -> Result<T, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "db lock poisoned".to_string())?;
        let db = guard
            .as_ref()
            .ok_or_else(|| "no database is currently open".to_string())?;
        f(&db.conn)
    }
}

/// Schema additions after the initial release need an explicit migration,
/// since `CREATE TABLE IF NOT EXISTS` in schema.sql won't add columns to a
/// table that already exists. Each ALTER is best-effort: SQLite has no
/// `ADD COLUMN IF NOT EXISTS`, so we just ignore "duplicate column" errors.
fn run_migrations(conn: &Connection) -> Result<(), String> {
    let _ = conn.execute("ALTER TABLE games ADD COLUMN opening_name TEXT", []);
    for column in [
        "analysis_depth INTEGER",
        "white_accuracy REAL",
        "black_accuracy REAL",
        "white_brilliant INTEGER NOT NULL DEFAULT 0",
        "white_best INTEGER NOT NULL DEFAULT 0",
        "white_excellent INTEGER NOT NULL DEFAULT 0",
        "white_good INTEGER NOT NULL DEFAULT 0",
        "white_inaccuracy INTEGER NOT NULL DEFAULT 0",
        "white_miss INTEGER NOT NULL DEFAULT 0",
        "white_mistake INTEGER NOT NULL DEFAULT 0",
        "white_blunder INTEGER NOT NULL DEFAULT 0",
        "black_brilliant INTEGER NOT NULL DEFAULT 0",
        "black_best INTEGER NOT NULL DEFAULT 0",
        "black_excellent INTEGER NOT NULL DEFAULT 0",
        "black_good INTEGER NOT NULL DEFAULT 0",
        "black_inaccuracy INTEGER NOT NULL DEFAULT 0",
        "black_miss INTEGER NOT NULL DEFAULT 0",
        "black_mistake INTEGER NOT NULL DEFAULT 0",
        "black_blunder INTEGER NOT NULL DEFAULT 0",
        "analyzed_at TEXT",
    ] {
        let _ = conn.execute(&format!("ALTER TABLE games ADD COLUMN {column}"), []);
    }
    ensure_hash_scheme(conn)
}

const HASH_SCHEME_VERSION: &str = "2";

/// Rebuild position hashes if the database was created with the older
/// scheme that hashed non-capturable en-passant squares. Rebuilding from the
/// stored PGNs also merges positions that differed only by an irrelevant
/// en-passant target.
fn ensure_hash_scheme(conn: &Connection) -> Result<(), String> {
    let current: Option<String> = conn
        .query_row(
            "SELECT value FROM db_meta WHERE key = 'hash_scheme'",
            [],
            |row| row.get(0),
        )
        .ok();
    if current.as_deref() == Some(HASH_SCHEME_VERSION) {
        return Ok(());
    }

    conn.execute_batch("BEGIN IMMEDIATE")
        .map_err(|e| e.to_string())?;
    let result = (|| -> Result<(), String> {
        rebuild_position_index(conn)?;
        conn.execute(
            "INSERT OR REPLACE INTO db_meta (key, value) VALUES ('hash_scheme', ?1)",
            params![HASH_SCHEME_VERSION],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })();
    match result {
        Ok(()) => conn.execute_batch("COMMIT").map_err(|e| e.to_string()),
        Err(error) => {
            let _ = conn.execute_batch("ROLLBACK");
            Err(error)
        }
    }
}

fn rebuild_position_index(conn: &Connection) -> Result<(), String> {
    let games: Vec<(i64, String)> = {
        let mut stmt = conn
            .prepare("SELECT id, pgn FROM games ORDER BY id")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?
    };

    conn.execute("DELETE FROM game_positions", [])
        .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM positions", [])
        .map_err(|e| e.to_string())?;

    let mut position_ids: HashMap<i64, i64> = HashMap::new();
    let mut insert_position = conn
        .prepare("INSERT INTO positions (zobrist_hash, fen) VALUES (?1, ?2)")
        .map_err(|e| e.to_string())?;
    let mut insert_game_position = conn
        .prepare(
            "INSERT INTO game_positions (game_id, ply, position_id, move_san)
             VALUES (?1, ?2, ?3, ?4)",
        )
        .map_err(|e| e.to_string())?;

    for (game_id, pgn_text) in games {
        let parsed = pgn::parse_game(&pgn_text)?;
        let start_fen = parsed.tag("FEN").unwrap_or(START_FEN);
        let mut board = Board::from_fen(start_fen).map_err(|e| e.to_string())?;
        let mut boards = vec![board.clone()];
        let mut sans = Vec::with_capacity(parsed.sans.len());

        for san in &parsed.sans {
            let mv = parse_san(&board, san).map_err(|e| format!("game {game_id}: {e}"))?;
            let legal = legal_moves(&board);
            sans.push(move_to_san(&board, &mv, &legal));
            board = board.apply(&mv);
            boards.push(board.clone());
        }

        for (ply, position_board) in boards.iter().enumerate() {
            let hash = hash_to_i64(hash_board(position_board));
            let position_id = match position_ids.get(&hash) {
                Some(&id) => id,
                None => {
                    insert_position
                        .execute(params![hash, position_board.to_fen()])
                        .map_err(|e| e.to_string())?;
                    let id = conn.last_insert_rowid();
                    position_ids.insert(hash, id);
                    id
                }
            };
            insert_game_position
                .execute(params![game_id, ply as i64, position_id, sans.get(ply)])
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Create a brand-new, empty database file at `path`. Fails if it already exists.
pub fn create_database(path: &Path) -> Result<(), String> {
    if path.exists() {
        return Err(format!("database already exists: {}", path.display()));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(SCHEMA_SQL).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_database(path: &Path) -> Result<(), String> {
    std::fs::remove_file(path).map_err(|e| e.to_string())?;
    // WAL/SHM sidecar files, if present
    let _ = std::fs::remove_file(path.with_extension(format!("{DB_EXTENSION}-wal")));
    let _ = std::fs::remove_file(path.with_extension(format!("{DB_EXTENSION}-shm")));
    Ok(())
}

pub fn rename_database(old_path: &Path, new_path: &Path) -> Result<(), String> {
    if new_path.exists() {
        return Err(format!(
            "a database already exists at: {}",
            new_path.display()
        ));
    }
    std::fs::rename(old_path, new_path).map_err(|e| e.to_string())
}

/// List every .n64db file in the Databases directory.
pub fn list_databases(
    dir: &Path,
    currently_open: Option<&Path>,
) -> Result<Vec<DatabaseInfo>, String> {
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some(DB_EXTENSION) {
            continue;
        }
        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let name = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("unknown")
            .to_string();
        let is_open = currently_open == Some(path.as_path());

        let (game_count, position_count) = match Connection::open(&path) {
            Ok(conn) => {
                let games: i64 = conn
                    .query_row("SELECT COUNT(*) FROM games", [], |r| r.get(0))
                    .unwrap_or(0);
                let positions: i64 = conn
                    .query_row("SELECT COUNT(*) FROM positions", [], |r| r.get(0))
                    .unwrap_or(0);
                (games, positions)
            }
            Err(_) => (0, 0),
        };

        out.push(DatabaseInfo {
            name,
            path: path.to_string_lossy().to_string(),
            size_bytes,
            game_count,
            position_count,
            is_open,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

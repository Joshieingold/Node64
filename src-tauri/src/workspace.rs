//! Workspace and file handling. All filesystem access for the UI goes through
//! these commands; the frontend never constructs paths or parses PGN text.

use crate::pgn::{
    parse_headers, split_database, strip_movetext, DocumentKind, DocumentRecord, PgnGame,
    PgnHeaders,
};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_TREE_DEPTH: usize = 12;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExplorerNode {
    pub name: String,
    pub path: String,
    pub is_directory: bool,
    pub children: Vec<ExplorerNode>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDocumentPayload {
    pub path: Option<String>,
    pub destination: Option<String>,
    pub name: Option<String>,
    pub file_type: Option<String>,
    pub headers: PgnHeaders,
    pub movetext: String,
    #[serde(default)]
    pub games: Option<Vec<PgnGame>>,
}

fn io_err(context: &str, err: impl std::fmt::Display) -> String {
    format!("{}: {}", context, err)
}

/// Reject path separators, hidden names, and characters unsafe on Windows.
pub fn validate_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("Invalid file or folder name".into());
    }
    if trimmed.starts_with('.') {
        return Err("Names cannot start with a dot".into());
    }
    if trimmed.chars().any(|c| {
        c.is_control() || matches!(c, '/' | '\\' | ':' | '<' | '>' | '"' | '|' | '?' | '*')
    }) {
        return Err("Name contains invalid characters".into());
    }
    Ok(trimmed.to_string())
}

fn with_extension(name: &str, kind: DocumentKind) -> String {
    let suffix = format!(".{}", kind.extension());
    if name.to_ascii_lowercase().ends_with(&suffix) {
        name.to_string()
    } else {
        format!("{}.{}", name, kind.extension())
    }
}

fn ensure_parent_dir(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| io_err(&format!("Cannot create directory {}", parent.display()), e))?;
    }
    Ok(())
}

/// Build a sorted Explorer tree. Unreadable entries, symlinks and hidden files
/// are skipped rather than aborting or panicking the whole listing.
pub fn build_tree(path: &Path, depth: usize) -> Result<ExplorerNode, String> {
    let meta = fs::symlink_metadata(path)
        .map_err(|e| io_err(&format!("Cannot read {}", path.display()), e))?;
    let name = path
        .file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .to_string();
    let mut node = ExplorerNode {
        name,
        path: path.to_string_lossy().to_string(),
        is_directory: meta.is_dir(),
        children: Vec::new(),
    };

    if !meta.is_dir() || depth >= MAX_TREE_DEPTH {
        return Ok(node);
    }

    let mut entries: Vec<(PathBuf, bool)> = fs::read_dir(path)
        .map_err(|e| io_err(&format!("Cannot list {}", path.display()), e))?
        .flatten()
        .filter_map(|entry| {
            let file_name = entry.file_name();
            let name = file_name.to_string_lossy();
            if name.starts_with('.') {
                return None;
            }
            // symlink_metadata avoids following symlink loops.
            let meta = fs::symlink_metadata(entry.path()).ok()?;
            if meta.file_type().is_symlink() {
                return None;
            }
            Some((entry.path(), meta.is_dir()))
        })
        .collect();

    entries.sort_by(|(a, a_dir), (b, b_dir)| {
        b_dir.cmp(a_dir).then_with(|| {
            a.file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .to_lowercase()
                .cmp(
                    &b.file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_lowercase(),
                )
        })
    });

    for (child_path, is_dir) in entries {
        if is_dir {
            if let Ok(child) = build_tree(&child_path, depth + 1) {
                node.children.push(child);
            }
        } else {
            node.children.push(ExplorerNode {
                name: child_path
                    .file_name()
                    .unwrap_or(child_path.as_os_str())
                    .to_string_lossy()
                    .to_string(),
                path: child_path.to_string_lossy().to_string(),
                is_directory: false,
                children: Vec::new(),
            });
        }
    }
    Ok(node)
}

fn default_workspace_root() -> Result<PathBuf, String> {
    if let Ok(root) = std::env::var("NODE64_WORKSPACE") {
        if !root.trim().is_empty() {
            return Ok(PathBuf::from(root));
        }
    }
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .ok_or("Cannot determine home directory")?;
    Ok(PathBuf::from(home).join("Documents").join("Node64"))
}

#[tauri::command]
pub fn get_workspace_root() -> Result<String, String> {
    let root = default_workspace_root()?;
    fs::create_dir_all(&root)
        .map_err(|e| io_err(&format!("Cannot create workspace {}", root.display()), e))?;
    Ok(root.to_string_lossy().to_string())
}

#[tauri::command]
pub fn list_directory(path: String) -> Result<ExplorerNode, String> {
    build_tree(Path::new(&path), 0)
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| io_err(&format!("Cannot read {}", path), e))
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    ensure_parent_dir(&target)?;
    fs::write(&target, contents).map_err(|e| io_err(&format!("Cannot write {}", path), e))
}

#[tauri::command]
pub fn create_directory(destination: String, name: String) -> Result<String, String> {
    let name = validate_name(&name)?;
    let target = Path::new(&destination).join(name);
    if target.exists() {
        return Err(format!("{} already exists", target.display()));
    }
    fs::create_dir_all(&target)
        .map_err(|e| io_err(&format!("Cannot create {}", target.display()), e))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_file(
    destination: String,
    name: String,
    file_type: String,
    pgn: String,
) -> Result<String, String> {
    let name = validate_name(&name)?;
    let kind = DocumentKind::from_label(&file_type);
    let target = Path::new(&destination).join(with_extension(&name, kind));
    if target.exists() {
        return Err(format!("{} already exists", target.display()));
    }
    ensure_parent_dir(&target)?;
    let contents = if pgn.trim().is_empty() {
        PgnHeaders::default().to_pgn("")
    } else {
        pgn
    };
    fs::write(&target, contents)
        .map_err(|e| io_err(&format!("Cannot write {}", target.display()), e))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn delete_path(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    let meta =
        fs::symlink_metadata(target).map_err(|e| io_err(&format!("Cannot read {}", path), e))?;
    if meta.is_dir() {
        fs::remove_dir_all(target)
    } else {
        fs::remove_file(target)
    }
    .map_err(|e| io_err(&format!("Cannot delete {}", path), e))
}

#[tauri::command]
pub fn rename_path(old_path: String, new_path: String) -> Result<String, String> {
    let from = Path::new(&old_path);
    let target = Path::new(&new_path);
    let name = target
        .file_name()
        .ok_or("Invalid destination path")?
        .to_string_lossy();
    validate_name(&name)?;
    if target.exists() {
        return Err(format!("{} already exists", new_path));
    }
    ensure_parent_dir(target)?;
    fs::rename(from, target).map_err(|e| io_err(&format!("Cannot rename {}", old_path), e))?;
    Ok(new_path)
}

#[tauri::command]
pub fn load_document(path: String) -> Result<DocumentRecord, String> {
    let text = read_text_file(path.clone())?;
    let file_path = Path::new(&path);
    Ok(DocumentRecord {
        name: file_path
            .file_name()
            .unwrap_or(file_path.as_os_str())
            .to_string_lossy()
            .to_string(),
        kind: DocumentKind::from_path(file_path),
        headers: parse_headers(&text),
        movetext: strip_movetext(&text),
        path,
    })
}

#[tauri::command]
pub fn load_database(path: String) -> Result<Vec<PgnGame>, String> {
    let text = read_text_file(path)?;
    Ok(split_database(&text))
}

#[tauri::command]
pub fn save_document(payload: SaveDocumentPayload) -> Result<String, String> {
    let contents = match payload.games.as_ref().filter(|games| !games.is_empty()) {
        Some(games) => games
            .iter()
            .map(|game| game.headers.to_pgn(&game.movetext))
            .collect::<Vec<_>>()
            .join("\n"),
        None => payload.headers.to_pgn(&payload.movetext),
    };
    let target = if let Some(path) = payload.path.filter(|p| !p.is_empty()) {
        PathBuf::from(path)
    } else {
        let destination = payload.destination.ok_or("Missing destination directory")?;
        let name = validate_name(&payload.name.unwrap_or_default())?;
        let kind = payload
            .file_type
            .as_deref()
            .map(DocumentKind::from_label)
            .unwrap_or(DocumentKind::Analysis);
        Path::new(&destination).join(with_extension(&name, kind))
    };
    ensure_parent_dir(&target)?;
    fs::write(&target, contents)
        .map_err(|e| io_err(&format!("Cannot write {}", target.display()), e))?;
    Ok(target.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(label: &str) -> PathBuf {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "node64-test-{}-{}-{}",
            label,
            std::process::id(),
            id
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn validates_names() {
        assert!(validate_name("My Repertoire").is_ok());
        assert!(validate_name("../escape").is_err());
        assert!(validate_name("a/b").is_err());
        assert!(validate_name(".hidden").is_err());
        assert!(validate_name("  ").is_err());
    }

    #[test]
    fn tree_is_sorted_and_skips_hidden() {
        let root = temp_dir("tree");
        fs::create_dir_all(root.join("b_folder")).unwrap();
        fs::write(root.join("z.pgn"), "").unwrap();
        fs::write(root.join("a.pgn"), "").unwrap();
        fs::write(root.join(".hidden"), "").unwrap();

        let tree = build_tree(&root, 0).unwrap();
        let names: Vec<&str> = tree.children.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, vec!["b_folder", "a.pgn", "z.pgn"]);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn save_and_load_document_round_trip() {
        let root = temp_dir("save");
        let mut headers = PgnHeaders::default();
        headers.white_name = "Alice".into();
        headers.black_name = "Bob".into();
        let target = root.join("game.rpgn");
        let path = save_document(SaveDocumentPayload {
            path: Some(target.to_string_lossy().to_string()),
            destination: None,
            name: None,
            file_type: None,
            headers: headers.clone(),
            movetext: "1. e4 e5 *".into(),
            games: None,
        })
        .unwrap();
        let record = load_document(path).unwrap();
        assert_eq!(record.kind, DocumentKind::Repertoire);
        assert_eq!(record.headers.white_name, "Alice");
        assert_eq!(record.headers.black_name, "Bob");
        assert_eq!(record.movetext, "1. e4 e5 *");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn save_and_load_multi_game_document() {
        let root = temp_dir("multisave");
        let mut first = PgnHeaders::default();
        first.white_name = "Alice".into();
        let mut second = PgnHeaders::default();
        second.white_name = "Carol".into();
        let target = root.join("games.pgn");
        let path = save_document(SaveDocumentPayload {
            path: Some(target.to_string_lossy().to_string()),
            destination: None,
            name: None,
            file_type: None,
            headers: PgnHeaders::default(),
            movetext: String::new(),
            games: Some(vec![
                PgnGame {
                    headers: first,
                    movetext: "1. e4 *".into(),
                },
                PgnGame {
                    headers: second,
                    movetext: "1. d4 *".into(),
                },
            ]),
        })
        .unwrap();
        let games = load_database(path).unwrap();
        assert_eq!(games.len(), 2);
        assert_eq!(games[0].headers.white_name, "Alice");
        assert_eq!(games[1].headers.white_name, "Carol");
        assert_eq!(games[1].movetext, "1. d4 *");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn create_rename_delete_path() {
        let root = temp_dir("ops");
        let root_str = root.to_string_lossy().to_string();
        let created = create_file(
            root_str.clone(),
            "Test".into(),
            "Analysis".into(),
            "".into(),
        )
        .unwrap();
        assert!(created.ends_with("Test.pgn"));
        let renamed = rename_path(
            created,
            root.join("Renamed.pgn").to_string_lossy().to_string(),
        )
        .unwrap();
        assert!(renamed.ends_with("Renamed.pgn"));
        delete_path(renamed).unwrap();
        assert!(!root.join("Renamed.pgn").exists());
        fs::remove_dir_all(root).unwrap();
    }
}

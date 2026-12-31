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

pub fn default_databases_dir(workspace_root: &Path) -> PathBuf {
    workspace_root.join(".node64").join("databases")
}

#[tauri::command]
pub fn get_workspace_root() -> Result<String, String> {
    let root = default_workspace_root()?;
    fs::create_dir_all(&root)
        .map_err(|e| io_err(&format!("Cannot create workspace {}", root.display()), e))?;
    Ok(root.to_string_lossy().to_string())
}

#[tauri::command]
pub fn get_databases_dir() -> Result<String, String> {
    let root = default_workspace_root()?;
    let dir = default_databases_dir(&root);
    fs::create_dir_all(&dir).map_err(|e| {
        io_err(
            &format!("Cannot create database directory {}", dir.display()),
            e,
        )
    })?;
    Ok(dir.to_string_lossy().to_string())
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
pub fn parse_pgn_text(text: String) -> Result<Vec<PgnGame>, String> {
    Ok(split_database(&text))
}

fn sanitize_file_component(value: &str) -> Option<String> {
    let cleaned: String = value
        .trim()
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '/' | '\\' | ':' | '<' | '>' | '"' | '|' | '?' | '*') {
                ' '
            } else {
                c
            }
        })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut trimmed = collapsed
        .trim_matches(|c: char| c == '.' || c == ' ')
        .to_string();
    if trimmed.chars().count() > 80 {
        trimmed = trimmed.chars().take(80).collect::<String>();
        trimmed = trimmed
            .trim_end_matches(|c: char| c == '.' || c == ' ')
            .to_string();
    }
    if trimmed.is_empty() || trimmed == "-" {
        None
    } else {
        Some(trimmed)
    }
}

fn player_name_component(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed == "?"
        || trimmed == "-"
        || trimmed.eq_ignore_ascii_case("unknown")
    {
        None
    } else {
        sanitize_file_component(trimmed)
    }
}

fn decoupled_game_stem(stem: &str, game: &PgnGame, index: usize) -> String {
    let source = sanitize_file_component(stem).unwrap_or_else(|| "game".to_string());
    let white = player_name_component(&game.headers.white_name);
    let black = player_name_component(&game.headers.black_name);
    let pairing = match (white, black) {
        (Some(white), Some(black)) => format!("{} vs {}", white, black),
        (Some(white), None) => format!("{} vs Unknown", white),
        (None, Some(black)) => format!("Unknown vs {}", black),
        (None, None) => format!("Game {}", index + 1),
    };
    format!("{} - {}", source, pairing)
}

fn unique_target_path(dir: &Path, stem: &str, extension: &str) -> PathBuf {
    let first = dir.join(format!("{}.{}", stem, extension));
    if !first.exists() {
        return first;
    }
    let mut suffix = 2;
    loop {
        let candidate = dir.join(format!("{}-{}.{}", stem, suffix, extension));
        if !candidate.exists() {
            return candidate;
        }
        suffix += 1;
    }
}

/// Concatenate two or more PGN files into a new multi-game PGN. With
/// `delete_sources` the source files are removed only after the combined file
/// has been written successfully.
#[tauri::command]
pub fn combine_pgn_files(
    paths: Vec<String>,
    destination: Option<String>,
    name: Option<String>,
    delete_sources: bool,
) -> Result<String, String> {
    if paths.len() < 2 {
        return Err("Select at least two PGN files to combine".into());
    }

    let mut combined = String::new();
    for (index, raw_path) in paths.iter().enumerate() {
        let text = fs::read_to_string(raw_path)
            .map_err(|e| io_err(&format!("Cannot read {}", raw_path), e))?;
        if index > 0 {
            combined.push('\n');
        }
        combined.push_str(text.trim_end());
        combined.push('\n');
    }

    let dest = match destination.filter(|value| !value.trim().is_empty()) {
        Some(value) => PathBuf::from(value),
        None => Path::new(&paths[0])
            .parent()
            .map(PathBuf::from)
            .ok_or("Cannot determine destination directory")?,
    };
    ensure_parent_dir(&dest)?;

    let requested_name = name
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "combined".to_string());
    let validated = validate_name(&requested_name)?;
    let stem = if validated.to_ascii_lowercase().ends_with(".pgn") {
        validated[..validated.len() - 4].to_string()
    } else {
        validated
    };
    let target = unique_target_path(&dest, &stem, "pgn");
    fs::write(&target, combined)
        .map_err(|e| io_err(&format!("Cannot write {}", target.display()), e))?;

    if delete_sources {
        for raw_path in &paths {
            let source = Path::new(raw_path);
            if source != target.as_path() {
                fs::remove_file(source)
                    .map_err(|e| io_err(&format!("Cannot delete {}", raw_path), e))?;
            }
        }
    }

    Ok(target.to_string_lossy().to_string())
}

/// Split a multi-game PGN into one file per game. Returns the new paths. With
/// `delete_source` the original file is removed after every split file has been
/// written.
#[tauri::command]
pub fn decouple_pgn_file(
    path: String,
    destination: Option<String>,
    delete_source: bool,
) -> Result<Vec<String>, String> {
    let source = PathBuf::from(&path);
    let text =
        fs::read_to_string(&source).map_err(|e| io_err(&format!("Cannot read {}", path), e))?;
    let games = split_database(&text);
    if games.len() < 2 {
        return Err("PGN contains fewer than two games; nothing to decouple".into());
    }

    let dest_dir = match destination.filter(|value| !value.trim().is_empty()) {
        Some(value) => PathBuf::from(value),
        None => source
            .parent()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(".")),
    };
    ensure_parent_dir(&dest_dir)?;

    let stem = source
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("game");
    let mut created: Vec<PathBuf> = Vec::new();
    for (index, game) in games.iter().enumerate() {
        let base = decoupled_game_stem(stem, game, index);
        let target = unique_target_path(&dest_dir, &base, "pgn");
        let contents = game.headers.to_pgn(&game.movetext);
        if let Err(err) = fs::write(&target, contents) {
            for path in &created {
                let _ = fs::remove_file(path);
            }
            return Err(io_err(&format!("Cannot write {}", target.display()), err));
        }
        created.push(target);
    }

    if delete_source {
        fs::remove_file(&source).map_err(|e| io_err(&format!("Cannot delete {}", path), e))?;
    }

    Ok(created
        .into_iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect())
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
    fn databases_dir_is_hidden_under_workspace() {
        let root = temp_dir("databases-dir");
        assert_eq!(
            default_databases_dir(&root),
            root.join(".node64").join("databases")
        );
        fs::remove_dir_all(root).unwrap();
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
    fn combines_pgn_files_as_copy_then_destructive() {
        let root = temp_dir("combine");
        let first = root.join("first.pgn");
        let second = root.join("second.pgn");
        fs::write(
            &first,
            "[Event \"First\"]\n[White \"Alice\"]\n[Black \"Bob\"]\n[Result \"1-0\"]\n\n1. e4 e5 2. Nf3 *\n",
        )
        .unwrap();
        fs::write(
            &second,
            "[Event \"Second\"]\n[White \"Carol\"]\n[Black \"Dave\"]\n[Result \"0-1\"]\n\n1. d4 d5 *\n",
        )
        .unwrap();

        let copy = combine_pgn_files(
            vec![
                first.to_string_lossy().to_string(),
                second.to_string_lossy().to_string(),
            ],
            Some(root.to_string_lossy().to_string()),
            Some("combined".into()),
            false,
        )
        .unwrap();
        assert!(copy.ends_with("combined.pgn"));
        assert!(first.exists() && second.exists());
        let games = load_database(copy.clone()).unwrap();
        assert_eq!(games.len(), 2);
        assert_eq!(games[0].headers.white_name, "Alice");
        assert_eq!(games[1].headers.white_name, "Carol");

        let moved = combine_pgn_files(
            vec![
                first.to_string_lossy().to_string(),
                second.to_string_lossy().to_string(),
            ],
            Some(root.to_string_lossy().to_string()),
            Some("combined".into()),
            true,
        )
        .unwrap();
        assert!(moved.ends_with("combined-2.pgn"));
        assert!(!first.exists() && !second.exists());
        assert!(Path::new(&copy).exists());
        assert_eq!(load_database(moved).unwrap().len(), 2);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn decouples_multi_game_pgn_as_copy_then_destructive() {
        let root = temp_dir("decouple");
        let source = root.join("tournament.pgn");
        fs::write(
            &source,
            "[Event \"Round 1\"]\n[White \"Alice\"]\n[Black \"Bob\"]\n[Result \"1-0\"]\n\n1. e4 *\n\n[Event \"Round 2\"]\n[White \"Carol\"]\n[Black \"Dave\"]\n[Result \"0-1\"]\n\n1. d4 *\n",
        )
        .unwrap();
        let copy_outputs =
            decouple_pgn_file(source.to_string_lossy().to_string(), None, false).unwrap();
        assert_eq!(copy_outputs.len(), 2);
        assert!(copy_outputs[0].ends_with("tournament - Alice vs Bob.pgn"));
        assert!(copy_outputs[1].ends_with("tournament - Carol vs Dave.pgn"));
        assert!(source.exists());
        for output in &copy_outputs {
            assert_eq!(load_database(output.clone()).unwrap().len(), 1);
        }

        let moved_outputs =
            decouple_pgn_file(source.to_string_lossy().to_string(), None, true).unwrap();
        assert_eq!(moved_outputs.len(), 2);
        assert!(!source.exists());
        assert_eq!(load_database(moved_outputs[0].clone()).unwrap().len(), 1);

        let single = root.join("single.pgn");
        fs::write(&single, "[Event \"One\"]\n\n1. e4 *\n").unwrap();
        assert!(decouple_pgn_file(single.to_string_lossy().to_string(), None, false).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn decoupled_names_are_sanitized_and_have_fallbacks() {
        let root = temp_dir("decouple-names");
        let source = root.join("games.pgn");
        fs::write(
            &source,
            "[Event \"Round 1\"]\n[White \"Alice / Bob\"]\n[Black \"Carol: Dave\"]\n\n1. e4 *\n\n[Event \"Round 2\"]\n[White \"?\"]\n[Black \"?\"]\n\n1. d4 *\n",
        )
        .unwrap();
        let outputs = decouple_pgn_file(source.to_string_lossy().to_string(), None, false).unwrap();
        assert_eq!(outputs.len(), 2);
        assert!(outputs[0].ends_with("games - Alice Bob vs Carol Dave.pgn"));
        assert!(outputs[1].ends_with("games - Game 2.pgn"));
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

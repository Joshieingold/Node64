use node64_db::chess::board::{Board, START_FEN};
use node64_db::chess::san::parse_san;
use node64_db::db;
use node64_db::explorer;
use node64_db::import;
use node64_db::players;
use node64_db::util::new_uuid_v4;
use node64_db::zobrist::hash_board;

#[test]
fn fen_roundtrip() {
    let b = Board::from_fen(START_FEN).unwrap();
    assert_eq!(b.to_fen(), START_FEN);
}

#[test]
fn play_scholars_mate_and_hash_is_stable() {
    let mut b = Board::from_fen(START_FEN).unwrap();
    for san in ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"] {
        let mv = parse_san(&b, san).expect(san);
        b = b.apply(&mv);
    }
    let h1 = hash_board(&b);
    let b2 = Board::from_fen(&b.to_fen()).unwrap();
    let h2 = hash_board(&b2);
    assert_eq!(h1, h2, "hash must be stable across FEN round-trip");
}

#[test]
fn castling_and_en_passant_replay() {
    let mut b = Board::from_fen(START_FEN).unwrap();
    let moves = [
        "e4", "e6", "Nf3", "d5", "Nc3", "Nf6", "e5", "Nfd7", "d4", "c5", "Be2", "Nc6", "O-O",
    ];
    for san in moves {
        let mv = parse_san(&b, san).expect(san);
        b = b.apply(&mv);
    }
    assert_eq!(
        b.to_fen().split(' ').next().unwrap(),
        "r1bqkb1r/pp1n1ppp/2n1p3/2ppP3/3P4/2N2N2/PPP1BPPP/R1BQ1RK1"
    );
}

#[test]
fn import_and_search_roundtrip() {
    let dir = std::env::temp_dir().join(format!("node64_test_{}", new_uuid_v4()));
    let path = dir.join("test.n64db");
    db::create_database(&path).unwrap();
    let conn = rusqlite::Connection::open(&path).unwrap();

    let pgn = r#"[Event "Test Event"]
[Site "Test"]
[Date "2024.01.01"]
[Round "1"]
[White "Carlsen, Magnus"]
[Black "Nepomniachtchi, Ian"]
[Result "1-0"]
[ECO "B90"]
[WhiteElo "2830"]
[BlackElo "2790"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 1-0
"#;

    let summary = import::import_pgn_text(&conn, pgn, "test").unwrap();
    assert_eq!(summary.imported, 1);
    assert_eq!(summary.failed, 0);

    // re-importing the same PGN should be skipped (fresh UUID each time
    // since none was tagged, so this checks fingerprint-based dedup)
    let summary2 = import::import_pgn_text(&conn, pgn, "test").unwrap();
    assert_eq!(summary2.imported, 0);
    assert_eq!(summary2.skipped_duplicates, 1);

    let game_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM games", [], |r| r.get(0))
        .unwrap();
    assert_eq!(game_count, 1);

    let position_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM positions", [], |r| r.get(0))
        .unwrap();
    assert!(position_count > 5);

    let _ = std::fs::remove_file(&path);
}

#[test]
fn imports_annotated_games_and_does_not_skip_distinct_same_length_games() {
    let dir = std::env::temp_dir().join(format!("node64_annotated_test_{}", new_uuid_v4()));
    let path = dir.join("test.n64db");
    db::create_database(&path).unwrap();
    let conn = rusqlite::Connection::open(&path).unwrap();

    let pgn = r#"[Event "Annotated"]
[White "Alpha"]
[Black "Beta"]
[Date "2024.01.01"]
[Result "1-0"]

1. e4! (1. d4 d5) e5?! 2. Nf3 Nc6 $1 3. Bb5 a6 1-0

[White "Alpha"]
[Black "Beta"]
[Date "2024.01.01"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 0-1

[White "Gamma"]
[Black "Delta"]
[Result "*"]

1. d4 d5 2. c4 e6 *
"#;
    let summary = import::import_pgn_text(&conn, pgn, "test").unwrap();
    assert_eq!(summary.imported, 3);
    assert_eq!(summary.failed, 0);

    let game_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM games", [], |r| r.get(0))
        .unwrap();
    assert_eq!(game_count, 3);

    let explorer = explorer::explore(&conn, None).unwrap();
    assert_eq!(explorer.position_games, 3);
    assert!(explorer.moves.iter().any(|m| m.san == "e4" && m.games == 2));
    assert!(explorer.moves.iter().any(|m| m.san == "d4" && m.games == 1));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn opening_legacy_database_rebuilds_position_hashes() {
    let dir = std::env::temp_dir().join(format!("node64_migration_test_{}", new_uuid_v4()));
    let path = dir.join("legacy.n64db");
    db::create_database(&path).unwrap();
    let conn = rusqlite::Connection::open(&path).unwrap();
    let pgn = r#"[Event "Game 1"]
[White "Alpha"]
[Black "Beta"]
[Result "1-0"]

1. e4 e5 1-0

[Event "Game 2"]
[White "Gamma"]
[Black "Delta"]
[Result "0-1"]

1. e4 c5 0-1
"#;
    import::import_pgn_text(&conn, pgn, "test").unwrap();
    // Simulate a database written with the old en-passant hash scheme:
    // no hash_scheme marker and stale position hashes.
    conn.execute("UPDATE positions SET zobrist_hash = zobrist_hash + 1", [])
        .unwrap();
    drop(conn);

    let state = db::DbState::default();
    state.open(&path).unwrap();
    let explorer = state
        .with_conn(|conn| {
            explorer::explore(
                conn,
                Some("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"),
            )
        })
        .unwrap();
    assert_eq!(explorer.position_games, 2);
    assert_eq!(explorer.total_games, 2);
    assert!(explorer.moves.iter().any(|m| m.san == "e5"));
    assert!(explorer.moves.iter().any(|m| m.san == "c5"));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn searches_players_and_aggregates_their_statistics() {
    let dir = std::env::temp_dir().join(format!("node64_players_test_{}", new_uuid_v4()));
    let path = dir.join("test.n64db");
    db::create_database(&path).unwrap();
    let conn = rusqlite::Connection::open(&path).unwrap();

    let pgn = r#"[Event "Game 1"]
[White "Magnus Carlsen"]
[Black "Ian Nepomniachtchi"]
[WhiteElo "2850"]
[BlackElo "2790"]
[Date "2024.01.03"]
[ECO "B90"]
[Opening "Sicilian Defense"]
[Result "1-0"]

1. e4 c5 1-0

[Event "Game 2"]
[White "Hikaru Nakamura"]
[Black "Magnus Carlsen"]
[WhiteElo "2800"]
[BlackElo "2860"]
[Date "2024.01.02"]
[ECO "C50"]
[Opening "Italian Game"]
[Result "0-1"]

1. e4 e5 0-1

[Event "Game 3"]
[White "Magnus Carlsen"]
[Black "Ian Nepomniachtchi"]
[WhiteElo "2850"]
[BlackElo "2790"]
[Date "2024.01.01"]
[ECO "B90"]
[Opening "Sicilian Defense"]
[Result "1/2-1/2"]

1. e4 c5 1/2-1/2
"#;
    let summary = import::import_pgn_text(&conn, pgn, "test").unwrap();
    assert_eq!(summary.imported, 3);
    assert_eq!(summary.failed, 0);

    let matches = players::list_players(&conn, Some("carl"), None).unwrap();
    assert_eq!(matches.len(), 1);
    let carlsen = &matches[0];
    assert_eq!(carlsen.name, "Magnus Carlsen");
    assert_eq!(carlsen.max_elo, Some(2860));
    assert_eq!(carlsen.record.games, 3);
    assert_eq!(carlsen.record.wins, 2);
    assert_eq!(carlsen.record.draws, 1);
    assert_eq!(carlsen.record.losses, 0);
    assert_eq!(carlsen.record.score, 2.5);
    assert!((carlsen.record.score_pct - 83.3333).abs() < 0.01);

    let profile = players::player_profile(&conn, "Magnus Carlsen").unwrap();
    assert_eq!(profile.record.games, 3);
    assert_eq!(profile.white.games, 2);
    assert_eq!(profile.white.wins, 1);
    assert_eq!(profile.white.draws, 1);
    assert_eq!(profile.black.games, 1);
    assert_eq!(profile.black.wins, 1);
    assert_eq!(profile.openings.len(), 2);
    let sicilian = profile
        .openings
        .iter()
        .find(|opening| opening.label == "B90 Sicilian Defense")
        .unwrap();
    assert_eq!(sicilian.record.games, 2);
    assert_eq!(sicilian.record.wins, 1);
    assert_eq!(sicilian.record.draws, 1);
    let ian = profile
        .opponents
        .iter()
        .find(|opponent| opponent.name == "Ian Nepomniachtchi")
        .unwrap();
    assert_eq!(ian.record.games, 2);
    assert_eq!(profile.opponents.len(), 2);
    assert_eq!(profile.game_list.len(), 3);
    assert_eq!(profile.game_list[0].event.as_deref(), Some("Game 1"));
    assert!(players::player_profile(&conn, "Nobody").is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn explorer_aggregates_moves_and_reports_position_presence() {
    let dir = std::env::temp_dir().join(format!("node64_explorer_test_{}", new_uuid_v4()));
    let path = dir.join("test.n64db");
    db::create_database(&path).unwrap();
    let conn = rusqlite::Connection::open(&path).unwrap();

    let pgn = r#"[Event "Game 1"]
[White "Alpha"]
[Black "Beta"]
[Result "1-0"]

1. e4 e5 1-0

[Event "Game 2"]
[White "Gamma"]
[Black "Delta"]
[Result "1/2-1/2"]

1. e4 c5 1/2-1/2

[Event "Game 3"]
[White "Epsilon"]
[Black "Zeta"]
[Result "0-1"]

1. d4 d5 0-1
"#;
    let summary = import::import_pgn_text(&conn, pgn, "test").unwrap();
    assert_eq!(summary.imported, 3);

    let start = explorer::explore(&conn, None).unwrap();
    assert_eq!(start.position_games, 3);
    assert_eq!(start.total_games, 3);
    let e4 = start.moves.iter().find(|m| m.san == "e4").unwrap();
    assert_eq!(e4.games, 2);
    assert_eq!(e4.white_wins, 1);
    assert_eq!(e4.draws, 1);
    assert_eq!(e4.black_wins, 0);
    let d4 = start.moves.iter().find(|m| m.san == "d4").unwrap();
    assert_eq!(d4.games, 1);
    assert_eq!(d4.black_wins, 1);

    let after_e4 = explorer::explore_after_sequence(&conn, "1.e4").unwrap();
    assert_eq!(after_e4.position_games, 2);
    assert_eq!(after_e4.total_games, 2);
    assert!(after_e4.moves.iter().any(|m| m.san == "e5"));
    assert!(after_e4.moves.iter().any(|m| m.san == "c5"));

    // FENs produced by frontends like chess.js omit a non-capturable
    // en-passant square after 1.e4; the explorer must still match it.
    let external_e4_fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    let after_e4_fen = explorer::explore(&conn, Some(external_e4_fen)).unwrap();
    assert_eq!(after_e4_fen.position_games, 2);
    assert_eq!(after_e4_fen.total_games, 2);
    assert!(after_e4_fen.moves.iter().any(|m| m.san == "e5"));
    assert!(after_e4_fen.moves.iter().any(|m| m.san == "c5"));

    let mut board = Board::from_fen(START_FEN).unwrap();
    for san in ["e4", "e5"] {
        let mv = parse_san(&board, san).unwrap();
        board = board.apply(&mv);
    }
    let final_position = explorer::explore(&conn, Some(&board.to_fen())).unwrap();
    assert_eq!(final_position.position_games, 1);
    assert_eq!(final_position.total_games, 0);
    assert!(final_position.moves.is_empty());

    let games = explorer::representative_games(&conn, START_FEN, 10).unwrap();
    assert_eq!(games.len(), 3);

    let missing = explorer::explore(&conn, Some("4k3/8/8/8/8/8/8/4K3 w - - 0 1")).unwrap();
    assert_eq!(missing.position_games, 0);
    assert_eq!(missing.total_games, 0);
    assert!(missing.moves.is_empty());

    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_dir_all(&dir);
}

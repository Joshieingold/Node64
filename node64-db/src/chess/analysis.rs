//! Heavy chess calculations exposed to the UI: legal move generation,
//! check detection, and move classification (including sacrifice search).

use serde::{Deserialize, Serialize};

use super::board::{Board, MoveSpec};
use super::movegen::{in_check, legal_moves};
use super::san::move_to_san;
use super::types::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegalMoveInfo {
    pub from: String,
    pub to: String,
    pub promotion: Option<String>,
    pub san: String,
    pub piece: String,
    pub captured: Option<String>,
    pub flags: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegalMovesResponse {
    pub moves: Vec<LegalMoveInfo>,
    pub turn: String,
    pub in_check: bool,
    pub checked_king_square: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreInput {
    #[serde(rename = "type")]
    pub kind: String,
    pub value: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveDetermination {
    pub classification: String,
    pub win_loss: f64,
    pub cpl: Option<i32>,
    pub is_sacrifice: bool,
}

fn piece_type_letter(kind: PieceType) -> String {
    kind.to_char().to_ascii_lowercase().to_string()
}

fn find_king(board: &Board, color: Color) -> Option<Square> {
    for s in 0u8..64 {
        if let Some(p) = board.piece_at(s) {
            if p.color == color && p.kind == PieceType::King {
                return Some(s);
            }
        }
    }
    None
}

fn move_to_info(board: &Board, mv: &MoveSpec, all_legal: &[MoveSpec]) -> LegalMoveInfo {
    let mut flags = String::new();
    if mv.capture {
        flags.push('c');
    }
    if mv.is_en_passant {
        flags.push('e');
    }
    if mv.promotion.is_some() {
        flags.push('p');
    }
    if mv.is_castle_kingside {
        flags.push('k');
    }
    if mv.is_castle_queenside {
        flags.push('q');
    }
    if flags.is_empty() {
        flags.push('n');
    }
    let captured = if mv.is_en_passant {
        Some("p".to_string())
    } else if mv.capture {
        board
            .piece_at(mv.to)
            .map(|p| piece_type_letter(p.kind))
    } else {
        None
    };
    LegalMoveInfo {
        from: square_name(mv.from),
        to: square_name(mv.to),
        promotion: mv.promotion.map(piece_type_letter),
        san: move_to_san(board, mv, all_legal),
        piece: board
            .piece_at(mv.from)
            .map(|p| piece_type_letter(p.kind))
            .unwrap_or_default(),
        captured,
        flags,
    }
}

/// Generate legal moves for a FEN, optionally filtering to a single origin
/// square. Also reports whose turn it is and the checked king square.
pub fn legal_moves_response(
    fen: &str,
    square: Option<&str>,
) -> Result<LegalMovesResponse, String> {
    let board = Board::from_fen(fen)?;
    let all_legal = legal_moves(&board);
    let filter_from = square.and_then(square_from_name);
    let moves = all_legal
        .iter()
        .filter(|mv| filter_from.map(|from| mv.from == from).unwrap_or(true))
        .map(|mv| move_to_info(&board, mv, &all_legal))
        .collect();
    let checked = in_check(&board, board.side_to_move);
    let checked_king_square = if checked {
        find_king(&board, board.side_to_move).map(square_name)
    } else {
        None
    };
    Ok(LegalMovesResponse {
        moves,
        turn: match board.side_to_move {
            Color::White => "w".to_string(),
            Color::Black => "b".to_string(),
        },
        in_check: checked,
        checked_king_square,
    })
}

fn piece_value(kind: PieceType) -> i32 {
    match kind {
        PieceType::Pawn => 1,
        PieceType::Knight | PieceType::Bishop => 3,
        PieceType::Rook => 5,
        PieceType::Queen => 9,
        PieceType::King => 20,
    }
}

fn captured_piece(board: &Board, mv: &MoveSpec) -> Option<PieceType> {
    if mv.is_en_passant {
        Some(PieceType::Pawn)
    } else if mv.capture {
        board.piece_at(mv.to).map(|p| p.kind)
    } else {
        None
    }
}

fn move_from_uci(board: &Board, uci: &str) -> Option<MoveSpec> {
    let normalized = uci.trim().to_ascii_lowercase();
    if normalized.len() < 4 || !normalized.is_ascii() {
        return None;
    }
    let from = square_from_name(&normalized[0..2])?;
    let to = square_from_name(&normalized[2..4])?;
    let promotion = normalized
        .chars()
        .nth(4)
        .and_then(PieceType::from_char);
    legal_moves(board)
        .into_iter()
        .find(|mv| mv.from == from && mv.to == to && mv.promotion == promotion)
}

fn capture_gain(board: &Board, square: Square, depth: u32) -> i32 {
    if depth > 7 {
        return 0;
    }
    let mut best = 0;
    for capture in legal_moves(board)
        .into_iter()
        .filter(|mv| mv.to == square)
    {
        let victim_value = captured_piece(board, &capture)
            .map(piece_value)
            .unwrap_or(0);
        let next = board.apply(&capture);
        let reply_gain = capture_gain(&next, square, depth + 1);
        let gain = victim_value - reply_gain;
        if gain > best {
            best = gain;
        }
    }
    best
}

/// True when the played move offers material to the opponent. Mirrors the
/// static exchange search used by the review classifier.
pub fn is_sacrifice_move(fen_before: &str, uci: &str) -> Result<bool, String> {
    let board = Board::from_fen(fen_before)?;
    let Some(played) = move_from_uci(&board, uci) else {
        return Ok(false);
    };
    let after = board.apply(&played);
    if legal_moves(&after).is_empty() {
        return Ok(false);
    }
    let captured_value = captured_piece(&board, &played)
        .map(piece_value)
        .unwrap_or(0);
    let threat_gain = capture_gain(&after, played.to, 0);
    Ok(threat_gain > captured_value)
}

fn score_to_win_percent(score: &ScoreInput) -> f64 {
    if score.kind == "mate" {
        return if score.value > 0 { 100.0 } else { 0.0 };
    }
    100.0 / (1.0 + (-0.00368208 * score.value as f64).exp())
}

/// Classify a reviewed move, including brilliant-move sacrifice detection.
pub fn classify_move_determination(
    fen_before: &str,
    played_uci: &str,
    before: &ScoreInput,
    after_mover: &ScoreInput,
    best_uci: Option<&str>,
) -> Result<MoveDetermination, String> {
    let win_before = score_to_win_percent(before);
    let win_after = score_to_win_percent(after_mover);
    let win_loss = (win_before - win_after).max(0.0);
    let cpl = if before.kind == "cp" && after_mover.kind == "cp" {
        Some((before.value - after_mover.value).max(0))
    } else {
        None
    };

    let played_is_best = !played_uci.trim().is_empty()
        && best_uci
            .map(|best| best.trim().to_ascii_lowercase() == played_uci.trim().to_ascii_lowercase())
            .unwrap_or(false);

    let mut classification = if played_is_best {
        "best"
    } else {
        let before_was_mate = before.kind == "mate" && before.value > 0;
        let after_has_mate = after_mover.kind == "mate" && after_mover.value > 0;
        let missed_win =
            (before_was_mate && !after_has_mate) || (win_before >= 75.0 && win_after < 60.0 && !after_has_mate);
        if missed_win {
            "miss"
        } else if win_loss >= 25.0 || cpl.map(|v| v >= 300).unwrap_or(false) {
            "blunder"
        } else if win_loss >= 12.0 || cpl.map(|v| v >= 150).unwrap_or(false) {
            "mistake"
        } else if win_loss >= 5.0 || cpl.map(|v| v >= 60).unwrap_or(false) {
            "inaccuracy"
        } else if win_loss >= 1.5 || cpl.map(|v| v >= 20).unwrap_or(false) {
            "good"
        } else {
            "excellent"
        }
    };

    let mut sacrifice = false;
    if classification == "best" && win_after >= 50.0 {
        sacrifice = is_sacrifice_move(fen_before, played_uci)?;
        if sacrifice {
            classification = "brilliant";
        }
    }

    Ok(MoveDetermination {
        classification: classification.to_string(),
        win_loss,
        cpl,
        is_sacrifice: sacrifice,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chess::START_FEN;

    #[test]
    fn generates_legal_moves_and_check_info() {
        let result = legal_moves_response(START_FEN, Some("e2")).unwrap();
        assert_eq!(result.turn, "w");
        assert!(!result.in_check);
        let targets: Vec<String> = result.moves.into_iter().map(|m| m.to).collect();
        assert_eq!(targets, vec!["e3", "e4"]);

        let check_fen = "4k3/8/8/8/8/8/4R3/4K3 b - - 0 1";
        let check = legal_moves_response(check_fen, None).unwrap();
        assert!(check.in_check);
        assert_eq!(check.checked_king_square.as_deref(), Some("e8"));
    }

    #[test]
    fn classifies_moves_and_finds_sacrifices() {
        let cp = |value| ScoreInput {
            kind: "cp".to_string(),
            value,
        };
        let best = classify_move_determination(START_FEN, "e2e4", &cp(20), &cp(20), Some("e2e4"))
            .unwrap();
        assert_eq!(best.classification, "best");

        let blunder =
            classify_move_determination(START_FEN, "f2f3", &cp(20), &cp(-400), Some("e2e4"))
                .unwrap();
        assert_eq!(blunder.classification, "blunder");
        assert!(blunder.win_loss > 25.0);

        let sacrifice_position = "4k3/8/4Q3/8/8/8/8/4K3 w - - 0 1";
        assert!(is_sacrifice_move(sacrifice_position, "e6e7").unwrap());
        let brilliant = classify_move_determination(
            sacrifice_position,
            "e6e7",
            &cp(100),
            &cp(120),
            Some("e6e7"),
        )
        .unwrap();
        assert_eq!(brilliant.classification, "brilliant");
        assert!(brilliant.is_sacrifice);
    }
}

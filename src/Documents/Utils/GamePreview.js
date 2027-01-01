import { Chess } from "chess.js";

function stripVariations(text) {
    let result = "";
    let depth = 0;
    for (const char of text) {
        if (char === "(") {
            depth++;
        } else if (char === ")") {
            depth = Math.max(0, depth - 1);
        } else if (depth === 0) {
            result += char;
        }
    }
    return result;
}

function normalizeToken(raw) {
    let token = String(raw ?? "")
        .trim()
        .replace(/^\d+\.+/, "")
        .replace(/[!?]+$/, "");
    if (!token) return "";
    if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(token)) return "";
    if (/^\.+$/.test(token)) return "";
    token = token.replace(/e\.p\.?$/i, "");
    if (token === "0-0-0") return "O-O-O";
    if (token === "0-0") return "O-O";
    return token;
}

/**
 * Extract the mainline SAN tokens from movetext, ignoring comments, clock /
 * annotation tags, nested variations, and results.
 */
export function mainlineTokens(movetext) {
    const cleaned = stripVariations(
        String(movetext ?? "")
            .replace(/^\s*\[[^\n]*\]\s*$/gm, " ")
            .replace(/\{[^}]*\}/g, " ")
            .replace(/;[^\n]*/g, " ")
            .replace(/%[^\n]*/g, " ")
            .replace(/\$\d+/g, " "),
    ).replace(/\d+\.+/g, " ");

    const tokens = [];
    for (const raw of cleaned.split(/\s+/)) {
        const token = normalizeToken(raw);
        if (token) tokens.push(token);
    }
    return tokens;
}

/**
 * Build a small preview of a game's middle position. Invalid or unsupported
 * movetext stops at the last legal move instead of throwing.
 */
export function buildGamePreview(record, { fraction = 0.5 } = {}) {
    if (!record) return null;
    let chess;
    try {
        chess = record.startFen ? new Chess(record.startFen) : new Chess();
    } catch {
        chess = new Chess();
    }

    const fens = [chess.fen()];
    const moves = [null];
    for (const token of mainlineTokens(record.movetext ?? record.pgn ?? "")) {
        let played = null;
        try {
            played = chess.move(token);
        } catch {
            played = null;
        }
        if (!played) break;
        fens.push(chess.fen());
        moves.push({
            from: played.from,
            to: played.to,
            san: played.san,
            ply: fens.length - 1,
        });
    }

    const totalPlies = fens.length - 1;
    const targetPly =
        totalPlies === 0
            ? 0
            : Math.min(
                  totalPlies,
                  Math.max(1, Math.round(totalPlies * fraction)),
              );
    const fen = fens[targetPly];
    const lastMove = moves[targetPly] ?? null;
    const probe = new Chess(fen);
    const sideToMove = probe.turn();
    const moveNumber = targetPly === 0 ? 0 : Math.ceil(targetPly / 2);
    const positionLabel =
        targetPly === 0
            ? "Starting position"
            : `After ${moveNumber}${
                  targetPly % 2 === 0 ? "..." : "."
              } ${lastMove?.san ?? ""}`;
    const moveCountLabel =
        totalPlies === 0
            ? "No moves"
            : `${Math.ceil(totalPlies / 2)} move${
                  Math.ceil(totalPlies / 2) === 1 ? "" : "s"
              }`;

    return {
        fen,
        ply: targetPly,
        totalPlies,
        moveNumber,
        moveCountLabel,
        positionLabel,
        sideToMove,
        sideToMoveLabel: sideToMove === "b" ? "Black" : "White",
        lastMove: lastMove
            ? {
                  from: lastMove.from,
                  to: lastMove.to,
                  san: lastMove.san,
              }
            : null,
    };
}

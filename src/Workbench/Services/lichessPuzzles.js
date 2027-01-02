import { Chess } from "chess.js";
import { puzzleTitle } from "../../Documents/PuzzleLibrary.js";

export const LICHESS_PUZZLE_ANGLES = [
    ["mix", "Mixed puzzles"],
    ["mate", "Checkmate"],
    ["mateIn1", "Mate in 1"],
    ["mateIn2", "Mate in 2"],
    ["mateIn3", "Mate in 3"],
    ["endgame", "Endgame"],
    ["opening", "Opening"],
    ["middlegame", "Middlegame"],
    ["advantage", "Advantage"],
    ["crushing", "Winning"],
    ["defensiveMove", "Defensive move"],
    ["discoveredAttack", "Discovered attack"],
    ["fork", "Fork"],
    ["pin", "Pin"],
    ["sacrifice", "Sacrifice"],
    ["skewer", "Skewer"],
    ["trappedPiece", "Trapped piece"],
    ["hangingPiece", "Hanging piece"],
    ["backRankMate", "Back-rank mate"],
    ["quietMove", "Quiet move"],
    ["zugzwang", "Zugzwang"],
    ["promotion", "Promotion"],
    ["enPassant", "En passant"],
    ["castling", "Castling"],
    ["attackingF2F7", "Attack on f2/f7"],
    ["exposedKing", "Exposed king"],
    ["kingsideAttack", "Kingside attack"],
    ["queensideAttack", "Queenside attack"],
    ["rookEndgame", "Rook endgame"],
    ["bishopEndgame", "Bishop endgame"],
    ["knightEndgame", "Knight endgame"],
    ["pawnEndgame", "Pawn endgame"],
    ["queenEndgame", "Queen endgame"],
    ["long", "Long puzzles"],
    ["short", "Short puzzles"],
];

function angleText(angle) {
    const found = LICHESS_PUZZLE_ANGLES.find(([value]) => value === angle);
    return found ? found[1] : String(angle ?? "Mix");
}

export function lichessPuzzleNextUrl({ angle = "", difficulty = "", color = "" } = {}) {
    const params = new URLSearchParams();
    if (angle) params.set("angle", angle);
    if (difficulty) params.set("difficulty", difficulty);
    if (color) params.set("color", color);
    const query = params.toString();
    return `https://lichess.org/api/puzzle/next${query ? `?${query}` : ""}`;
}

export function lichessPuzzleBatchUrl(angle = "mix") {
    return `https://lichess.org/api/puzzle/batch/${encodeURIComponent(
        String(angle || "mix"),
    )}`;
}

function extractPgnTokens(pgn) {
    const text = String(pgn ?? "")
        .replace(/^\[[^\]]*\]\s*$/gm, " ")
        .replace(/\{[^}]*\}/g, " ")
        .replace(/;[^\n]*/g, " ")
        .replace(/\([^()]*\)/g, " ")
        .replace(/\$\d+/g, " ");
    const tokens = [];
    for (const raw of text.split(/\s+/)) {
        if (!raw) continue;
        const token = raw
            .replace(/^\d+\.+/, "")
            .replace(/[!?]+$/, "")
            .trim();
        if (!token || /^\.+$/.test(token)) continue;
        if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
        tokens.push(token);
    }
    return tokens;
}

function normalizeSolution(raw) {
    let tokens = [];
    if (Array.isArray(raw)) {
        tokens = raw.map((token) => String(token ?? "").trim()).filter(Boolean);
    } else if (typeof raw === "string") {
        tokens = raw.trim().split(/\s+/).filter(Boolean);
    }
    return tokens.map((token) => {
        const clean = token.replace(/[+#!?]+$/g, "");
        if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(clean)) {
            return clean.toLowerCase();
        }
        return null;
    }).filter(Boolean);
}

function uciParts(uci) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(uci)) return null;
    return {
        from: uci.slice(0, 2).toLowerCase(),
        to: uci.slice(2, 4).toLowerCase(),
        promotion: uci[4] ? uci[4].toLowerCase() : undefined,
    };
}

function moveIsLegal(fen, uci) {
    const parts = uciParts(uci);
    if (!parts) return false;
    try {
        const game = new Chess(fen);
        const played = game.move(parts);
        return !!played;
    } catch {
        return false;
    }
}

function fenAfterPlies(pgn, plies) {
    const tokens = extractPgnTokens(pgn);
    if (tokens.length === 0) return null;
    const count = Math.max(0, Math.min(tokens.length, Math.trunc(plies)));
    const game = new Chess();
    for (let index = 0; index < count; index++) {
        let played = null;
        try {
            played = game.move(tokens[index]);
        } catch {
            played = null;
        }
        if (!played) break;
    }
    try {
        return new Chess(game.fen()).fen();
    } catch {
        return null;
    }
}

function deriveFenFromGame(game, puzzle, solution) {
    const pgn = String(game?.pgn ?? "").trim();
    if (!pgn) return null;
    const initialPly = Number(puzzle?.initialPly ?? 0) || 0;
    const tokens = extractPgnTokens(pgn);
    const candidates = new Set([
        initialPly,
        initialPly + 1,
        initialPly - 1,
        tokens.length,
        Math.max(0, tokens.length - 1),
    ]);
    const firstSolution = solution[0];
    let fallback = null;
    for (const ply of candidates) {
        if (ply < 0) continue;
        const fen = fenAfterPlies(pgn, ply);
        if (!fen) continue;
        if (!fallback) fallback = fen;
        if (firstSolution && moveIsLegal(fen, firstSolution)) return fen;
    }
    // initialPly can refer to a 1-based ply index in some payload variants.
    for (let ply = 0; ply <= Math.min(tokens.length, 400); ply++) {
        const fen = fenAfterPlies(pgn, ply);
        if (!fen) continue;
        if (firstSolution && moveIsLegal(fen, firstSolution)) return fen;
    }
    return fallback;
}

function normalizeFenValue(value) {
    if (!value) return null;
    try {
        return new Chess(String(value)).fen();
    } catch {
        return null;
    }
}

/**
 * Convert the Lichess puzzle API payload `{ game, puzzle }` (or a stored
 * puzzle object that already has `fen` and `solution`) into the app's
 * persistent puzzle format.
 */
export function normalizeLichessPuzzle(raw, index = 0) {
    if (!raw || typeof raw !== "object") return null;
    const puzzle = raw.puzzle && typeof raw.puzzle === "object" ? raw.puzzle : raw;
    const game = raw.game && typeof raw.game === "object" ? raw.game : null;
    const solution = normalizeSolution(puzzle.solution ?? raw.solution);
    if (solution.length === 0) return null;
    let fen =
        normalizeFenValue(puzzle.fen) ??
        normalizeFenValue(raw.fen) ??
        normalizeFenValue(game?.fen);
    if (!fen && game?.pgn) {
        fen = deriveFenFromGame(game, puzzle, solution);
    }
    if (!fen) return null;
    // Verify the first puzzle move is legal from the derived position.
    if (!moveIsLegal(fen, solution[0])) {
        // Some payloads include the opponent's setup move as the first
        // solution entry; drop it when the remainder is legal.
        if (solution.length > 1 && moveIsLegal(fen, solution[1])) {
            solution.shift();
        } else {
            return null;
        }
    }
    const rawId = String(
        puzzle.id ?? puzzle.puzzleId ?? raw.id ?? game?.id ?? `puzzle-${index}`,
    ).trim();
    if (!rawId) return null;
    const themes = Array.isArray(puzzle.themes)
        ? puzzle.themes.map((theme) => String(theme)).filter(Boolean)
        : [];
    const ratingValue = Number(puzzle.rating ?? raw.rating);
    const rating = Number.isFinite(ratingValue) ? ratingValue : null;
    const angle = raw.angle ?? puzzle.angle ?? null;
    return {
        id: `lichess:${rawId}`,
        lichessId: rawId,
        fen,
        solution,
        themes,
        themeLabel: themes.join(" · "),
        title: puzzleTitle({ themes }),
        rating,
        source: "Lichess",
        affectsRating: true,
        builtin: false,
        angle,
        gameId: game?.id ? String(game.id) : null,
        gameUrl: game?.id
            ? `https://lichess.org/${game.id}`
            : `https://lichess.org/training/${rawId}`,
        initialPly: Number(puzzle.initialPly) || 0,
    };
}

function parseJsonLines(text) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed) return [];
    // A normal JSON body (array, object, or `{ puzzles: [...] }`) is common
    // when a proxy or test answers with application/json.
    if (trimmed.startsWith("[") || (trimmed.startsWith("{") && !trimmed.includes("\n"))) {
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed;
            if (Array.isArray(parsed?.puzzles)) return parsed.puzzles;
            return [parsed];
        } catch {
            // Fall through to NDJSON parsing.
        }
    }
    const items = [];
    for (const line of trimmed.split(/\r?\n/)) {
        const entry = line.trim();
        if (!entry) continue;
        try {
            const parsed = JSON.parse(entry);
            if (Array.isArray(parsed?.puzzles)) items.push(...parsed.puzzles);
            else items.push(parsed);
        } catch {
            // Skip malformed lines.
        }
    }
    return items;
}

export function parseLichessPuzzleBatch(text) {
    const seen = new Set();
    const puzzles = [];
    const items = parseJsonLines(text);
    for (let index = 0; index < items.length; index++) {
        const puzzle = normalizeLichessPuzzle(items[index], index);
        if (!puzzle || seen.has(puzzle.id)) continue;
        seen.add(puzzle.id);
        puzzles.push(puzzle);
    }
    return puzzles;
}

async function responseError(response, fallback) {
    if (response?.status === 404) return "Lichess could not find that puzzle angle.";
    if (response?.status === 429) {
        return "Lichess asked us to slow down. Wait a moment and try again.";
    }
    let detail = "";
    try {
        detail = (await response.text()).trim();
    } catch {
        detail = "";
    }
    if (detail && detail.length <= 140 && !detail.startsWith("<")) {
        return `${fallback} (HTTP ${response.status}): ${detail}`;
    }
    return `${fallback} (HTTP ${response?.status ?? 0})`;
}

export async function fetchLichessNextPuzzle({
    angle = "mix",
    difficulty = "",
    color = "",
    fetchImpl = fetch,
    signal,
} = {}) {
    let response;
    try {
        response = await fetchImpl(
            lichessPuzzleNextUrl({ angle, difficulty, color }),
            {
                method: "GET",
                headers: { Accept: "application/json" },
                signal,
            },
        );
    } catch {
        throw new Error(
            "Could not reach Lichess. Saved puzzles are still available offline.",
        );
    }
    if (!response.ok) {
        throw new Error(
            await responseError(response, "Lichess could not fetch the next puzzle"),
        );
    }
    let text = "";
    try {
        text = await response.text();
    } catch {
        throw new Error("Lichess returned an unreadable puzzle response.");
    }
    const items = parseJsonLines(text);
    const puzzle = items.length > 0 ? normalizeLichessPuzzle(items[0]) : null;
    if (!puzzle) {
        throw new Error("Lichess returned an unsupported puzzle response.");
    }
    return { ...puzzle, angle };
}

export async function fetchLichessPuzzleBatch({
    angle = "mix",
    limit = null,
    fetchImpl = fetch,
    signal,
} = {}) {
    const selectedAngle = String(angle || "mix");
    let response;
    try {
        response = await fetchImpl(lichessPuzzleBatchUrl(selectedAngle), {
            method: "GET",
            headers: { Accept: "application/x-ndjson" },
            signal,
        });
    } catch {
        throw new Error(
            "Could not reach Lichess. Saved puzzles are still available offline.",
        );
    }
    if (!response.ok) {
        throw new Error(
            await responseError(response, "Lichess could not download the puzzle batch"),
        );
    }
    let text = "";
    try {
        text = await response.text();
    } catch {
        throw new Error("Lichess returned an unreadable puzzle batch.");
    }
    let puzzles = parseLichessPuzzleBatch(text);
    if (limit != null && Number.isFinite(Number(limit)) && Number(limit) > 0) {
        puzzles = puzzles.slice(0, Math.trunc(Number(limit)));
    }
    if (puzzles.length === 0) {
        throw new Error(
            `Lichess returned no valid puzzles for “${angleText(selectedAngle)}”.`,
        );
    }
    return puzzles.map((puzzle) => ({ ...puzzle, angle: selectedAngle }));
}

export function lichessAngleLabel(angle) {
    return angleText(angle);
}

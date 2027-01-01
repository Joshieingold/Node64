import { Chess } from "chess.js";

export const CLASSIFICATION_META = {
    brilliant: { label: "Brilliant", tone: "brilliant" },
    best: { label: "Best", tone: "best" },
    excellent: { label: "Excellent", tone: "excellent" },
    good: { label: "Good", tone: "good" },
    inaccuracy: { label: "Inaccuracy", tone: "inaccuracy" },
    miss: { label: "Miss", tone: "miss" },
    mistake: { label: "Mistake", tone: "mistake" },
    blunder: { label: "Blunder", tone: "blunder" },
};

export const CLASSIFICATION_ORDER = [
    "brilliant",
    "best",
    "excellent",
    "good",
    "inaccuracy",
    "miss",
    "mistake",
    "blunder",
];

export function emptyClassificationCounts() {
    return Object.fromEntries(
        CLASSIFICATION_ORDER.map((classification) => [classification, 0]),
    );
}

export function negateScore(score) {
    if (!score) return null;
    return { type: score.type, value: -score.value };
}

export function scoreToWhitePov(score, turn) {
    if (!score) return null;
    return turn === "b" ? negateScore(score) : { ...score };
}

export function formatScore(score) {
    if (!score) return "--";
    if (score.type === "mate") {
        if (score.value === 0) return "#";
        return score.value > 0
            ? `M${score.value}`
            : `-M${Math.abs(score.value)}`;
    }
    const pawns = score.value / 100;
    const sign = pawns > 0 ? "+" : "";
    return `${sign}${pawns.toFixed(2)}`;
}

/** Format a White-POV score for the standard PGN `[%eval ...]` tag. */
export function formatPgnEval(score) {
    if (!score) return null;
    if (score.type === "mate") {
        if (score.value === 0) return "#0";
        return score.value > 0
            ? `#${score.value}`
            : `-#${Math.abs(score.value)}`;
    }
    return (score.value / 100).toFixed(2);
}

/** Build the PGN comment tags/description for a reviewed move. */
export function formatReviewPgnTags(move) {
    if (!move || (!move.evalWhite && !move.classification)) return "";
    const parts = [];
    const evalTag = formatPgnEval(move.evalWhite);
    if (evalTag !== null) parts.push(`[%eval ${evalTag}]`);
    if (move.classification) {
        parts.push(`[%review ${move.classification}]`);
    }
    if (Number.isFinite(move.cpl)) {
        parts.push(`[%cpl ${Math.round(move.cpl)}]`);
    }
    if (Number.isFinite(move.winLoss)) {
        parts.push(`[%wl ${move.winLoss.toFixed(2)}]`);
    }
    if (Number.isFinite(move.accuracy)) {
        parts.push(`[%acc ${move.accuracy.toFixed(1)}]`);
    }
    const label =
        CLASSIFICATION_META[move.classification]?.label ??
        move.classification ??
        "";
    if (label) parts.push(`${label}.`);
    if (!move.isBest && move.bestMoveSan) {
        parts.push(`Best: ${move.bestMoveSan}.`);
    }
    return parts.join(" ");
}

function pgnCommentTagValue(comment, name) {
    const match = String(comment ?? "").match(
        new RegExp(`\\[%${name}\\s+([^\\]]+)\\]`, "i"),
    );
    return match ? match[1].trim() : null;
}

export function parsePgnEval(rawValue) {
    if (rawValue === null || rawValue === undefined) return null;
    const text = String(rawValue).trim();
    if (!text) return null;
    let match = /^([+-]?)#(\d+)$/.exec(text);
    if (match) {
        const sign = match[1] === "-" ? -1 : 1;
        const magnitude = Number(match[2]);
        if (!Number.isFinite(magnitude)) return null;
        return { type: "mate", value: sign * magnitude };
    }
    match = /^#(-?\d+)$/.exec(text);
    if (match) {
        const magnitude = Number(match[1]);
        if (!Number.isFinite(magnitude)) return null;
        return { type: "mate", value: magnitude };
    }
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
    const number = Number(text);
    if (!Number.isFinite(number)) return null;
    const value = Math.round(number * 100);
    return { type: "cp", value: value === 0 ? 0 : value };
}

/** Parse review annotation tags embedded in a PGN comment. */
export function parseReviewPgnComment(comment) {
    const text = String(comment ?? "");
    if (!text) return null;
    const evalWhite = parsePgnEval(pgnCommentTagValue(text, "eval"));
    let classification = null;
    const reviewValue = pgnCommentTagValue(text, "review");
    if (reviewValue) {
        const candidate = reviewValue.split(/[,\s]+/)[0].toLowerCase();
        if (CLASSIFICATION_META[candidate]) classification = candidate;
    }
    if (!classification) {
        const labelMatch = text.match(
            /\b(Brilliant|Best|Excellent|Good|Inaccuracy|Miss|Mistake|Blunder)\./i,
        );
        if (labelMatch) {
            const candidate = labelMatch[1].toLowerCase();
            if (CLASSIFICATION_META[candidate]) classification = candidate;
        }
    }
    const parseNumber = (name) => {
        const raw = pgnCommentTagValue(text, name);
        if (raw === null || raw === "") return null;
        const number = Number(raw);
        return Number.isFinite(number) ? number : null;
    };
    const cpl = parseNumber("cpl");
    const winLoss = parseNumber("wl");
    const accuracy = parseNumber("acc");
    const bestMatch = text.match(/Best:\s*([^\s,;]+)/i);
    const bestMoveSan = bestMatch
        ? bestMatch[1].replace(/[.)]+$/, "")
        : null;
    if (
        !evalWhite &&
        !classification &&
        cpl === null &&
        winLoss === null &&
        accuracy === null &&
        !bestMoveSan
    ) {
        return null;
    }
    return {
        evalWhite,
        classification,
        cpl,
        winLoss,
        accuracy,
        bestMoveSan,
    };
}

export function formatReviewDepthTag(depth) {
    const value = Number(depth);
    if (!Number.isFinite(value) || value <= 0) return "";
    return `[%reviewdepth ${Math.round(value)}]`;
}

export function parseReviewDepthFromComment(comment) {
    const raw = pgnCommentTagValue(comment, "reviewdepth");
    if (raw === null || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

export function formatEvalLoss(cpl) {
    if (cpl === null || cpl === undefined) return "";
    if (cpl <= 0) return "0.00";
    return `-${(cpl / 100).toFixed(2)}`;
}

export function scoreToWinPercent(score) {
    if (!score) return 50;
    if (score.type === "mate") return score.value > 0 ? 100 : 0;
    return 100 / (1 + Math.exp(-0.00368208 * score.value));
}

export function scoreToEvalBarPercent(score) {
    const percent = scoreToWinPercent(score);
    return Math.min(96, Math.max(4, percent));
}

export function accuracyFromWinLoss(winLoss) {
    if (winLoss <= 0) return 100;
    const value = 103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669;
    return Math.min(100, Math.max(0, value));
}

const PIECE_VALUES = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 20,
};

function captureGain(chess, square, depth = 0) {
    if (depth > 7) return 0;
    const captures = chess
        .moves({ verbose: true })
        .filter((move) => move.to === square);
    if (captures.length === 0) return 0;
    let best = 0;
    for (const capture of captures) {
        const victimValue = PIECE_VALUES[capture.captured] ?? 0;
        const next = new Chess(chess.fen());
        next.move({
            from: capture.from,
            to: capture.to,
            promotion: capture.promotion,
        });
        const replyGain = captureGain(next, square, depth + 1);
        const gain = victimValue - replyGain;
        if (gain > best) best = gain;
    }
    return best;
}

/** True when the played move offers material to the opponent. */
export function isSacrificeMove(fenBefore, uci) {
    const move = uciToMoveObject(uci);
    if (!fenBefore || !move) return false;
    try {
        const chess = new Chess(fenBefore);
        const played = chess.move(move);
        if (!played) return false;
        if (chess.isCheckmate() || chess.isStalemate()) return false;
        const capturedValue = played.captured
            ? (PIECE_VALUES[played.captured] ?? 0)
            : 0;
        const threatGain = captureGain(chess, played.to, 0);
        return threatGain > capturedValue;
    } catch {
        return false;
    }
}

/**
 * A brilliant move is the engine's best move, gives up material, and still
 * leaves the mover at least equal. This mirrors the common "sound sacrifice"
 * definition used by chess review sites.
 */
export function isBrilliantMove({ fenBefore, uci, afterMover, playedIsBest }) {
    if (!playedIsBest) return false;
    if (scoreToWinPercent(afterMover) < 50) return false;
    return isSacrificeMove(fenBefore, uci);
}

export function classifyMove({
    before,
    afterMover,
    playedUci,
    bestUci,
}) {
    const winBefore = scoreToWinPercent(before);
    const winAfter = scoreToWinPercent(afterMover);
    const winLoss = Math.max(0, winBefore - winAfter);
    const cpl =
        before?.type === "cp" && afterMover?.type === "cp"
            ? Math.max(0, before.value - afterMover.value)
            : null;
    const playedIsBest =
        !!playedUci &&
        !!bestUci &&
        playedUci.toLowerCase() === bestUci.toLowerCase();

    if (playedIsBest) {
        return { classification: "best", winLoss, cpl };
    }

    const beforeWasMate = before?.type === "mate" && before.value > 0;
    const afterHasMate = afterMover?.type === "mate" && afterMover.value > 0;
    const missedWin =
        (beforeWasMate && !afterHasMate) ||
        (winBefore >= 75 && winAfter < 60 && !afterHasMate);
    if (missedWin) {
        return { classification: "miss", winLoss, cpl };
    }

    if (winLoss >= 25 || (cpl !== null && cpl >= 300)) {
        return { classification: "blunder", winLoss, cpl };
    }
    if (winLoss >= 12 || (cpl !== null && cpl >= 150)) {
        return { classification: "mistake", winLoss, cpl };
    }
    if (winLoss >= 5 || (cpl !== null && cpl >= 60)) {
        return { classification: "inaccuracy", winLoss, cpl };
    }
    if (winLoss >= 1.5 || (cpl !== null && cpl >= 20)) {
        return { classification: "good", winLoss, cpl };
    }
    return { classification: "excellent", winLoss, cpl };
}

export function terminalEvaluation(fen) {
    try {
        const chess = new Chess(fen);
        if (chess.isCheckmate()) {
            return { type: "mate", value: -1 };
        }
        if (
            chess.isStalemate() ||
            chess.isDraw() ||
            chess.isInsufficientMaterial()
        ) {
            return { type: "cp", value: 0 };
        }
    } catch {
        // Let the engine report errors for malformed positions.
    }
    return null;
}

export function uciToMoveObject(uci) {
    if (!uci || typeof uci !== "string") return null;
    const normalized = uci.trim().toLowerCase();
    if (normalized.length < 4) return null;
    const move = {
        from: normalized.slice(0, 2),
        to: normalized.slice(2, 4),
    };
    if (normalized.length >= 5) {
        move.promotion = normalized[4];
    }
    return move;
}

export function uciToSan(fen, uci) {
    const move = uciToMoveObject(uci);
    if (!fen || !move) return null;
    try {
        const chess = new Chess(fen);
        const played = chess.move(move);
        return played?.san ?? null;
    } catch {
        return null;
    }
}

export function pvToSan(fen, pvUci = []) {
    if (!fen || !Array.isArray(pvUci) || pvUci.length === 0) return [];
    try {
        const chess = new Chess(fen);
        const san = [];
        for (const uci of pvUci) {
            const move = uciToMoveObject(uci);
            if (!move) break;
            const played = chess.move(move);
            if (!played) break;
            san.push(played.san);
        }
        return san;
    } catch {
        return [];
    }
}

export function bestMoveArrow(engine) {
    if (!engine?.enabled || !engine.bestMoveUci) return null;
    const uci = String(engine.bestMoveUci).toLowerCase();
    if (!/^[a-h][1-8][a-h][1-8]/.test(uci)) return null;
    return {
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        color: "B",
    };
}

export function moveToUci(move) {
    if (!move?.from || !move?.to) return "";
    return `${move.from}${move.to}${move.promotion ?? ""}`;
}

export function reviewMoveFromEngine({
    move,
    before,
    afterRaw,
    bestUci,
    bestSan,
    pvSan,
    determination = null,
}) {
    const afterMover = negateScore(afterRaw);
    let classification;
    let winLoss;
    let cpl;
    if (determination?.classification) {
        classification = determination.classification;
        winLoss = determination.winLoss ?? 0;
        cpl = determination.cpl ?? null;
    } else {
        const outcome = classifyMove({
            before,
            afterMover,
            playedUci: move.uci,
            bestUci,
        });
        classification = isBrilliantMove({
            fenBefore: move.fenBefore,
            uci: move.uci,
            afterMover,
            playedIsBest: outcome.classification === "best",
        })
            ? "brilliant"
            : outcome.classification;
        winLoss = outcome.winLoss;
        cpl = outcome.cpl;
    }
    const afterTurn = move.fenAfter.split(" ")[1] || "w";
    const evalWhite = scoreToWhitePov(afterRaw, afterTurn);
    return {
        ...move,
        classification,
        classificationLabel:
            CLASSIFICATION_META[classification]?.label ?? classification,
        winLoss,
        cpl,
        accuracy: accuracyFromWinLoss(winLoss),
        evalWhite,
        evalWhiteText: formatScore(evalWhite),
        evalBeforeMover: before,
        evalBeforeText: formatScore(before),
        bestMoveUci: bestUci ?? null,
        bestMoveSan: bestSan ?? null,
        pvSan: pvSan ?? [],
        isBest: classification === "best" || classification === "brilliant",
    };
}

export function summarizeReviewMoves(moves = []) {
    const white = {
        moves: 0,
        accuracy: 0,
        accuracyTotal: 0,
        counts: emptyClassificationCounts(),
        winLossTotal: 0,
    };
    const black = {
        moves: 0,
        accuracy: 0,
        accuracyTotal: 0,
        counts: emptyClassificationCounts(),
        winLossTotal: 0,
    };
    for (const move of moves) {
        const bucket = move.color === "b" ? black : white;
        bucket.moves++;
        bucket.counts[move.classification] =
            (bucket.counts[move.classification] ?? 0) + 1;
        bucket.winLossTotal += move.winLoss ?? 0;
        bucket.accuracyTotal += move.accuracy ?? 0;
    }
    for (const bucket of [white, black]) {
        bucket.accuracy =
            bucket.moves > 0 ? bucket.accuracyTotal / bucket.moves : 0;
        delete bucket.accuracyTotal;
    }
    return { white, black, totalMoves: moves.length };
}

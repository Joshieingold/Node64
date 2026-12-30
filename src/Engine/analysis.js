import { Chess } from "chess.js";

export const CLASSIFICATION_META = {
    best: { label: "Best", tone: "best" },
    excellent: { label: "Excellent", tone: "excellent" },
    good: { label: "Good", tone: "good" },
    inaccuracy: { label: "Inaccuracy", tone: "inaccuracy" },
    miss: { label: "Miss", tone: "miss" },
    mistake: { label: "Mistake", tone: "mistake" },
    blunder: { label: "Blunder", tone: "blunder" },
};

export const CLASSIFICATION_ORDER = [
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
}) {
    const afterMover = negateScore(afterRaw);
    const { classification, winLoss, cpl } = classifyMove({
        before,
        afterMover,
        playedUci: move.uci,
        bestUci,
    });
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
        isBest: classification === "best",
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

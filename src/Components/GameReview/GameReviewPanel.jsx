import "./GameReviewPanel.css";
import { useEffect, useRef } from "react";
import EvaluationGraph from "./EvaluationGraph";
import {
    CLASSIFICATION_META,
    CLASSIFICATION_ORDER,
} from "../../Engine/analysis";

function statusMessage(status, progress, moves, error) {
    if (status === "stopped") {
        return `Review stopped after ${progress.current} of ${progress.total} moves.`;
    }
    if (status === "complete") {
        return `Review complete · ${moves.length} move${moves.length === 1 ? "" : "s"} analyzed.`;
    }
    if (status === "error") {
        return error || "Game review failed.";
    }
    if (status === "empty") {
        return error || "Add moves to the game before starting a review.";
    }
    return "";
}

function playerInfo(players, color) {
    const key = color === "w" ? "white" : "black";
    const fallbackName = color === "w" ? "White" : "Black";
    const raw = players?.[key] ?? {};
    const rawName = String(raw.name ?? "").trim();
    const rawElo = String(raw.elo ?? "").trim();
    const name =
        !rawName || rawName === "?" || rawName === "Unknown"
            ? fallbackName
            : rawName;
    const elo =
        !rawElo ||
        rawElo === "?" ||
        rawElo === "??" ||
        rawElo.toLowerCase() === "unrated"
            ? "Unrated"
            : rawElo;
    return { name, elo };
}

function formatElo(elo) {
    return /^\d+$/.test(elo) ? `Elo ${elo}` : elo;
}

function groupMoveRows(moves) {
    const rows = [];
    for (const move of moves) {
        const number = Math.ceil(move.ply / 2);
        let row = rows[rows.length - 1];
        if (!row || row.number !== number) {
            row = { number, white: null, black: null };
            rows.push(row);
        }
        if (move.color === "b") row.black = move;
        else row.white = move;
    }
    return rows;
}

function PlayerSummary({
    color,
    name,
    elo,
    bucket,
    moves,
    currentNodeId,
    onJumpToClassification,
}) {
    const colorLabel = color === "w" ? "White" : "Black";
    const counts = bucket?.counts ?? {};
    const activeCounts = CLASSIFICATION_ORDER.filter(
        (key) => (counts[key] ?? 0) > 0,
    );
    const activeMove = moves.find((move) => move.nodeId === currentNodeId);
    return (
        <section
            className={`game-review-player-card ${colorLabel.toLowerCase()}`}
        >
            <header className="game-review-player-header">
                <div className="game-review-player-identity">
                    <span
                        className={`game-review-player-dot ${colorLabel.toLowerCase()}`}
                    />
                    <div className="game-review-player-text">
                        <div className="game-review-player-name" title={name}>
                            {name}
                        </div>
                        <div className="game-review-player-sub">
                            {colorLabel} · {formatElo(elo)}
                        </div>
                    </div>
                </div>
                <div className="game-review-accuracy-block">
                    <div className="game-review-accuracy-value">
                        {bucket?.moves > 0
                            ? `${bucket.accuracy.toFixed(1)}%`
                            : "—"}
                    </div>
                    <div className="game-review-accuracy-label">Accuracy</div>
                </div>
            </header>
            <div className="game-review-player-summary">
                {activeCounts.length > 0 ? (
                    activeCounts.map((key) => {
                        const meta = CLASSIFICATION_META[key];
                        return (
                            <button
                                type="button"
                                key={key}
                                className={`classification-badge clickable ${meta?.tone ?? key} ${activeMove?.classification === key ? "active" : ""}`}
                                title={`Jump to next ${colorLabel} ${meta?.label ?? key} move`}
                                onClick={() =>
                                    onJumpToClassification?.(key, color)
                                }
                            >
                                {meta?.label ?? key} {counts[key]}
                            </button>
                        );
                    })
                ) : (
                    <span className="game-review-player-empty">
                        {bucket?.moves > 0 ? "No flagged moves" : "No moves yet"}
                    </span>
                )}
            </div>
        </section>
    );
}

function ReviewMoveCell({ move, active, onSelectMove }) {
    if (!move) {
        return <span className="game-review-score-cell empty" />;
    }
    const meta = CLASSIFICATION_META[move.classification] ?? {
        label: move.classification,
        tone: move.classification,
    };
    const tone = meta.tone ?? move.classification ?? "";
    return (
        <button
            type="button"
            className={`game-review-score-cell ${tone} ${active ? "active" : ""}`}
            onClick={() => onSelectMove?.(move.nodeId)}
            title={`${move.san} · ${move.evalWhiteText ?? "--"} · ${meta.label}${move.cpl !== null && move.cpl !== undefined ? ` · ${(move.cpl / 100).toFixed(2)} pawn loss` : ""}`}
        >
            <span className="game-review-score-line">
                <span className="game-review-score-san">{move.san}</span>
                <span className="game-review-score-eval">
                    {move.evalWhiteText ?? "--"}
                </span>
            </span>
            <span className="game-review-score-meta">
                <span className={`classification-badge ${tone}`}>
                    {meta.label}
                </span>
                {!move.isBest && move.bestMoveSan && (
                    <span className="game-review-score-best">
                        Best: {move.bestMoveSan}
                    </span>
                )}
            </span>
        </button>
    );
}

export default function GameReviewPanel({
    review,
    players,
    currentNodeId,
    onStart,
    onStop,
    onClear,
    onSelectMove,
    onOpenSettings,
    extraActions,
}) {
    if (!review) return null;
    const {
        status = "idle",
        error = "",
        depth = 16,
        currentDepth = 0,
        progress = { current: 0, total: 0 },
        moves = [],
        summary = null,
    } = review;
    const running = status === "running";
    const hasResults = moves.length > 0;
    const total = progress.total || 0;
    const percent =
        total > 0
            ? Math.min(100, Math.round((progress.current / total) * 100))
            : 0;
    const message = statusMessage(status, progress, moves, error);
    const whiteInfo = playerInfo(players, "w");
    const blackInfo = playerInfo(players, "b");
    const rows = groupMoveRows(moves);
    const whiteMoves = moves.filter((move) => move.color === "w");
    const blackMoves = moves.filter((move) => move.color === "b");
    const sheetRef = useRef(null);

    useEffect(() => {
        const container = sheetRef.current;
        if (!container) return;
        const active = container.querySelector(
            ".game-review-score-cell.active",
        );
        if (!active) return;
        const containerRect = container.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        const margin = 8;
        if (activeRect.top < containerRect.top) {
            container.scrollTop -= containerRect.top - activeRect.top + margin;
        } else if (activeRect.bottom > containerRect.bottom) {
            container.scrollTop +=
                activeRect.bottom - containerRect.bottom + margin;
        }
    }, [currentNodeId, moves.length]);

    const jumpToClassification = (classification, color) => {
        const candidates = (color === "b" ? blackMoves : whiteMoves).filter(
            (move) => move.classification === classification,
        );
        if (candidates.length === 0) return;
        const currentPly =
            moves.find((move) => move.nodeId === currentNodeId)?.ply ?? 0;
        const next =
            candidates.find((move) => move.ply > currentPly) ?? candidates[0];
        if (next) onSelectMove?.(next.nodeId);
    };

    return (
        <div className="game-review-panel">
            <div className="game-review-header">
                <div className="game-review-title-block">
                    <h3>Game Review</h3>
                    <p>Stockfish · depth {depth} · score sheet</p>
                </div>
                <div className="game-review-actions">
                    {extraActions}
                    {running ? (
                        <button
                            type="button"
                            className="game-review-button danger"
                            onClick={onStop}
                        >
                            Stop
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="game-review-button primary"
                            onClick={onStart}
                            disabled={status === "empty"}
                        >
                            {hasResults ? "Review again" : "Start review"}
                        </button>
                    )}
                    {hasResults && !running && onClear && (
                        <button
                            type="button"
                            className="game-review-button"
                            onClick={onClear}
                        >
                            Clear
                        </button>
                    )}
                    {onOpenSettings && (
                        <button
                            type="button"
                            className="game-review-icon-button"
                            title="Stockfish settings"
                            aria-label="Open Stockfish settings"
                            onClick={onOpenSettings}
                        >
                            ⚙
                        </button>
                    )}
                </div>
            </div>

            {running && (
                <div className="game-review-progress">
                    <div className="game-review-progress-header">
                        <span>
                            {progress.current >= total && total > 0
                                ? "Finishing review…"
                                : `Analyzing move ${Math.min(progress.current + 1, total)} of ${total}`}
                        </span>
                        <span>
                            {currentDepth > 0
                                ? `depth ${currentDepth}`
                                : "initializing"}
                        </span>
                    </div>
                    <div className="game-review-progress-track">
                        <div
                            className="game-review-progress-fill"
                            style={{ width: `${percent}%` }}
                        />
                    </div>
                </div>
            )}

            {!running && message && (
                <div
                    className={`game-review-message ${
                        status === "error" || status === "empty"
                            ? "error"
                            : status === "stopped"
                              ? "stopped"
                              : "complete"
                    }`}
                    role={status === "error" ? "alert" : undefined}
                >
                    {message}
                </div>
            )}

            {status === "idle" && !hasResults && (
                <div className="game-review-empty">
                    <p>
                        Review every move in the main line with Stockfish to
                        spot brilliant moves, blunders, mistakes, and missed
                        wins.
                    </p>
                    <p>
                        Adjust review depth in the engine parameters before
                        running for a faster or more thorough pass.
                    </p>
                </div>
            )}

            {summary && hasResults && (
                <>
                    <div className="game-review-players">
                        <PlayerSummary
                            color="w"
                            name={whiteInfo.name}
                            elo={whiteInfo.elo}
                            bucket={summary.white}
                            moves={whiteMoves}
                            currentNodeId={currentNodeId}
                            onJumpToClassification={jumpToClassification}
                        />
                        <PlayerSummary
                            color="b"
                            name={blackInfo.name}
                            elo={blackInfo.elo}
                            bucket={summary.black}
                            moves={blackMoves}
                            currentNodeId={currentNodeId}
                            onJumpToClassification={jumpToClassification}
                        />
                    </div>
                    <EvaluationGraph
                        moves={moves}
                        currentNodeId={currentNodeId}
                        onSelectMove={onSelectMove}
                    />
                    <div
                        ref={sheetRef}
                        className="game-review-score-sheet"
                        role="table"
                        aria-label="Reviewed game score sheet"
                    >
                        {rows.map((row) => (
                            <div
                                key={row.number}
                                className="game-review-score-row"
                                role="row"
                            >
                                <span
                                    className="game-review-score-number"
                                    role="rowheader"
                                >
                                    {row.number}.
                                </span>
                                <ReviewMoveCell
                                    move={row.white}
                                    active={row.white?.nodeId === currentNodeId}
                                    onSelectMove={onSelectMove}
                                />
                                <ReviewMoveCell
                                    move={row.black}
                                    active={row.black?.nodeId === currentNodeId}
                                    onSelectMove={onSelectMove}
                                />
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

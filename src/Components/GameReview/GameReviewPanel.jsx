import "./GameReviewPanel.css";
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

function classificationTotal(summary, key) {
    if (!summary) return 0;
    return (summary.white.counts[key] ?? 0) + (summary.black.counts[key] ?? 0);
}

export default function GameReviewPanel({
    review,
    currentNodeId,
    onStart,
    onStop,
    onClear,
    onSelectMove,
    onOpenSettings,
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

    return (
        <div className="game-review-panel">
            <div className="game-review-header">
                <div className="game-review-title-block">
                    <h3>Game Review</h3>
                    <p>Stockfish · depth {depth}</p>
                </div>
                <div className="game-review-actions">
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
                        spot blunders, mistakes, misses, and missed wins.
                    </p>
                    <p>
                        Adjust review depth in the engine parameters before
                        running for a faster or more thorough pass.
                    </p>
                </div>
            )}

            {summary && hasResults && (
                <>
                    <div className="game-review-accuracy">
                        {[
                            { label: "White", bucket: summary.white },
                            { label: "Black", bucket: summary.black },
                        ].map(({ label, bucket }) => (
                            <div
                                className="game-review-accuracy-card"
                                key={label}
                            >
                                <div className="game-review-accuracy-label">
                                    {label}
                                </div>
                                <div className="game-review-accuracy-value">
                                    {bucket.moves > 0
                                        ? `${bucket.accuracy.toFixed(1)}%`
                                        : "—"}
                                </div>
                                <div className="game-review-accuracy-sub">
                                    {bucket.moves} move
                                    {bucket.moves === 1 ? "" : "s"}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="game-review-summary-grid">
                        {CLASSIFICATION_ORDER.map((key) => {
                            const meta = CLASSIFICATION_META[key];
                            const count = classificationTotal(summary, key);
                            return (
                                <div
                                    key={key}
                                    className={`game-review-summary-item ${meta?.tone ?? key} ${count === 0 ? "zero" : ""}`}
                                    title={`${meta?.label ?? key}: ${count}`}
                                >
                                    <span className="game-review-summary-count">
                                        {count}
                                    </span>
                                    <span className="game-review-summary-label">
                                        {meta?.label ?? key}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {hasResults && (
                <div className="game-review-moves">
                    {moves.map((move) => {
                        const meta =
                            CLASSIFICATION_META[move.classification] ?? {
                                label: move.classification,
                                tone: move.classification,
                            };
                        const active = move.nodeId === currentNodeId;
                        const moveNumber = Math.ceil(move.ply / 2);
                        return (
                            <button
                                type="button"
                                key={`${move.nodeId}-${move.ply}`}
                                className={`game-review-move ${active ? "active" : ""}`}
                                onClick={() => onSelectMove?.(move.nodeId)}
                                title={`${move.evalBeforeText ?? "--"} → ${move.evalWhiteText ?? "--"}${move.cpl !== null && move.cpl !== undefined ? ` · ${(move.cpl / 100).toFixed(2)} pawn loss` : ""}`}
                            >
                                <span className="game-review-move-number">
                                    {moveNumber}
                                    {move.color === "w" ? "." : "…"}
                                </span>
                                <span className="game-review-move-san">
                                    {move.san}
                                </span>
                                <span
                                    className={`classification-badge ${meta.tone}`}
                                >
                                    {meta.label}
                                </span>
                                <span className="game-review-move-eval">
                                    {move.evalWhiteText ?? "--"}
                                </span>
                                {!move.isBest && move.bestMoveSan && (
                                    <span className="game-review-move-best">
                                        Best: {move.bestMoveSan}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

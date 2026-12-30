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

function PlayerScoreSheet({
    color,
    name,
    elo,
    bucket,
    moves,
    currentNodeId,
    onSelectMove,
}) {
    const colorLabel = color === "w" ? "White" : "Black";
    const counts = bucket?.counts ?? {};
    const activeCounts = CLASSIFICATION_ORDER.filter(
        (key) => (counts[key] ?? 0) > 0,
    );
    return (
        <section className={`game-review-player-column ${colorLabel.toLowerCase()}`}>
            <header className="game-review-player-header">
                <div className="game-review-player-identity">
                    <span
                        className={`game-review-player-dot ${colorLabel.toLowerCase()}`}
                    />
                    <div className="game-review-player-text">
                        <div
                            className="game-review-player-name"
                            title={name}
                        >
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
                            <span
                                key={key}
                                className={`classification-badge ${meta?.tone ?? key}`}
                                title={`${meta?.label ?? key}: ${counts[key]}`}
                            >
                                {meta?.label ?? key} {counts[key]}
                            </span>
                        );
                    })
                ) : (
                    <span className="game-review-player-empty">
                        {bucket?.moves > 0 ? "No flagged moves" : "No moves yet"}
                    </span>
                )}
            </div>

            <div className="game-review-player-moves">
                {moves.length === 0 ? (
                    <div className="game-review-player-empty">
                        No moves from this player.
                    </div>
                ) : (
                    moves.map((move) => {
                        const meta =
                            CLASSIFICATION_META[move.classification] ?? {
                                label: move.classification,
                                tone: move.classification,
                            };
                        const active = move.nodeId === currentNodeId;
                        const moveNumber = Math.ceil(move.ply / 2);
                        const numberLabel = `${moveNumber}${move.color === "w" ? "." : "..."}`;
                        return (
                            <button
                                type="button"
                                key={`${move.nodeId}-${move.ply}`}
                                className={`game-review-move ${meta.tone ?? ""} ${active ? "active" : ""}`}
                                onClick={() => onSelectMove?.(move.nodeId)}
                                title={`${move.evalBeforeText ?? "--"} → ${move.evalWhiteText ?? "--"}${move.cpl !== null && move.cpl !== undefined ? ` · ${(move.cpl / 100).toFixed(2)} pawn loss` : ""}`}
                            >
                                <span className="game-review-move-head">
                                    <span className="game-review-move-number">
                                        {numberLabel}
                                    </span>
                                    <span className="game-review-move-san">
                                        {move.san}
                                    </span>
                                    <span className="game-review-move-eval">
                                        {move.evalWhiteText ?? "--"}
                                    </span>
                                </span>
                                <span className="game-review-move-meta">
                                    <span
                                        className={`classification-badge ${meta.tone ?? ""}`}
                                    >
                                        {meta.label}
                                    </span>
                                    {!move.isBest && move.bestMoveSan && (
                                        <span className="game-review-move-best">
                                            Best: {move.bestMoveSan}
                                        </span>
                                    )}
                                </span>
                            </button>
                        );
                    })
                )}
            </div>
        </section>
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
    const whiteMoves = moves.filter((move) => move.color === "w");
    const blackMoves = moves.filter((move) => move.color === "b");

    return (
        <div className="game-review-panel">
            <div className="game-review-header">
                <div className="game-review-title-block">
                    <h3>Game Review</h3>
                    <p>Stockfish · depth {depth} · player score sheets</p>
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
                        spot blunders, mistakes, misses, and missed wins.
                    </p>
                    <p>
                        Adjust review depth in the engine parameters before
                        running for a faster or more thorough pass.
                    </p>
                </div>
            )}

            {summary && hasResults && (
                <div className="game-review-sheet">
                    <PlayerScoreSheet
                        color="w"
                        name={whiteInfo.name}
                        elo={whiteInfo.elo}
                        bucket={summary.white}
                        moves={whiteMoves}
                        currentNodeId={currentNodeId}
                        onSelectMove={onSelectMove}
                    />
                    <PlayerScoreSheet
                        color="b"
                        name={blackInfo.name}
                        elo={blackInfo.elo}
                        bucket={summary.black}
                        moves={blackMoves}
                        currentNodeId={currentNodeId}
                        onSelectMove={onSelectMove}
                    />
                </div>
            )}
        </div>
    );
}

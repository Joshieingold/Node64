import { useState } from "react";
import "./EnginePanel.css";
import EngineSettings from "./EngineSettings";

function compactNumber(value) {
    const number = Number(value) || 0;
    if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(2)}M`;
    if (number >= 1_000) return `${(number / 1_000).toFixed(1)}k`;
    return String(Math.round(number));
}

function scoreTone(score) {
    if (!score) return "neutral";
    if (score.type === "mate") return score.value >= 0 ? "positive" : "negative";
    if (score.value > 40) return "positive";
    if (score.value < -40) return "negative";
    return "neutral";
}

function reviewButtonLabel(status) {
    if (status === "running") return "Reviewing…";
    if (
        status === "complete" ||
        status === "stopped" ||
        status === "error"
    ) {
        return "Open review";
    }
    return "Review game";
}

export default function EnginePanel({
    engine,
    onToggle,
    onRetry,
    onOpenSettings,
    onReview,
    reviewStatus = "idle",
}) {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const enabled = !!engine?.enabled;
    const statusKey = engine?.statusKey ?? "offline";
    const statusLabel = engine?.status ?? "Offline";
    const lines = engine?.lines ?? [];
    const hasLines = lines.length > 0;
    const shownLines = hasLines
        ? lines.slice(0, 5)
        : engine?.pv?.length > 0
          ? [
                {
                    multipv: 1,
                    evaluation: engine.evaluation ?? "--",
                    pv: engine.pv,
                    pvUci: engine.pvUci,
                },
            ]
            : [];
    const busy = statusKey === "loading" || statusKey === "thinking";

    return (
        <div
            className={`engine-panel ${enabled ? "enabled" : "disabled"}`}
            aria-label="Stockfish engine"
        >
            <div className="engine-panel-header">
                <button
                    type="button"
                    className={`engine-power ${enabled ? "on" : ""}`}
                    role="switch"
                    aria-checked={enabled}
                    aria-label="Toggle Stockfish analysis"
                    onClick={onToggle}
                    title={enabled ? "Turn Stockfish off" : "Turn Stockfish on"}
                >
                    <span className="engine-switch-track">
                        <span className="engine-switch-thumb" />
                    </span>
                    <span className="engine-name">Stockfish</span>
                </button>
                <span className={`engine-status status-${statusKey}`}>
                    <span className="engine-status-dot" />
                    {enabled ? statusLabel : "Off"}
                </span>
                {onOpenSettings && (
                    <button
                        type="button"
                        className="engine-icon-button"
                        title="Stockfish settings"
                        aria-label="Open Stockfish settings"
                        onClick={onOpenSettings}
                    >
                        ⚙
                    </button>
                )}
            </div>

            {enabled && statusKey === "error" && (
                <div className="engine-error" role="alert">
                    <span>{engine?.error || "Stockfish failed to load."}</span>
                    {onRetry && (
                        <button
                            type="button"
                            className="engine-retry-button"
                            onClick={onRetry}
                        >
                            Retry
                        </button>
                    )}
                </div>
            )}

            {enabled && statusKey !== "error" && (
                <div className="engine-panel-body">
                    <div className="engine-summary">
                        <div
                            className={`engine-eval ${scoreTone(engine?.score)}`}
                            title="Evaluation from White's perspective"
                        >
                            {engine?.evaluation || "…"}
                        </div>
                        <div className="engine-summary-meta">
                            <div className="engine-best-move">
                                <span className="engine-meta-label">Best</span>
                                <strong>
                                    {engine?.bestMove &&
                                    engine.bestMove !== "--"
                                        ? engine.bestMove
                                        : "—"}
                                </strong>
                            </div>
                            <div className="engine-depth-meta">
                                <span className="engine-meta-label">Depth</span>
                                <span>
                                    {engine?.depth || 0}
                                    {engine?.seldepth > engine?.depth
                                        ? ` / ${engine.seldepth}`
                                        : ""}
                                </span>
                            </div>
                            {(engine?.nps > 0 || engine?.nodes > 0) && (
                                <div className="engine-depth-meta">
                                    <span className="engine-meta-label">
                                        Speed
                                    </span>
                                    <span>
                                        {engine?.nps > 0
                                            ? `${compactNumber(engine.nps)} n/s`
                                            : "—"}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="engine-lines">
                        {shownLines.map((line, index) => {
                            const pv = line.pv?.length
                                ? line.pv
                                : line.pvUci ?? [];
                            return (
                                <div
                                    className="engine-line"
                                    key={line.multipv ?? index}
                                >
                                    <span className="engine-line-eval">
                                        {line.evaluation ?? "--"}
                                    </span>
                                    <span
                                        className="engine-line-pv"
                                        title={pv.join(" ")}
                                    >
                                        {pv.length > 0
                                            ? pv.join(" ")
                                            : busy
                                              ? "Analyzing position…"
                                              : "Waiting for analysis…"}
                                    </span>
                                </div>
                            );
                        })}
                        {shownLines.length === 0 && (
                            <div className="engine-line engine-line-placeholder">
                                <span
                                    className={`engine-spinner ${busy ? "active" : ""}`}
                                />
                                {busy
                                    ? "Stockfish is initializing…"
                                    : "No analysis for this position yet."}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {enabled && statusKey !== "error" && onReview && (
                <div className="engine-panel-actions">
                    <button
                        type="button"
                        className="engine-review-button"
                        onClick={onReview}
                        title="Open the game review panel"
                    >
                        {reviewButtonLabel(reviewStatus)}
                    </button>
                    <span className="engine-review-hint">
                        Analyze every move in the game
                    </span>
                </div>
            )}

            <div className="engine-quick-settings">
                <button
                    type="button"
                    className={`engine-parameters-toggle ${settingsOpen ? "open" : ""}`}
                    aria-expanded={settingsOpen}
                    onClick={() => setSettingsOpen((open) => !open)}
                >
                    <span>Analysis parameters</span>
                    <span className="engine-chevron">
                        {settingsOpen ? "▾" : "▸"}
                    </span>
                </button>
                {settingsOpen && <EngineSettings compact />}
            </div>
        </div>
    );
}

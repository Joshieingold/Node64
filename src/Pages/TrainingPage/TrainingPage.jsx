import "./TrainingPage.css";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";

const STATUS_LABELS = {
    idle: "Starting session...",
    "awaiting-user": "Your move",
    correct: "Correct!",
    "wrong-move": "Not quite — try again",
    "line-complete": "Line complete ✓",
    "session-complete": "Session complete",
};

const COLOR_LABELS = {
    w: "White",
    b: "Black",
    both: "Both sides",
};

export default function TrainingPage({ view, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const {
        status,
        stats,
        userColor,
        colorChoice,
        sourceTitle,
        currentLineNumber,
        totalLines,
        lineLength,
        lineMoveIndex,
        hint,
    } = view.training;

    const isComplete = status === "session-complete";
    const linesProgress =
        totalLines > 0 ? Math.min(1, stats.linesCompleted / totalLines) : 0;
    const lineProgress =
        lineLength > 0 ? Math.min(1, lineMoveIndex / lineLength) : 0;
    const awaitingUser = status === "awaiting-user";
    const bannerClass =
        status === "correct" || status === "line-complete"
            ? "correct"
            : status === "wrong-move"
              ? "wrong"
              : "";
    const turnLabel =
        userColor === "both" ? "both sides" : COLOR_LABELS[userColor] ?? "";

    return (
        <div className="training-page">
            <div className="training-main">
                <div className="training-header">
                    <div className="training-source">
                        <span className="training-title">
                            {sourceTitle || view.title}
                        </span>
                        <span className="training-subtitle">
                            {view.title}
                        </span>
                    </div>
                    <div className="training-line-info">
                        {totalLines === 0
                            ? "No lines to train"
                            : isComplete
                              ? `${stats.linesCompleted} / ${totalLines} lines`
                              : `Line ${currentLineNumber} of ${totalLines}`}
                    </div>
                </div>
                <div className={`training-banner ${bannerClass}`} aria-live="polite">
                    {STATUS_LABELS[status] ?? ""}
                    {awaitingUser ? ` (${turnLabel})` : ""}
                </div>
                {isComplete ? (
                    <div className="training-complete-screen">
                        <h2>Session Complete</h2>
                        <p>
                            {stats.linesCompleted} / {totalLines} lines drilled
                            {stats.skipped > 0
                                ? ` · ${stats.skipped} skipped`
                                : ""}
                        </p>
                        <p>
                            {stats.correct} correct moves, {stats.incorrect}{" "}
                            mistakes, {stats.hints} hints
                        </p>
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_RESTART)}
                        >
                            Train Again
                        </button>
                    </div>
                ) : (
                    <div className="training-board-container">
                        <ChessBoardView
                            board={view.board}
                            {...boardActions}
                            width={34}
                        />
                    </div>
                )}
            </div>
            <aside className="training-side-panel">
                <section className="training-panel-section">
                    <h3>Session</h3>
                    <div className="training-progress-block">
                        <div className="training-progress-label">
                            <span>Lines drilled</span>
                            <span>
                                {stats.linesCompleted} / {totalLines}
                            </span>
                        </div>
                        <div className="training-progress-bar">
                            <div
                                className="training-progress-fill"
                                style={{
                                    width: `${linesProgress * 100}%`,
                                }}
                            />
                        </div>
                    </div>
                    <div className="training-progress-block">
                        <div className="training-progress-label">
                            <span>Current line</span>
                            <span>
                                {Math.min(lineMoveIndex, lineLength)} /{" "}
                                {lineLength} plies
                            </span>
                        </div>
                        <div className="training-progress-bar">
                            <div
                                className="training-progress-fill line"
                                style={{ width: `${lineProgress * 100}%` }}
                            />
                        </div>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>Statistics</h3>
                    <div className="training-stats-grid">
                        <div className="training-stat">
                            <span className="training-stat-value correct">
                                {stats.correct}
                            </span>
                            <span className="training-stat-label">Correct</span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value wrong">
                                {stats.incorrect}
                            </span>
                            <span className="training-stat-label">
                                Mistakes
                            </span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value">
                                {stats.hints}
                            </span>
                            <span className="training-stat-label">Hints</span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value">
                                {stats.skipped}
                            </span>
                            <span className="training-stat-label">Skipped</span>
                        </div>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>Options</h3>
                    <div className="training-color-picker">
                        <label htmlFor="training-color">Train as</label>
                        <select
                            id="training-color"
                            value={colorChoice}
                            onChange={(e) =>
                                dispatch(Commands.TRAIN_SET_COLOR, {
                                    color: e.target.value,
                                })
                            }
                        >
                            <option value="w">White</option>
                            <option value="b">Black</option>
                            <option value="both">Both sides</option>
                        </select>
                    </div>
                    <div className="training-button-row">
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_HINT)}
                            disabled={!awaitingUser}
                        >
                            Hint
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                dispatch(Commands.TRAIN_RESTART_LINE)
                            }
                            disabled={isComplete || totalLines === 0}
                        >
                            Replay line
                        </button>
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_SKIP_LINE)}
                            disabled={isComplete || totalLines === 0}
                        >
                            Skip line
                        </button>
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_RESTART)}
                            disabled={totalLines === 0}
                        >
                            Restart session
                        </button>
                    </div>
                </section>

                {hint && awaitingUser && (
                    <div className="training-hint">
                        Hint: <strong>{hint.san}</strong> ({hint.from} →{" "}
                        {hint.to})
                    </div>
                )}
                <div className="training-help">
                    Play the moves from the loaded PGN or repertoire line on the
                    board. Opponent moves are played automatically unless
                    training both sides.
                </div>
            </aside>
        </div>
    );
}

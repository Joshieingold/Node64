import { useEffect, useMemo, useRef, useState } from "react";
import "./TrainingPage.css";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import {
    BOARD_COLOR_PRESETS,
    BOARD_SIZE_MAX,
    BOARD_SIZE_MIN,
    BOARD_SIZE_STEP,
    PIECE_THEMES,
    findBoardColorPreset,
    getPieceSrc,
    useBoardPreferences,
} from "../../Components/ChessBoard/boardPreferences";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";
import { useTrainingPreferences } from "../../Workbench/trainingPreferences";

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

function TrainingBoard({ board, boardActions, preferredSize }) {
    const stageRef = useRef(null);
    const [size, setSize] = useState(preferredSize);

    useEffect(() => {
        const stage = stageRef.current;
        if (!stage) return;

        const measure = () => {
            const rect = stage.getBoundingClientRect();
            const available = Math.min(rect.width, rect.height);
            const next =
                available > 0
                    ? Math.max(160, Math.min(preferredSize, available))
                    : preferredSize;
            setSize((previous) =>
                Math.abs(previous - next) < 0.5 ? previous : next,
            );
        };

        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(stage);
        return () => observer.disconnect();
    }, [preferredSize]);

    return (
        <div className="training-board-stage" ref={stageRef}>
            <ChessBoardView
                board={board}
                {...boardActions}
                width={size / 16}
            />
        </div>
    );
}

export default function TrainingPage({ view, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const {
        preferences: boardPreferences,
        updatePreferences: updateBoardPreferences,
        resetPreferences: resetBoardPreferences,
    } = useBoardPreferences();
    const {
        preferences: trainingPreferences,
        updatePreferences: updateTrainingPreferences,
    } = useTrainingPreferences();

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
        autoAdvance,
        shuffleLines,
    } = view.training;

    const isComplete = status === "session-complete";
    const linesProgress =
        totalLines > 0 ? Math.min(1, stats.linesCompleted / totalLines) : 0;
    const lineProgress =
        lineLength > 0 ? Math.min(1, lineMoveIndex / lineLength) : 0;
    const awaitingUser = status === "awaiting-user";
    const attempts = stats.correct + stats.incorrect;
    const accuracy = attempts > 0 ? Math.round((stats.correct / attempts) * 100) : 0;
    const bannerClass =
        status === "correct" || status === "line-complete"
            ? "correct"
            : status === "wrong-move"
              ? "wrong"
              : "";
    const turnLabel =
        userColor === "both" ? "both sides" : COLOR_LABELS[userColor] ?? "";
    const statusLabel =
        status === "line-complete" && !autoAdvance
            ? "Line complete ✓ — next line when ready"
            : STATUS_LABELS[status] ?? "";
    const colorPreset = findBoardColorPreset(
        boardPreferences.lightSquare,
        boardPreferences.darkSquare,
    );
    const colorPresetValue = colorPreset?.id ?? "custom";

    const displayBoard = useMemo(() => {
        if (!hint || !awaitingUser || !trainingPreferences.hintArrow) {
            return view.board;
        }
        const arrows = (view.board.arrows ?? []).filter(
            (arrow) => !(arrow.from === hint.from && arrow.to === hint.to),
        );
        return {
            ...view.board,
            arrows: [...arrows, { from: hint.from, to: hint.to, color: "B" }],
        };
    }, [view.board, hint, awaitingUser, trainingPreferences.hintArrow]);

    const handleColorPresetChange = (event) => {
        const preset = BOARD_COLOR_PRESETS.find(
            (item) => item.id === event.target.value,
        );
        if (!preset) return;
        updateBoardPreferences({
            lightSquare: preset.light,
            darkSquare: preset.dark,
        });
    };

    const handleAutoAdvanceChange = (event) => {
        const enabled = event.target.checked;
        updateTrainingPreferences({ autoAdvance: enabled });
        dispatch(Commands.TRAIN_SET_AUTO_ADVANCE, { enabled });
    };

    const handleShuffleChange = (event) => {
        const enabled = event.target.checked;
        updateTrainingPreferences({ shuffleLines: enabled });
        dispatch(Commands.TRAIN_SET_SHUFFLE, { enabled });
    };

    const handleHintArrowChange = (event) => {
        updateTrainingPreferences({ hintArrow: event.target.checked });
    };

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
                    {statusLabel}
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
                            mistakes, {stats.hints} hints · {accuracy}% accuracy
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
                        <TrainingBoard
                            board={displayBoard}
                            boardActions={boardActions}
                            preferredSize={boardPreferences.size}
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
                        <div className="training-stat wide">
                            <span className="training-stat-value">
                                {accuracy}%
                            </span>
                            <span className="training-stat-label">
                                Move accuracy
                            </span>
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
                    <div className="training-toggles">
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={autoAdvance}
                                onChange={handleAutoAdvanceChange}
                            />
                            <span>Auto-advance lines</span>
                        </label>
                        <label
                            className="training-toggle"
                            title="Shuffle the line order when a session starts"
                        >
                            <input
                                type="checkbox"
                                checked={shuffleLines}
                                onChange={handleShuffleChange}
                            />
                            <span>Shuffle line order</span>
                        </label>
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={trainingPreferences.hintArrow}
                                onChange={handleHintArrowChange}
                            />
                            <span>Show hint arrow</span>
                        </label>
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
                            onClick={() => dispatch(Commands.TRAIN_NEXT_LINE)}
                            disabled={status !== "line-complete"}
                        >
                            Next line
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
                            onClick={() => dispatch(Commands.FLIP_BOARD)}
                        >
                            Flip board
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

                <section className="training-panel-section">
                    <h3>Board Appearance</h3>
                    <div className="training-setting">
                        <label htmlFor="training-board-size">
                            <span>Board size</span>
                            <span className="training-setting-value">
                                {boardPreferences.size}px
                            </span>
                        </label>
                        <input
                            id="training-board-size"
                            type="range"
                            min={BOARD_SIZE_MIN}
                            max={BOARD_SIZE_MAX}
                            step={BOARD_SIZE_STEP}
                            value={boardPreferences.size}
                            title="The board shrinks to fit if the window is too small"
                            onChange={(e) =>
                                updateBoardPreferences({
                                    size: Number(e.target.value),
                                })
                            }
                        />
                    </div>
                    <div className="training-color-picker">
                        <label htmlFor="training-piece-set">Pieces</label>
                        <div className="training-piece-select">
                            <img
                                src={getPieceSrc(
                                    { color: "w", type: "n" },
                                    boardPreferences.pieceSet,
                                )}
                                alt=""
                            />
                            <img
                                src={getPieceSrc(
                                    { color: "b", type: "k" },
                                    boardPreferences.pieceSet,
                                )}
                                alt=""
                            />
                            <select
                                id="training-piece-set"
                                value={boardPreferences.pieceSet}
                                onChange={(e) =>
                                    updateBoardPreferences({
                                        pieceSet: e.target.value,
                                    })
                                }
                            >
                                {PIECE_THEMES.map((theme) => (
                                    <option key={theme.id} value={theme.id}>
                                        {theme.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="training-color-picker">
                        <label htmlFor="training-board-colors">
                            Board colors
                        </label>
                        <select
                            id="training-board-colors"
                            value={colorPresetValue}
                            onChange={handleColorPresetChange}
                        >
                            {BOARD_COLOR_PRESETS.map((preset) => (
                                <option key={preset.id} value={preset.id}>
                                    {preset.label}
                                </option>
                            ))}
                            <option
                                value="custom"
                                disabled={colorPresetValue !== "custom"}
                            >
                                Custom
                            </option>
                        </select>
                    </div>
                    <div className="training-color-inputs">
                        <label htmlFor="training-light-square">
                            <span>Light</span>
                            <input
                                id="training-light-square"
                                type="color"
                                value={boardPreferences.lightSquare}
                                onChange={(e) =>
                                    updateBoardPreferences({
                                        lightSquare: e.target.value,
                                    })
                                }
                            />
                        </label>
                        <label htmlFor="training-dark-square">
                            <span>Dark</span>
                            <input
                                id="training-dark-square"
                                type="color"
                                value={boardPreferences.darkSquare}
                                onChange={(e) =>
                                    updateBoardPreferences({
                                        darkSquare: e.target.value,
                                    })
                                }
                            />
                        </label>
                    </div>
                    <button
                        type="button"
                        className="training-reset-appearance"
                        onClick={resetBoardPreferences}
                    >
                        Reset appearance
                    </button>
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
                    training both sides. Use Hint for the next move and F to
                    flip the board.
                </div>
            </aside>
        </div>
    );
}

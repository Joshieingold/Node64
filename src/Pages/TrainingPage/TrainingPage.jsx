import { useEffect, useMemo, useState } from "react";
import "./TrainingPage.css";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import MaterialDock from "../../Components/MaterialDock/MaterialDock";
import EnginePanel from "../../Components/StockFish/EnginePanel";
import EvalBar from "../../Components/StockFish/EvalBar";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";
import { useTrainingPreferences } from "../../Workbench/trainingPreferences";
import { useEnginePreferences } from "../../Workbench/enginePreferences";
import { bestMoveArrow } from "../../Engine/analysis";
import CollapsibleSection from "../../ReusableComponents/CollapsibleSection";
import {
    moveSpeechText,
    speakText,
    stopSpeech,
} from "../../Documents/Utils/MoveSpeech";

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

function PlayVsEnginePage({ view, workbench, dispatch, boardActions }) {
    const { preferences: trainingPreferences, updatePreferences } =
        useTrainingPreferences();
    const play = view.training.play;
    const moveAnnouncement = view.training.moveAnnouncement ?? null;
    const gameOver = play.status === "game-over";

    useEffect(() => {
        if (!moveAnnouncement?.id) return;
        if (!trainingPreferences.ttsMoves) return;
        speakText(moveSpeechText(moveAnnouncement));
    }, [moveAnnouncement?.id, trainingPreferences.ttsMoves]);

    useEffect(() => {
        if (!trainingPreferences.ttsMoves) stopSpeech();
    }, [trainingPreferences.ttsMoves]);

    useEffect(() => () => stopSpeech(), []);
    const userColor = play.userColor ?? view.training.userColor;
    const lineExhausted =
        play.lineLength > 0 && play.linePly >= play.lineLength;
    const lineDeviated =
        play.lineLength > 0 && !play.lineActive && !lineExhausted;
    const engineStatusText = (thinking = true) => {
        if (play.engineStatus === "line") {
            return thinking ? "Following opening line…" : "Line move played";
        }
        if (play.engineStatus === "book") {
            return thinking
                ? "Looking up database opening move…"
                : "Database book move played";
        }
        return thinking
            ? "Stockfish is thinking…"
            : play.engineStatus === "error"
              ? "Engine error"
              : "Ready";
    };
    const bannerText = gameOver
        ? play.resultText || "Game over"
        : play.engineThinking
          ? engineStatusText(true)
          : play.engineError
            ? `Engine error: ${play.engineError}`
            : "Your move";

    return (
        <div className="training-page engine-play-page">
            <div className="training-main">
                <div className="training-header">
                    <div className="training-source">
                        <span className="training-title">
                            {play.sourceTitle || view.title}
                        </span>
                        <span className="training-subtitle">{view.title}</span>
                    </div>
                    <div className="training-line-info">
                        {userColor === "b" ? "Playing Black" : "Playing White"}
                        {play.lineLength > 0
                            ? ` · Line ${Math.min(
                                  play.linePly,
                                  play.lineLength,
                              )}/${play.lineLength}`
                            : ""}
                        {play.book
                            ? ` · Book ${play.bookPlies} move${
                                  play.bookPlies === 1 ? "" : "s"
                              }`
                            : ""}
                    </div>
                </div>

                <div
                    className={`training-banner ${
                        gameOver ? "correct" : ""
                    } ${
                        play.engineError && !gameOver ? "wrong" : ""
                    }`}
                    aria-live="polite"
                >
                    {bannerText}
                </div>

                {gameOver ? (
                    <div className="training-complete-screen">
                        <h2>{play.resultText || "Game over"}</h2>
                        <p>
                            {play.lineLength > 0
                                ? lineExhausted
                                    ? "Opening line followed to the end, then Stockfish played on its own."
                                    : lineDeviated
                                      ? "Opening line deviated — Stockfish played on its own."
                                      : "Opening line practice."
                                : "Play from position vs Stockfish"}
                        </p>
                        <div className="training-button-row">
                            <button
                                type="button"
                                onClick={() =>
                                    dispatch(Commands.TRAIN_RESTART)
                                }
                            >
                                Play again
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    dispatch(Commands.TRAIN_PLAY_SET_COLOR, {
                                        color: userColor === "w" ? "b" : "w",
                                    })
                                }
                            >
                                Switch to {userColor === "w" ? "Black" : "White"}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="training-board-container">
                        <MaterialDock material={view.board.material} />
                        <div className="training-board-row">
                            <div className="training-board-stage">
                                <ChessBoardView
                                    board={view.board}
                                    blindfold={trainingPreferences.blindfold}
                                    {...boardActions}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <aside className="training-side-panel">
                <section className="training-panel-section">
                    <h3>Play vs Stockfish</h3>
                    <div className="training-color-picker">
                        <label htmlFor="play-color">Play as</label>
                        <select
                            id="play-color"
                            value={userColor}
                            onChange={(event) =>
                                dispatch(Commands.TRAIN_PLAY_SET_COLOR, {
                                    color: event.target.value,
                                })
                            }
                        >
                            <option value="w">White</option>
                            <option value="b">Black</option>
                        </select>
                    </div>
                    {play.lineLength > 0 && (
                        <div className="engine-play-line-info">
                            <div>
                                <span>Opening line</span>
                                <strong>
                                    {play.lineLabel || "Selected line"}
                                </strong>
                            </div>
                            <div>
                                <span>Line progress</span>
                                <strong>
                                    {Math.min(play.linePly, play.lineLength)} /{" "}
                                    {play.lineLength} plies
                                </strong>
                            </div>
                            <div className="engine-play-line-state">
                                {lineExhausted
                                    ? "Line exhausted — Stockfish plays on its own."
                                    : lineDeviated
                                      ? "Line deviated — Stockfish plays on its own."
                                      : play.lineActive
                                        ? "Following the selected opening line."
                                        : "Preparing line…"}
                            </div>
                        </div>
                    )}
                    {play.book && (
                        <div className="engine-play-line-info">
                            <div>
                                <span>Opponent</span>
                                <strong>
                                    {play.book.kind === "player"
                                        ? play.book.player
                                        : play.book.databaseName}
                                </strong>
                            </div>
                            <div>
                                <span>Book source</span>
                                <strong>
                                    {play.book.kind === "player"
                                        ? `${play.book.databaseName} · player moves`
                                        : `${play.book.databaseName} · database moves`}
                                </strong>
                            </div>
                            <div>
                                <span>Book moves played</span>
                                <strong>
                                    {play.bookPlies}
                                    {play.bookLastGames > 0
                                        ? ` · last seen ${play.bookLastGames} game${
                                              play.bookLastGames === 1
                                                  ? ""
                                                  : "s"
                                          }`
                                        : ""}
                                </strong>
                            </div>
                            <div className="engine-play-line-state">
                                {play.bookActive
                                    ? "Following the database opening book. Stockfish takes over when out of book."
                                    : "Out of book — Stockfish plays on its own."}
                            </div>
                        </div>
                    )}
                </section>

                <section className="training-panel-section">
                    <h3>Stockfish</h3>
                    <div className="engine-play-engine-status">
                        {play.engineError ? (
                            <span className="wrong">{play.engineError}</span>
                        ) : play.engineThinking ? (
                            <span>{engineStatusText(true)}</span>
                        ) : (
                            <span
                                className={
                                    play.engineStatus === "error"
                                        ? "wrong"
                                        : "ready"
                                }
                            >
                                {engineStatusText(false)}
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        className="training-open-settings"
                        onClick={() => workbench?.setSettingsOpen(true)}
                    >
                        Engine & board settings…
                    </button>
                </section>

                <section className="training-panel-section">
                    <h3>Options</h3>
                    <div className="training-toggles">
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={trainingPreferences.blindfold}
                                onChange={(event) =>
                                    updatePreferences({
                                        blindfold: event.target.checked,
                                    })
                                }
                            />
                            <span>Blindfold mode</span>
                        </label>
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={trainingPreferences.ttsMoves}
                                onChange={(event) =>
                                    updatePreferences({
                                        ttsMoves: event.target.checked,
                                    })
                                }
                            />
                            <span>Read moves aloud (TTS)</span>
                        </label>
                    </div>
                    <div className="training-button-row">
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_RESTART)}
                        >
                            Restart game
                        </button>
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.FLIP_BOARD)}
                        >
                            Flip board
                        </button>
                    </div>
                </section>

                <div className="training-help">
                    Play a game from this position against Stockfish. The engine
                    moves automatically; change “Play as” to switch sides. When
                    an opening line is loaded, the engine follows it until it is
                    exhausted, then plays on its own.
                </div>
            </aside>
        </div>
    );
}

function BlindfoldStoryPage({ view, dispatch, boardActions }) {
    const story = view.training.story;
    const announcement = story?.announcement ?? null;

    useEffect(() => {
        if (!story?.voiceMoves || !announcement?.id) {
            stopSpeech();
            return;
        }
        speakText(moveSpeechText(announcement));
    }, [announcement?.id, story?.voiceMoves]);

    useEffect(() => () => stopSpeech(), []);

    if (!story) return null;

    const complete = story.phase === "complete";
    const quiz = story.phase === "quiz";
    const feedback = story.phase === "feedback" ? story.feedback : null;
    const progress =
        story.totalPlies > 0
            ? Math.min(1, story.ply / story.totalPlies)
            : 0;
    const quizAccuracy =
        story.stats.quizAnswered > 0
            ? Math.round(
                  (story.stats.quizCorrect / story.stats.quizAnswered) * 100,
              )
            : 0;
    const bannerText = complete
        ? "All done — you finished the story."
        : quiz
          ? "Your turn: click the squares that match the question, then press Check answer."
          : feedback
            ? feedback.correct
                ? "Correct! Press Continue story to keep going."
                : "Not quite. Green squares are right. Red squares were extra picks."
            : story.playing
              ? "Just listen. The moves are being read out. Press Pause any time."
              : "Paused. Press Play to keep going, or Read next move to hear one move.";
    const bannerClass = feedback
        ? feedback.correct
            ? "correct"
            : "wrong"
        : complete
          ? "correct"
          : "";

    return (
        <div className="training-page story-page">
            <div className="training-main">
                <div className="training-header">
                    <div className="training-source">
                        <span className="training-title">
                            {story.sourceTitle || view.title}
                        </span>
                        <span className="training-subtitle">
                            {view.title}
                            {story.showBoard
                                ? " · board is shown so you can check the position"
                                : " · board stays hidden while you listen"}
                        </span>
                    </div>
                    <div className="training-line-info">
                        Move {Math.min(story.ply, story.totalPlies)} /{" "}
                        {story.totalPlies}
                    </div>
                </div>

                <div
                    className={`training-banner ${bannerClass}`}
                    aria-live="polite"
                >
                    {bannerText}
                </div>

                {quiz && story.question && (
                    <div className="story-quiz-card">
                        <div className="story-quiz-label">Your turn</div>
                        <div className="story-quiz-prompt">
                            {story.question.prompt}
                        </div>
                        <p className="story-quiz-help">
                            Click squares on the empty board. Click a square
                            again to remove it. When your answer is ready,
                            press Check answer.
                        </p>
                        <div className="story-quiz-picks">
                            {story.selectedSquares.length === 0 ? (
                                <span>No squares picked yet.</span>
                            ) : (
                                <>
                                    <span>Your picks:</span>
                                    {story.selectedSquares.map((square) => (
                                        <span
                                            key={square}
                                            className="story-pick-chip"
                                        >
                                            {square}
                                        </span>
                                    ))}
                                </>
                            )}
                        </div>
                        <div className="story-quiz-actions">
                            <button
                                type="button"
                                disabled={story.selectedSquares.length === 0}
                                onClick={() =>
                                    dispatch(Commands.TRAIN_STORY_SUBMIT)
                                }
                            >
                                Check answer
                            </button>
                            <button
                                type="button"
                                disabled={story.selectedSquares.length === 0}
                                onClick={() =>
                                    dispatch(Commands.TRAIN_STORY_CLEAR)
                                }
                            >
                                Clear picks
                            </button>
                        </div>
                    </div>
                )}

                {feedback && (
                    <div
                        className={`story-feedback ${
                            feedback.correct ? "correct" : "wrong"
                        }`}
                    >
                        <div className="story-feedback-text">
                            <strong>
                                {feedback.correct ? "Correct!" : "Not quite."}
                            </strong>
                            <span>
                                Right squares:{" "}
                                {feedback.expected.join(", ")}
                            </span>
                            {feedback.selected.some(
                                (square) =>
                                    !feedback.expected.includes(square),
                            ) && (
                                <span>
                                    Extra picks:{" "}
                                    {feedback.selected
                                        .filter(
                                            (square) =>
                                                !feedback.expected.includes(
                                                    square,
                                                ),
                                        )
                                        .join(", ")}
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() =>
                                dispatch(Commands.TRAIN_STORY_CONTINUE)
                            }
                        >
                            {story.ply >= story.totalPlies
                                ? "See results"
                                : "Continue story"}
                        </button>
                    </div>
                )}

                {complete ? (
                    <div className="training-complete-screen">
                        <h2>Story finished</h2>
                        <p>
                            You heard {story.totalPlies} moves and got{" "}
                            {story.stats.quizCorrect} of{" "}
                            {story.stats.quizAnswered} questions right.
                        </p>
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_RESTART)}
                        >
                            Read it again
                        </button>
                    </div>
                ) : (
                    <div className="training-board-container">
                        <div className="training-board-row">
                            <div className="training-board-stage">
                                <ChessBoardView
                                    board={view.board}
                                    {...boardActions}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <aside className="training-side-panel">
                <section className="training-panel-section">
                    <h3>Story controls</h3>
                    <div className="training-progress-block">
                        <div className="training-progress-label">
                            <span>Moves read</span>
                            <span>
                                {Math.min(story.ply, story.totalPlies)} of{" "}
                                {story.totalPlies}
                            </span>
                        </div>
                        <div className="training-progress-bar">
                            <div
                                className="training-progress-fill"
                                style={{ width: `${progress * 100}%` }}
                            />
                        </div>
                    </div>
                    <div className="training-color-picker">
                        <label htmlFor="story-difficulty">
                            How often to ask questions
                        </label>
                        <select
                            id="story-difficulty"
                            value={story.difficulty}
                            onChange={(event) =>
                                dispatch(
                                    Commands.TRAIN_STORY_SET_DIFFICULTY,
                                    { difficulty: event.target.value },
                                )
                            }
                        >
                            {(story.difficulties ?? []).map((option) => (
                                <option
                                    key={option.value}
                                    value={option.value}
                                >
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="training-button-row">
                        <button
                            type="button"
                            disabled={story.phase !== "story"}
                            onClick={() =>
                                dispatch(
                                    Commands.TRAIN_STORY_PLAY_PAUSE,
                                    { playing: !story.playing },
                                )
                            }
                        >
                            {story.playing ? "Pause" : "Play"}
                        </button>
                        <button
                            type="button"
                            disabled={story.phase !== "story"}
                            onClick={() =>
                                dispatch(Commands.TRAIN_STORY_STEP)
                            }
                        >
                            Read next move
                        </button>
                        <button
                            type="button"
                            disabled={!story.lastMove}
                            onClick={() =>
                                dispatch(Commands.TRAIN_STORY_REPLAY)
                            }
                        >
                            Repeat last move
                        </button>
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_RESTART)}
                        >
                            Start over
                        </button>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>Reading options</h3>
                    <div className="training-toggles">
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={story.showMoveText}
                                onChange={(event) =>
                                    dispatch(
                                        Commands.TRAIN_STORY_SET_TEXT,
                                        { enabled: event.target.checked },
                                    )
                                }
                            />
                            <span>Write moves as text</span>
                        </label>
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={story.voiceMoves}
                                onChange={(event) =>
                                    dispatch(
                                        Commands.TRAIN_STORY_SET_VOICE,
                                        { enabled: event.target.checked },
                                    )
                                }
                            />
                            <span>Read moves out loud</span>
                        </label>
                        <label
                            className="training-toggle"
                            title="Show the real pieces so you can check the position"
                        >
                            <input
                                type="checkbox"
                                checked={story.showBoard}
                                onChange={(event) =>
                                    dispatch(
                                        Commands.TRAIN_STORY_SET_BOARD,
                                        { enabled: event.target.checked },
                                    )
                                }
                            />
                            <span>Show board so I can check</span>
                        </label>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>Moves read so far</h3>
                    {story.showMoveText ? (
                        <div className="story-feed" aria-live="polite">
                            {story.log.length === 0 ? (
                                <span className="story-feed-empty">
                                    Moves will appear here as they are read.
                                </span>
                            ) : (
                                story.log.map((entry) => (
                                    <span
                                        key={`${entry.ply}-${entry.san}`}
                                        className={`story-feed-move ${entry.color}`}
                                    >
                                        {entry.color === "w"
                                            ? `${Math.ceil(entry.ply / 2)}. `
                                            : ""}
                                        {entry.san}
                                    </span>
                                ))
                            )}
                        </div>
                    ) : (
                        <div className="story-feed-empty">
                            Move text is turned off. Turn on “Show moves as
                            text” under Reading options to see the moves.
                        </div>
                    )}
                </section>

                <section className="training-panel-section">
                    <h3>Quiz score</h3>
                    <div className="training-stats-grid">
                        <div className="training-stat">
                            <span className="training-stat-value correct">
                                {story.stats.quizCorrect}
                            </span>
                            <span className="training-stat-label">
                                Right answers
                            </span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value">
                                {story.stats.quizAnswered}
                            </span>
                            <span className="training-stat-label">
                                Questions answered
                            </span>
                        </div>
                        <div className="training-stat wide">
                            <span className="training-stat-value">
                                {quizAccuracy}%
                            </span>
                            <span className="training-stat-label">
                                Score
                            </span>
                        </div>
                    </div>
                </section>

                <div className="training-help story-help">
                    <strong>How this works</strong>
                    <ol>
                        <li>
                            Listen to the moves. The board stays hidden on
                            purpose.
                        </li>
                        <li>
                            When a question appears, click the squares you
                            think are right on the empty board.
                        </li>
                        <li>
                            Press Check answer. Green squares are right. Red
                            squares were extra picks.
                        </li>
                        <li>
                            Turn on “Show board so I can check” any time you
                            want to see the pieces.
                        </li>
                    </ol>
                </div>
            </aside>
        </div>
    );
}

function PuzzlePage({ view, workbench, dispatch, boardActions }) {
    const puzzle = view.training.puzzle;
    if (!puzzle) return null;
    const {
        status,
        feedback,
        hint,
        stats,
        solutionLine,
        sideToMoveLabel,
        userMovesPlayed,
        totalUserMoves,
        canShowSolution,
    } = puzzle;
    const solved = status === "solved";
    const showingSolution = status === "solution";
    const awaiting = status === "awaiting-user";
    const replying = status === "opponent-replying";
    const bannerText =
        status === "puzzle-empty"
            ? "No puzzles are available."
            : solved
              ? feedback?.message || "Solved! Press Next puzzle to continue."
              : showingSolution
                ? "The solution is shown on the board and in the side panel."
                : replying
                  ? "Correct! Watch the opponent's reply."
                  : status === "wrong-move"
                    ? feedback?.message || "That is not the best move. Try again."
                    : `Find the best move for ${sideToMoveLabel}.`;
    const bannerClass =
        solved || replying
            ? "correct"
            : status === "wrong-move"
              ? "wrong"
              : "";
    const displayBoard = useMemo(() => {
        if (!hint) return view.board;
        return {
            ...view.board,
            arrows: [
                ...(view.board.arrows ?? []),
                { from: hint.from, to: hint.to, color: "B" },
            ],
        };
    }, [view.board, hint]);

    return (
        <div className="training-page puzzle-page">
            <div className="training-main">
                <div className="training-header">
                    <div className="training-source">
                        <span className="training-title">
                            {view.training.sourceTitle || view.title}
                        </span>
                        <span className="training-subtitle">
                            {puzzle.total > 0
                                ? `Puzzle ${puzzle.number} of ${puzzle.total}`
                                : "Puzzle Trainer"}
                        </span>
                    </div>
                    <div className="training-line-info">
                        {sideToMoveLabel} to move
                        {puzzle.rating
                            ? ` · Rating ${puzzle.rating}`
                            : ""}
                    </div>
                </div>

                <div
                    className={`training-banner ${bannerClass}`}
                    aria-live="polite"
                >
                    {bannerText}
                </div>

                <div className="puzzle-prompt">
                    <div className="puzzle-prompt-main">
                        <span className="puzzle-prompt-title">
                            {puzzle.title || "Find the best move"}
                        </span>
                        {puzzle.themeLabel && (
                            <span className="puzzle-prompt-themes">
                                {puzzle.themeLabel}
                            </span>
                        )}
                    </div>
                    <div className="puzzle-prompt-progress">
                        {totalUserMoves > 0
                            ? `Move ${Math.min(
                                  userMovesPlayed + 1,
                                  totalUserMoves,
                              )} of ${totalUserMoves}`
                            : ""}
                    </div>
                </div>

                {hint && awaiting && (
                    <div className="puzzle-hint">
                        Hint: move the piece on{" "}
                        <strong>{hint.from}</strong>.
                    </div>
                )}

                <div className="training-board-container">
                    <div className="training-board-row">
                        <div className="training-board-stage">
                            <ChessBoardView
                                board={displayBoard}
                                {...boardActions}
                            />
                        </div>
                    </div>
                </div>
            </div>

            <aside className="training-side-panel">
                <section className="training-panel-section">
                    <h3>Progress</h3>
                    <div className="training-stats-grid">
                        <div className="training-stat">
                            <span className="training-stat-value correct">
                                {stats.solved}
                            </span>
                            <span className="training-stat-label">Solved</span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value wrong">
                                {stats.failed}
                            </span>
                            <span className="training-stat-label">Missed</span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value">
                                {stats.hints}
                            </span>
                            <span className="training-stat-label">Hints</span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value">
                                {stats.mistakes}
                            </span>
                            <span className="training-stat-label">
                                Wrong tries
                            </span>
                        </div>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>Puzzle</h3>
                    <div className="training-button-row">
                        <button
                            type="button"
                            onClick={() => dispatch(Commands.TRAIN_HINT)}
                            disabled={!awaiting}
                        >
                            Show hint
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                dispatch(Commands.TRAIN_PUZZLE_SOLUTION)
                            }
                            disabled={!canShowSolution}
                        >
                            Show solution
                        </button>
                    </div>
                    <div className="training-button-row">
                        <button
                            type="button"
                            onClick={() =>
                                dispatch(Commands.TRAIN_PUZZLE_PREVIOUS)
                            }
                            disabled={puzzle.total <= 1}
                        >
                            Previous
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                dispatch(Commands.TRAIN_PUZZLE_RESTART)
                            }
                        >
                            Restart
                        </button>
                        <button
                            type="button"
                            className="primary"
                            onClick={() => dispatch(Commands.TRAIN_PUZZLE_NEXT)}
                            disabled={puzzle.total <= 1}
                        >
                            Next puzzle
                        </button>
                    </div>
                </section>

                {(solved || showingSolution) && solutionLine && (
                    <section className="training-panel-section">
                        <h3>Solution</h3>
                        <div className="puzzle-solution">{solutionLine}</div>
                    </section>
                )}

                <section className="training-panel-section">
                    <h3>About this puzzle</h3>
                    <div className="puzzle-meta">
                        <div>
                            <span>Puzzle ID</span>
                            <strong>{puzzle.id}</strong>
                        </div>
                        <div>
                            <span>Side to move</span>
                            <strong>{sideToMoveLabel}</strong>
                        </div>
                        {puzzle.rating && (
                            <div>
                                <span>Rating</span>
                                <strong>{puzzle.rating}</strong>
                            </div>
                        )}
                        <div>
                            <span>Source</span>
                            <strong>{puzzle.source}</strong>
                        </div>
                    </div>
                </section>

                <div className="training-help">
                    Play the best move for the side to move. Your opponent
                    answers automatically. Use Show hint if you get stuck, or
                    Show solution to see the full line.
                </div>
            </aside>
        </div>
    );
}

function SquareDrillPage({ view, workbench, dispatch, boardActions }) {
    const drill = view.training.drill;
    const running = drill.status === "drill-running";
    const complete = drill.status === "drill-complete";
    const ready = drill.status === "drill-ready";
    const board = useMemo(
        () => ({ ...view.board, turn: null }),
        [view.board],
    );
    const timePct =
        drill.duration > 0
            ? Math.max(0, Math.min(1, drill.timeLeft / drill.duration))
            : 0;
    const bannerText = ready
        ? "Ready — choose a duration and press Start"
        : running
          ? `Find and click ${drill.target}`
          : `Time's up! You scored ${drill.score}`;
    const bannerClass = complete ? "correct" : "";

    return (
        <div className="training-page square-drill-page">
            <div className="training-main">
                <div className="training-header">
                    <div className="training-source">
                        <span className="training-title">
                            {view.training.sourceTitle || view.title}
                        </span>
                        <span className="training-subtitle">{view.title}</span>
                    </div>
                    <div className="training-line-info">
                        Best ({drill.duration}s): {drill.best}
                    </div>
                </div>

                <div className={`training-banner ${bannerClass}`} aria-live="polite">
                    {bannerText}
                </div>

                <div
                    className={`square-drill-prompt ${
                        running ? "running" : ""
                    } ${
                        drill.feedback?.result === "wrong" && running
                            ? "wrong"
                            : ""
                    }`}
                >
                    {running ? (
                        <>
                            <span className="square-drill-prompt-label">
                                Click
                            </span>
                            <span className="square-drill-target">
                                {drill.target}
                            </span>
                            <span className="square-drill-timer">
                                {drill.timeLeft.toFixed(1)}s
                            </span>
                        </>
                    ) : complete ? (
                        <span className="square-drill-complete-score">
                            {drill.score} squares
                            {drill.newBest ? " · New high score!" : ""}
                        </span>
                    ) : (
                        <span className="square-drill-prompt-label">
                            {drill.duration} second drill — start when ready
                        </span>
                    )}
                </div>

                <div className="square-drill-timer-bar">
                    <div
                        className="square-drill-timer-fill"
                        style={{ width: `${timePct * 100}%` }}
                    />
                </div>

                <div className="training-board-container">
                    <div className="training-board-row">
                        <div className="training-board-stage">
                            <ChessBoardView board={board} {...boardActions} />
                        </div>
                    </div>
                </div>
            </div>

            <aside className="training-side-panel">
                <section className="training-panel-section">
                    <h3>Square Drill</h3>
                    <div className="training-stats-grid">
                        <div className="training-stat">
                            <span className="training-stat-value correct">
                                {drill.score}
                            </span>
                            <span className="training-stat-label">Score</span>
                        </div>
                        <div className="training-stat">
                            <span className="training-stat-value wrong">
                                {drill.misses}
                            </span>
                            <span className="training-stat-label">Misses</span>
                        </div>
                        <div className="training-stat wide">
                            <span className="training-stat-value">
                                {running
                                    ? `${drill.timeLeft.toFixed(1)}s`
                                    : `${drill.duration}s`}
                            </span>
                            <span className="training-stat-label">
                                Time remaining
                            </span>
                        </div>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>Duration</h3>
                    <div className="square-drill-durations">
                        {drill.durations.map((duration) => (
                            <button
                                type="button"
                                key={duration}
                                className={
                                    duration === drill.duration ? "active" : ""
                                }
                                disabled={running}
                                onClick={() =>
                                    dispatch(Commands.TRAIN_DRILL_SET_DURATION, {
                                        duration,
                                    })
                                }
                            >
                                {duration}s
                                <span>{drill.highScores?.[duration] ?? 0}</span>
                            </button>
                        ))}
                    </div>
                    <div className="training-button-row">
                        <button
                            type="button"
                            onClick={() =>
                                dispatch(Commands.TRAIN_DRILL_START)
                            }
                        >
                            {running ? "Restart drill" : "Start drill"}
                        </button>
                        <button
                            type="button"
                            disabled={ready}
                            onClick={() =>
                                dispatch(Commands.TRAIN_DRILL_RESET)
                            }
                        >
                            Reset
                        </button>
                    </div>
                </section>

                <section className="training-panel-section">
                    <h3>High Scores</h3>
                    <div className="square-drill-highscores">
                        {drill.durations.map((duration) => (
                            <div key={duration}>
                                <span>{duration}s</span>
                                <strong>
                                    {drill.highScores?.[duration] ?? 0}
                                </strong>
                            </div>
                        ))}
                    </div>
                    <button
                        type="button"
                        className="training-open-settings"
                        onClick={() => workbench?.setSettingsOpen(true)}
                    >
                        Board appearance & size…
                    </button>
                </section>

                <div className="training-help">
                    Click the named square as quickly as possible. Each correct
                    square moves you to a new target; mistakes count but do not
                    cost time. High scores are saved per duration.
                </div>
            </aside>
        </div>
    );
}

export default function TrainingPage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const {
        preferences: trainingPreferences,
        updatePreferences: updateTrainingPreferences,
    } = useTrainingPreferences();
    const { preferences: enginePreferences } = useEnginePreferences();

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
        typedMoveError,
        autoAdvance,
        shuffleLines,
        transpositions,
    } = view.training;
    const [typedMove, setTypedMove] = useState("");
    const moveAnnouncement = view.training.moveAnnouncement ?? null;

    useEffect(() => {
        if (!moveAnnouncement?.id) return;
        if (!trainingPreferences.ttsMoves) return;
        speakText(moveSpeechText(moveAnnouncement));
    }, [moveAnnouncement?.id, trainingPreferences.ttsMoves]);

    useEffect(() => {
        if (!trainingPreferences.ttsMoves) stopSpeech();
    }, [trainingPreferences.ttsMoves]);

    useEffect(() => () => stopSpeech(), []);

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
    const displayBoard = useMemo(() => {
        let arrows = [...(view.board.arrows ?? [])];
        let changed = false;
        if (enginePreferences.showBestMoveArrow) {
            const arrow = bestMoveArrow(view.engine);
            if (arrow) {
                arrows = arrows.filter(
                    (existing) =>
                        !(existing.from === arrow.from && existing.to === arrow.to),
                );
                arrows.push(arrow);
                changed = true;
            }
        }
        if (hint && awaitingUser && trainingPreferences.hintArrow) {
            arrows = arrows.filter(
                (arrow) => !(arrow.from === hint.from && arrow.to === hint.to),
            );
            arrows.push({ from: hint.from, to: hint.to, color: "B" });
            changed = true;
        }
        return changed ? { ...view.board, arrows } : view.board;
    }, [
        view.board,
        view.engine,
        hint,
        awaitingUser,
        trainingPreferences.hintArrow,
        enginePreferences.showBestMoveArrow,
    ]);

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

    const handleTranspositionsChange = (event) => {
        const enabled = event.target.checked;
        updateTrainingPreferences({ transpositions: enabled });
        dispatch(Commands.TRAIN_SET_TRANSPOSITIONS, { enabled });
    };

    const handleHintArrowChange = (event) => {
        updateTrainingPreferences({ hintArrow: event.target.checked });
    };

    const handleTypedMoveSubmit = (event) => {
        event.preventDefault();
        const move = typedMove.trim();
        if (!move || !awaitingUser) return;
        dispatch(Commands.TRAIN_TYPED_MOVE, { move });
        setTypedMove("");
    };

    if (view.training.mode === "blindfold-story") {
        return (
            <BlindfoldStoryPage
                view={view}
                dispatch={dispatch}
                boardActions={boardActions}
            />
        );
    }

    if (view.training.mode === "puzzle") {
        return (
            <PuzzlePage
                view={view}
                workbench={workbench}
                dispatch={dispatch}
                boardActions={boardActions}
            />
        );
    }

    if (view.training.mode === "square-drill") {
        return (
            <SquareDrillPage
                view={view}
                workbench={workbench}
                dispatch={dispatch}
                boardActions={boardActions}
            />
        );
    }

    if (view.training.mode === "engine-play") {
        return (
            <PlayVsEnginePage
                view={view}
                workbench={workbench}
                dispatch={dispatch}
                boardActions={boardActions}
            />
        );
    }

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
                        <MaterialDock material={view.board.material} />
                        <div className="training-board-row">
                            {enginePreferences.showEvalBar && (
                                <EvalBar
                                    engine={view.engine}
                                    flipped={view.board.flipped}
                                />
                            )}
                            <div className="training-board-stage">
                                <ChessBoardView
                                    board={displayBoard}
                                    blindfold={trainingPreferences.blindfold}
                                    {...boardActions}
                                />
                            </div>
                        </div>
                    </div>
                )}
                {trainingPreferences.typingMoves && !isComplete && (
                    <form
                        className="training-typed-move"
                        onSubmit={handleTypedMoveSubmit}
                    >
                        <input
                            type="text"
                            aria-label="Type a move"
                            value={typedMove}
                            onChange={(event) =>
                                setTypedMove(event.target.value)
                            }
                            placeholder={
                                awaitingUser
                                    ? "Type move (e.g. Nf3 or g1f3)"
                                    : "Wait for your turn"
                            }
                            disabled={!awaitingUser}
                            autoComplete="off"
                            spellCheck={false}
                        />
                        <button
                            type="submit"
                            disabled={!awaitingUser || !typedMove.trim()}
                        >
                            Play
                        </button>
                    </form>
                )}
                {typedMoveError && !isComplete && (
                    <div className="training-typed-error" role="alert">
                        {typedMoveError}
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
                    <h3>Stockfish</h3>
                    <EnginePanel
                        engine={view.engine}
                        onToggle={() => dispatch(Commands.ENGINE_TOGGLE)}
                        onRetry={() => dispatch(Commands.ENGINE_RESTART)}
                        onOpenSettings={() => workbench?.setSettingsOpen(true)}
                    />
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
                    <h3>Controls</h3>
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
                    <button
                        type="button"
                        className="training-open-settings"
                        onClick={() => workbench?.setSettingsOpen(true)}
                    >
                        Board appearance & size…
                    </button>
                </section>

                <CollapsibleSection
                    title="Training options"
                    className="training-panel-section"
                    defaultOpen={false}
                >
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
                        <label
                            className="training-toggle"
                            title="Follow every transposition branch and train shared positions once per move order"
                        >
                            <input
                                type="checkbox"
                                checked={transpositions}
                                onChange={handleTranspositionsChange}
                            />
                            <span>Transposition training</span>
                        </label>
                        <label className="training-toggle">
                            <input
                                type="checkbox"
                                checked={trainingPreferences.hintArrow}
                                onChange={handleHintArrowChange}
                            />
                            <span>Show hint arrow</span>
                        </label>
                        <label
                            className="training-toggle"
                            title="Hide all pieces from the board"
                        >
                            <input
                                type="checkbox"
                                checked={trainingPreferences.blindfold}
                                onChange={(event) =>
                                    updateTrainingPreferences({
                                        blindfold: event.target.checked,
                                    })
                                }
                            />
                            <span>Blindfold mode</span>
                        </label>
                        <label
                            className="training-toggle"
                            title="Speak each played move aloud using text-to-speech (works well with blindfold mode)"
                        >
                            <input
                                type="checkbox"
                                checked={trainingPreferences.ttsMoves}
                                onChange={(event) =>
                                    updateTrainingPreferences({
                                        ttsMoves: event.target.checked,
                                    })
                                }
                            />
                            <span>Read moves aloud (TTS)</span>
                        </label>
                        <label
                            className="training-toggle"
                            title="Enter moves by typing SAN or coordinates instead of moving pieces"
                        >
                            <input
                                type="checkbox"
                                checked={trainingPreferences.typingMoves}
                                onChange={(event) =>
                                    updateTrainingPreferences({
                                        typingMoves: event.target.checked,
                                    })
                                }
                            />
                            <span>Type moves</span>
                        </label>
                    </div>
                </CollapsibleSection>

                {hint && awaitingUser && (
                    <div className="training-hint">
                        {hint.auto ? "Line expects" : "Hint"}:{" "}
                        <strong>{hint.san}</strong> ({hint.from} →{" "}
                        {hint.to})
                    </div>
                )}
                <div className="training-help">
                    Play the moves from the loaded PGN or repertoire line on the
                    board, or enable Type moves to enter SAN/coordinates.
                    Opponent moves are played automatically unless training
                    both sides. Blindfold mode hides the pieces. Use Hint for the
                    next move and F to flip the board.
                </div>
            </aside>
        </div>
    );
}

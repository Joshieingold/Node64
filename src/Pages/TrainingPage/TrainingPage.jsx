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

export default function TrainingPage({ view, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const { status, stats, userColor, colorChoice } = view.training;

    if (status === "session-complete") {
        return (
            <div className="training-page">
                <div className="training-complete-screen">
                    <h2>Session Complete</h2>
                    <p>
                        {stats.linesCompleted} / {stats.totalLines} lines drilled
                    </p>
                    <p>
                        {stats.correct} correct moves, {stats.incorrect} mistakes
                    </p>
                    <button onClick={() => dispatch(Commands.TRAIN_RESTART)}>
                        Train Again
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="training-page">
            <div
                className={`training-banner ${status === "correct" || status === "line-complete" ? "correct" : ""} ${status === "wrong-move" ? "wrong" : ""}`}
            >
                {STATUS_LABELS[status] ?? ""}
                {status === "awaiting-user" ? ` (${userColor === "w" ? "White" : "Black"})` : ""}
            </div>
            <div className="training-color-picker">
                <label htmlFor="training-color">Train as</label>
                <select
                    id="training-color"
                    value={colorChoice}
                    onChange={(e) =>
                        dispatch(Commands.TRAIN_SET_COLOR, { color: e.target.value })
                    }
                >
                    <option value="w">White</option>
                    <option value="b">Black</option>
                </select>
            </div>
            <ChessBoardView board={view.board} {...boardActions} width={34} />
        </div>
    );
}

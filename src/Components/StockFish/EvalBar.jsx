import "./EvalBar.css";
import { formatScore, scoreToEvalBarPercent } from "../../Engine/analysis";

export default function EvalBar({ engine, flipped = false }) {
    const visible = !!engine?.enabled;
    const score = engine?.score ?? null;
    const whitePercent = scoreToEvalBarPercent(score);
    const label = score ? formatScore(score) : "…";
    const tone = !score
        ? "neutral"
        : score.type === "mate"
          ? score.value >= 0
              ? "white"
              : "black"
          : score.value > 40
            ? "white"
            : score.value < -40
              ? "black"
              : "neutral";

    return (
        <div
            className={`eval-bar ${visible ? "" : "hidden"} ${flipped ? "flipped" : ""} ${tone}`}
            title={`Stockfish evaluation (White's perspective): ${label}`}
            aria-label={`Evaluation ${label}`}
        >
            <div className="eval-bar-track">
                <div
                    className="eval-bar-white"
                    style={{ height: `${whitePercent}%` }}
                />
                <div className="eval-bar-black" />
            </div>
            <span className="eval-bar-label">{label}</span>
        </div>
    );
}

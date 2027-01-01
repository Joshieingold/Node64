import "./EvalBar.css";
import { formatScore, scoreToEvalBarPercent } from "../../Engine/analysis";

export default function EvalBar({
    engine,
    score: scoreProp,
    visible: visibleProp,
    flipped = false,
    source = "Stockfish",
}) {
    const score = scoreProp !== undefined ? scoreProp : engine?.score ?? null;
    const visible =
        visibleProp !== undefined ? visibleProp : !!engine?.enabled || !!score;
    const whitePercent = scoreToEvalBarPercent(score);
    const label = score ? formatScore(score) : "…";
    const equal =
        !!score &&
        (score.type === "cp" ? Math.abs(score.value) <= 20 : score.value === 0);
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
            className={`eval-bar ${visible ? "" : "hidden"} ${flipped ? "flipped" : ""} ${tone} ${equal ? "equal" : ""}`}
            title={`${source} evaluation (White's perspective): ${label}`}
            aria-label={`Evaluation ${label}`}
        >
            <div className="eval-bar-track">
                <div
                    className="eval-bar-white"
                    style={{ height: `${whitePercent}%` }}
                />
                <div className="eval-bar-black" />
                <div className="eval-bar-center" aria-hidden="true" />
                {equal && (
                    <div className="eval-bar-equal" aria-hidden="true">
                        =
                    </div>
                )}
            </div>
            <span className="eval-bar-label">{label}</span>
        </div>
    );
}

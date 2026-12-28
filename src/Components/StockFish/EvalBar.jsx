import "./EvalBar.css";

export default function EvalBar({ engine }) {
    function evalToPercent(evalScore) {
        return 100 / (1 + Math.exp(-evalScore));
    }
    const evaluation = Number(engine?.evaluation);
    const whitePercent = evalToPercent(Number.isNaN(evaluation) ? 0 : evaluation);
    const blackPercent = 100 - whitePercent;

    return (
        <div className={`eval-bar ${!engine?.enabled ? "hidden" : ""}`}>
            <div className="black-eval" style={{ height: `${blackPercent}%` }} />
            <div className="white-eval" style={{ height: `${whitePercent}%` }} />
        </div>
    );
}

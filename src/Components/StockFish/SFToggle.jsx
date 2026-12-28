import "./SFToggle.css";

export default function SFToggle({ engine, onToggle }) {
    const enabled = !!engine?.enabled;
    const evaluation = enabled ? engine.evaluation || "..." : "--";
    const bestMove = enabled ? engine.bestMove || "..." : "--";
    const depth = enabled ? `Depth: ${engine.depth || 1}` : "Depth: 0";

    return (
        <div className="sf-toggle">
            <div
                className={`toggler ${enabled ? "toggle-on" : "toggle-off"}`}
                onClick={onToggle}
                title={enabled ? "Disable Stockfish" : "Enable Stockfish"}
            >
                <div
                    className={`toggle-circle ${enabled ? "circle-on" : "circle-off"}`}
                />
            </div>
            <div className="evaluation">{evaluation}</div>
            <div className="best-move">{bestMove}</div>
            <div className="depth">{depth}</div>
        </div>
    );
}

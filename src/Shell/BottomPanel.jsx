import Icon from "./Icons";

const TABS = [
    { key: "problems", label: "PROBLEMS" },
    { key: "output", label: "OUTPUT" },
    { key: "engine", label: "ENGINE" },
];

export default function BottomPanel({ state, workbench }) {
    const { view, entries } = state.panel;
    return (
        <div className="bottom-panel">
            <div className="panel-header">
                <div className="panel-tabs">
                    {TABS.map((tab) => (
                        <div
                            key={tab.key}
                            className={`panel-tab ${view === tab.key ? "active" : ""}`}
                            onClick={() => workbench.setPanelView(tab.key)}
                        >
                            {tab.label}
                        </div>
                    ))}
                </div>
                <div
                    className="panel-close"
                    title="Close Panel"
                    onClick={() => workbench.togglePanel()}
                >
                    <Icon name="close" size={14} />
                </div>
            </div>
            <div className="panel-body">
                {view === "problems" && (
                    <div className="panel-placeholder">
                        No problems have been detected in the workspace.
                    </div>
                )}
                {view === "output" && (
                    <div className="panel-log">
                        {entries.length === 0 ? (
                            <div className="panel-placeholder">
                                No output yet.
                            </div>
                        ) : (
                            entries.map((line, i) => (
                                <div key={i} className="log-line">
                                    {line}
                                </div>
                            ))
                        )}
                    </div>
                )}
                {view === "engine" && (
                    <div className="panel-log">
                        {state.view?.engine ? (
                            <>
                                <div className="log-line">
                                    Engine: Stockfish ({state.view.engine.status})
                                </div>
                                <div className="log-line">
                                    Evaluation: {state.view.engine.evaluation} ·
                                    Depth: {state.view.engine.depth} · Best move:{" "}
                                    {state.view.engine.bestMove}
                                </div>
                                <div className="log-line">
                                    PV: {(state.view.engine.pv || []).join(" ") || "—"}
                                </div>
                            </>
                        ) : (
                            <div className="panel-placeholder">
                                Open an analysis tab to view engine output.
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

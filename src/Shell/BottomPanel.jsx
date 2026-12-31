import Icon from "./Icons";
import AnnotationPanel from "../Components/Notation/AnnotationPanel";

const TABS = [
    { key: "problems", label: "PROBLEMS" },
    { key: "output", label: "OUTPUT" },
    { key: "engine", label: "ENGINE" },
];

export default function BottomPanel({ state, workbench }) {
    const { view, entries } = state.panel;
    const tabs = state.annotationEditor
        ? [...TABS, { key: "annotation", label: "ANNOTATION" }]
        : TABS;
    return (
        <div
            className={`bottom-panel ${view === "annotation" ? "annotation-open" : ""}`}
        >
            <div className="panel-header">
                <div className="panel-tabs">
                    {tabs.map((tab) => (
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
                                    Stockfish:{" "}
                                    {state.view.engine.enabled
                                        ? state.view.engine.status
                                        : "Off"}
                                    {state.view.engine.error
                                        ? ` — ${state.view.engine.error}`
                                        : ""}
                                </div>
                                {state.view.engine.enabled && (
                                    <>
                                        <div className="log-line">
                                            Evaluation:{" "}
                                            {state.view.engine.evaluation} ·
                                            Depth: {state.view.engine.depth}
                                            {state.view.engine.seldepth >
                                            state.view.engine.depth
                                                ? `/${state.view.engine.seldepth}`
                                                : ""}{" "}
                                            · Best move:{" "}
                                            {state.view.engine.bestMove}
                                        </div>
                                        {(state.view.engine.nodes > 0 ||
                                            state.view.engine.nps > 0) && (
                                            <div className="log-line">
                                                Nodes:{" "}
                                                {state.view.engine.nodes} · NPS:{" "}
                                                {Math.round(
                                                    state.view.engine.nps || 0,
                                                )}
                                            </div>
                                        )}
                                        {(state.view.engine.lines || []).map(
                                            (line, index) => (
                                                <div
                                                    className="log-line"
                                                    key={
                                                        line.multipv ?? index
                                                    }
                                                >
                                                    {line.multipv ?? index + 1}.{" "}
                                                    {line.evaluation ??
                                                        "--"}{" "}
                                                    —{" "}
                                                    {(line.pv?.length
                                                        ? line.pv
                                                        : line.pvUci ?? []
                                                    ).join(" ") || "—"}
                                                </div>
                                            ),
                                        )}
                                        {(!state.view.engine.lines ||
                                            state.view.engine.lines.length ===
                                                0) && (
                                            <div className="log-line">
                                                PV:{" "}
                                                {(
                                                    state.view.engine.pv || []
                                                ).join(" ") || "—"}
                                            </div>
                                        )}
                                    </>
                                )}
                            </>
                        ) : (
                            <div className="panel-placeholder">
                                Open an analysis, repertoire, or training tab to
                                view engine output.
                            </div>
                        )}
                    </div>
                )}
                {view === "annotation" && state.annotationEditor && (
                    <AnnotationPanel
                        editor={state.annotationEditor}
                        onSave={(payload) =>
                            workbench.saveAnnotationEditor(payload)
                        }
                        onCancel={() => workbench.closeAnnotationEditor()}
                    />
                )}
            </div>
        </div>
    );
}

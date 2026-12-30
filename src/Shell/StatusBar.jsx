export default function StatusBar({ state, workbench }) {
    const check = state.status.isError ? "⚠" : "✓";
    const engine = state.view?.engine;
    const fileType = state.view?.file?.fileType;
    const turn = state.view?.board?.turn;

    return (
        <div className="status-bar">
            <div className="status-left">
                <div
                    className={`status-item status-message ${state.status.isError ? "error" : ""}`}
                    title={state.status.message}
                >
                    {check} {state.status.message}
                </div>
                {state.workspaceRoot && (
                    <div className="status-item" title={state.workspaceRoot}>
                        ♞ {state.workspaceRoot.split("/").pop()}
                    </div>
                )}
            </div>
            <div className="status-right">
                {turn && (
                    <div className="status-item" title="Side to move">
                        {turn === "w" ? "White to move" : "Black to move"}
                    </div>
                )}
                {engine && (
                    <div
                        className={`status-item clickable ${engine.statusKey === "error" ? "error" : ""}`}
                        title="Show engine output"
                        onClick={() => workbench.setPanelView("engine")}
                    >
                        Stockfish: {engine.enabled ? engine.status : "Off"}
                        {engine.enabled && engine.evaluation !== "--"
                            ? ` (${engine.evaluation})`
                            : ""}
                        {engine.enabled && engine.depth > 0
                            ? ` d${engine.depth}`
                            : ""}
                    </div>
                )}
                {fileType && <div className="status-item">{fileType}</div>}
                <div
                    className="status-item clickable"
                    title="Toggle Output Panel (Ctrl+J)"
                    onClick={() => workbench.togglePanel()}
                >
                    ☰ Output
                </div>
            </div>
        </div>
    );
}

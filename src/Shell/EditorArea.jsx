import AnalysisPage from "../Pages/AnalysisPage/AnalysisPage";
import RepertoirePage from "../Pages/RepertoirePage/RepertoirePage";
import TrainingPage from "../Pages/TrainingPage/TrainingPage";
import ReviewPage from "../Pages/ReviewPage/ReviewPage";
import { Commands } from "../Workbench/Commands";
import Icon from "./Icons";

function tabIcon(type) {
    if (type === "training") return "terminal";
    if (type === "review") return "search";
    return "files";
}

export default function EditorArea({ state, workbench, dispatch }) {
    const active = state.view;

    const renderPage = () => {
        if (!active) return <EmptyEditor workbench={workbench} />;
        switch (active.type) {
            case "analysis":
                return (
                    <AnalysisPage
                        view={active}
                        workbench={workbench}
                        dispatch={dispatch}
                    />
                );
            case "repertoire":
                return (
                    <RepertoirePage
                        view={active}
                        workbench={workbench}
                        dispatch={dispatch}
                    />
                );
            case "training":
                return (
                    <TrainingPage
                        view={active}
                        workbench={workbench}
                        dispatch={dispatch}
                    />
                );
            case "review":
                return (
                    <ReviewPage
                        view={active}
                        workbench={workbench}
                        dispatch={dispatch}
                    />
                );
            default:
                return null;
        }
    };

    const crumbs = active?.path
        ? active.path.split("/").filter(Boolean).slice(-4)
        : [];

    return (
        <div className="editor-area">
            <div className="editor-tabs">
                <div className="editor-tabs-list">
                    {state.tabs.map((tab) => (
                        <div
                            key={tab.id}
                            className={`editor-tab ${state.activeTabId === tab.id ? "active" : ""}`}
                            onClick={() => workbench.activateTab(tab.id)}
                            title={tab.path || tab.title}
                        >
                            <Icon name={tabIcon(tab.type)} size={14} />
                            <span className="editor-tab-title">{tab.title}</span>
                            {tab.dirty && <span className="dirty-dot" />}
                            <span
                                className="editor-tab-close"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    workbench.closeTab(tab.id);
                                }}
                            >
                                <Icon name="close" size={12} />
                            </span>
                        </div>
                    ))}
                </div>
                <div className="editor-tabs-actions">
                    {active?.board && active.type !== "training" && (
                        <div
                            className="editor-action"
                            title="Train this document"
                            onClick={() =>
                                dispatch(Commands.REQUEST_TRAINING, {
                                    userColor:
                                        active.type === "repertoire"
                                            ? active.colorChoice ?? "w"
                                            : active.board?.orientation === "b"
                                              ? "b"
                                              : "w",
                                })
                            }
                        >
                            <Icon name="terminal" size={15} />
                        </div>
                    )}
                    {active?.board && active.type !== "training" && (
                        <div
                            className="editor-action"
                            title="Play from current position vs Stockfish"
                            onClick={() => workbench.startPlayVsEngine()}
                        >
                            <Icon name="play" size={15} />
                        </div>
                    )}
                    {active?.board && active.type !== "training" && (
                        <div
                            className="editor-action"
                            title="Save (Ctrl+S)"
                            onClick={() => workbench.saveActive()}
                        >
                            <Icon name="files" size={15} />
                        </div>
                    )}
                    {active?.board && active.type !== "training" && (
                        <div
                            className="editor-action"
                            title="Copy PGN"
                            onClick={() => workbench.copyActivePgn()}
                        >
                            <Icon name="copy" size={15} />
                        </div>
                    )}
                    {active?.board && active.type !== "training" && (
                        <div
                            className="editor-action"
                            title="Copy current FEN"
                            onClick={() => workbench.copyActiveFen()}
                        >
                            <Icon name="fen" size={15} />
                        </div>
                    )}
                    {(active?.type === "analysis" ||
                        active?.type === "review") && (
                        <div
                            className="editor-action"
                            title="Paste PGN from clipboard"
                            onClick={() => workbench.pastePgnToActive()}
                        >
                            <Icon name="paste" size={15} />
                        </div>
                    )}
                    <div
                        className="editor-action"
                        title="Command Palette / Quick Open (Ctrl+P)"
                        onClick={() => workbench.setQuickOpen(true)}
                    >
                        <Icon name="search" size={15} />
                    </div>
                </div>
            </div>
            {active && (
                <div className="breadcrumbs">
                    {crumbs.map((crumb, i) => (
                        <span key={i} className="crumb">
                            {i > 0 && <span className="crumb-sep">›</span>}
                            {crumb}
                        </span>
                    ))}
                    {!active.path && <span className="crumb">{active.title}</span>}
                </div>
            )}
            <div className="editor-content">{renderPage()}</div>
        </div>
    );
}

function EmptyEditor({ workbench }) {
    return (
        <div className="empty-editor">
            <div className="empty-watermark">♞</div>
            <h1>Node64</h1>
            <div className="empty-actions">
                <button onClick={() => workbench.newAnalysisTab()}>
                    New Analysis
                </button>
                <button onClick={() => workbench.newRepertoireTab()}>
                    New Repertoire
                </button>
                <button onClick={() => workbench.openWithDialog()}>
                    Open File...
                </button>
                <button onClick={() => workbench.startTrainingFromDialog()}>
                    Train from File...
                </button>
                <button onClick={() => workbench.startPuzzle()}>
                    Puzzle Trainer
                </button>
                <button onClick={() => workbench.startSquareDrill()}>
                    Square Click Drill
                </button>
                <button onClick={() => workbench.startBlindfoldStory({ random: true })}>
                    Blindfold Story
                </button>
                <button onClick={() => workbench.setQuickOpen(true)}>
                    Command Palette (Ctrl+P)
                </button>
            </div>
            <div className="empty-hints">
                <span>Ctrl+P Quick Open</span>
                <span>Ctrl+B Toggle Sidebar</span>
                <span>Ctrl+J Toggle Panel</span>
                <span>←/→ Navigate Moves</span>
                <span>F Flip Board</span>
            </div>
        </div>
    );
}

import "./RepertoirePage.css";
import { useMemo } from "react";
import RepertoireGraph from "../../Components/RepertoireGraph/RepertoireGraph";
import TranspositionsPanel from "../../Components/RepertoireGraph/TranspositionsPanel";
import Notation from "../../Components/Notation/Notation";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import TabPanel from "../../ReusableComponents/TabPanel/TabPanel";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import EvalBar from "../../Components/StockFish/EvalBar";
import EnginePanel from "../../Components/StockFish/EnginePanel";
import MaterialDock from "../../Components/MaterialDock/MaterialDock";
import OpeningExplorer from "../../Components/OpeningExplorer/OpeningExplorer";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";
import { useEnginePreferences } from "../../Workbench/enginePreferences";
import { bestMoveArrow } from "../../Engine/analysis";

export default function RepertoirePage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const { preferences: enginePreferences } = useEnginePreferences();

    const displayBoard = useMemo(() => {
        if (!enginePreferences.showBestMoveArrow) return view.board;
        const arrow = bestMoveArrow(view.engine);
        if (!arrow) return view.board;
        const arrows = (view.board.arrows ?? []).filter(
            (existing) =>
                !(existing.from === arrow.from && existing.to === arrow.to),
        );
        return { ...view.board, arrows: [...arrows, arrow] };
    }, [view.board, view.engine, enginePreferences.showBestMoveArrow]);

    const tabs = [
        {
            key: "NodeView",
            label: "Tree",
            content: (
                <RepertoireGraph
                    repertoire={view.repertoire}
                    onSelectNode={(nodeId) =>
                        dispatch(Commands.GRAPH_SELECT_NODE, { nodeId })
                    }
                    onDeleteVariation={(nodeId) =>
                        dispatch(Commands.NOTATION_DELETE_VARIATION, { nodeId })
                    }
                    onPromoteVariation={(nodeId) =>
                        dispatch(Commands.NOTATION_PROMOTE_VARIATION, { nodeId })
                    }
                    onTrainFromNode={(nodeId) =>
                        dispatch(Commands.REQUEST_TRAINING, {
                            startNodeId: nodeId,
                            userColor: view.colorChoice ?? "w",
                        })
                    }
                    onPlayLine={(nodeId) =>
                        dispatch(Commands.REQUEST_PLAY_LINE, {
                            nodeId,
                            userColor: view.colorChoice ?? "w",
                        })
                    }
                />
            ),
        },
        {
            key: "OpeningExplorer",
            label: "Explorer",
            content: (
                <OpeningExplorer
                    fen={view.fen}
                    workbench={workbench}
                    dispatch={dispatch}
                />
            ),
        },
        {
            key: "Transpositions",
            label: "Transpositions",
            content: (
                <TranspositionsPanel
                    repertoire={view.repertoire}
                    onSelectNode={(nodeId) =>
                        dispatch(Commands.GRAPH_SELECT_NODE, { nodeId })
                    }
                />
            ),
        },
        {
            key: "ScoreSheet",
            label: "Score Sheet",
            content: (
                <Notation
                    notation={view.notation}
                    onSelectNode={(nodeId) =>
                        dispatch(Commands.NOTATION_SELECT, { nodeId })
                    }
                    onDeleteVariation={(nodeId) =>
                        dispatch(Commands.NOTATION_DELETE_VARIATION, { nodeId })
                    }
                    onPromoteVariation={(nodeId) =>
                        dispatch(Commands.NOTATION_PROMOTE_VARIATION, { nodeId })
                    }
                    onSetAnnotation={(nodeId, annotation, classification) =>
                        dispatch(Commands.NOTATION_SET_ANNOTATION, {
                            nodeId,
                            annotation,
                            classification,
                        })
                    }
                    onRequestAnnotation={(payload) =>
                        workbench.openAnnotationEditor(payload)
                    }
                    onTrainFromNode={(nodeId) =>
                        dispatch(Commands.REQUEST_TRAINING, {
                            startNodeId: nodeId,
                            userColor: view.colorChoice ?? "w",
                        })
                    }
                    onPlayLine={(nodeId) =>
                        dispatch(Commands.REQUEST_PLAY_LINE, {
                            nodeId,
                            userColor: view.colorChoice ?? "w",
                        })
                    }
                />
            ),
        },
    ];

    return (
        <div className="repertoire-page">
            <div className="repertoire-board-container">
                <MaterialDock material={view.board.material} />
                <div className="repertoire-board-row">
                    {enginePreferences.showEvalBar && (
                        <EvalBar
                            engine={view.engine}
                            flipped={view.board.flipped}
                        />
                    )}
                    <div className="repertoire-board-stage">
                        <ChessBoardView
                            board={displayBoard}
                            {...boardActions}
                        />
                    </div>
                </div>
            </div>
            <div className="tab-panel-container">
                <EnginePanel
                    engine={view.engine}
                    onToggle={() => dispatch(Commands.ENGINE_TOGGLE)}
                    onRetry={() => dispatch(Commands.ENGINE_RESTART)}
                    onOpenSettings={() => workbench?.setSettingsOpen(true)}
                />
                <TabPanel
                    tabs={tabs}
                    extraControls={
                        <>
                            <div
                                className="option"
                                onClick={() =>
                                    dispatch(Commands.REQUEST_TRAINING, {
                                        userColor: view.colorChoice ?? "w",
                                    })
                                }
                            >
                                Train
                            </div>
                            <SaveButton
                                view={view}
                                workbench={workbench}
                                mode="saveAs"
                            />
                            <SaveButton view={view} workbench={workbench} />
                        </>
                    }
                />
            </div>
        </div>
    );
}

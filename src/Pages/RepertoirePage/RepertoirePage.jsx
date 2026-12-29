import "./RepertoirePage.css";
import RepertoireGraph from "../../Components/RepertoireGraph/RepertoireGraph";
import TranspositionsPanel from "../../Components/RepertoireGraph/TranspositionsPanel";
import Notation from "../../Components/Notation/Notation";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import TabPanel from "../../ReusableComponents/TabPanel/TabPanel";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import MaterialDock from "../../Components/MaterialDock/MaterialDock";
import OpeningExplorer from "../../Components/OpeningExplorer/OpeningExplorer";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";

export default function RepertoirePage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);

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
                    onTrainFromNode={(nodeId) =>
                        dispatch(Commands.REQUEST_TRAINING, {
                            startNodeId: nodeId,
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
                <div className="repertoire-board-stage">
                    <ChessBoardView board={view.board} {...boardActions} />
                </div>
                <MaterialDock material={view.board.material} />
            </div>
            <div className="tab-panel-container">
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

import "./RepertoirePage.css";
import RepertoireGraph from "../../Components/RepertoireGraph/RepertoireGraph";
import Notation from "../../Components/Notation/Notation";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import TabPanel from "../../ReusableComponents/TabPanel/TabPanel";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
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
                />
            ),
        },
    ];

    return (
        <div className="repertoire-page">
            <div className="repertoire-board-container">
                <ChessBoardView board={view.board} {...boardActions} width={32} />
            </div>
            <div className="tab-panel-container">
                <TabPanel
                    tabs={tabs}
                    extraControls={
                        <>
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

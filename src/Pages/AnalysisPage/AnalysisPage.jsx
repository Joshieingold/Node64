import "./AnalysisPage.css";
import Notation from "../../Components/Notation/Notation";
import EvalBar from "../../Components/StockFish/EvalBar";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import TabPanel from "../../ReusableComponents/TabPanel/TabPanel";
import SFToggle from "../../Components/StockFish/SFToggle.jsx";
import PlayerShowcase from "../../Components/PlayerShowcase/PlayerShowcase.jsx";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";

export default function AnalysisPage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const flipped = view.board.flipped;

    const tabs = [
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
                            userColor:
                                view.board?.orientation === "b" ? "b" : "w",
                        })
                    }
                />
            ),
        },
    ];

    return (
        <div className="analysis-page">
            <div className="content-container">
                <div className="main-content">
                    <div className={`player-info ${flipped ? "reverse" : ""}`}>
                        <PlayerShowcase
                            name={view.players.black.name}
                            elo={view.players.black.elo}
                            color="black"
                        />
                        <div className="board-wrapper">
                            <ChessBoardView board={view.board} {...boardActions} />
                        </div>
                        <PlayerShowcase
                            name={view.players.white.name}
                            elo={view.players.white.elo}
                            color="white"
                        />
                    </div>
                    <EvalBar engine={view.engine} />
                </div>
                <div className="right-content-container">
                    <SFToggle
                        engine={view.engine}
                        onToggle={() => dispatch(Commands.ENGINE_TOGGLE)}
                    />
                    <div className="analysis-tab-panel-container">
                        <TabPanel
                            tabs={tabs}
                            extraControls={
                                <>
                                    <div
                                        className="option"
                                        onClick={() =>
                                            dispatch(Commands.REQUEST_TRAINING, {
                                                userColor:
                                                    view.board?.orientation ===
                                                    "b"
                                                        ? "b"
                                                        : "w",
                                            })
                                        }
                                    >
                                        Train
                                    </div>
                                    <SaveButton
                                        view={view}
                                        workbench={workbench}
                                    />
                                </>
                            }
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}

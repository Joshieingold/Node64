import "./RepertoirePage.css";
import { useCallback, useMemo } from "react";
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
import TypedMoveInput from "../../Components/TypedMoveInput/TypedMoveInput";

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

    const colorChoice = view.colorChoice ?? "w";

    const selectGraphNode = useCallback(
        (nodeId) => dispatch(Commands.GRAPH_SELECT_NODE, { nodeId }),
        [dispatch],
    );
    const selectNotationNode = useCallback(
        (nodeId) => dispatch(Commands.NOTATION_SELECT, { nodeId }),
        [dispatch],
    );
    const deleteVariation = useCallback(
        (nodeId) => dispatch(Commands.NOTATION_DELETE_VARIATION, { nodeId }),
        [dispatch],
    );
    const promoteVariation = useCallback(
        (nodeId) => dispatch(Commands.NOTATION_PROMOTE_VARIATION, { nodeId }),
        [dispatch],
    );
    const setAnnotation = useCallback(
        (nodeId, annotation, classification) =>
            dispatch(Commands.NOTATION_SET_ANNOTATION, {
                nodeId,
                annotation,
                classification,
            }),
        [dispatch],
    );
    const requestAnnotation = useCallback(
        (payload) => workbench.openAnnotationEditor(payload),
        [workbench],
    );
    const trainFromNode = useCallback(
        (nodeId) =>
            dispatch(Commands.REQUEST_TRAINING, {
                startNodeId: nodeId,
                userColor: colorChoice,
            }),
        [dispatch, colorChoice],
    );
    const playLine = useCallback(
        (nodeId) =>
            dispatch(Commands.REQUEST_PLAY_LINE, {
                nodeId,
                userColor: colorChoice,
            }),
        [dispatch, colorChoice],
    );

    const tabs = [
        {
            key: "NodeView",
            label: "Tree",
            content: (
                <RepertoireGraph
                    repertoire={view.repertoire}
                    onSelectNode={selectGraphNode}
                    onDeleteVariation={deleteVariation}
                    onPromoteVariation={promoteVariation}
                    onTrainFromNode={trainFromNode}
                    onPlayLine={playLine}
                    onSetAnnotation={setAnnotation}
                    onRequestAnnotation={requestAnnotation}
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
                    onSelectNode={selectGraphNode}
                />
            ),
        },
        {
            key: "ScoreSheet",
            label: "Score Sheet",
            content: (
                <Notation
                    notation={view.notation}
                    onSelectNode={selectNotationNode}
                    onDeleteVariation={deleteVariation}
                    onPromoteVariation={promoteVariation}
                    onSetAnnotation={setAnnotation}
                    onRequestAnnotation={requestAnnotation}
                    onTrainFromNode={trainFromNode}
                    onPlayLine={playLine}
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
                <div className="repertoire-typed-move-slot">
                    <TypedMoveInput
                        onSubmit={(move) =>
                            dispatch(Commands.TYPED_MOVE, { move })
                        }
                        error={view.typedMoveError ?? ""}
                    />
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

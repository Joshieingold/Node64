import "./ReviewPage.css";
import { useMemo } from "react";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import EvalBar from "../../Components/StockFish/EvalBar";
import EnginePanel from "../../Components/StockFish/EnginePanel";
import MaterialDock from "../../Components/MaterialDock/MaterialDock";
import GameReviewPanel from "../../Components/GameReview/GameReviewPanel";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import TypedMoveInput from "../../Components/TypedMoveInput/TypedMoveInput";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";
import { useEnginePreferences } from "../../Workbench/enginePreferences";
import {
    CLASSIFICATION_META,
    bestMoveArrow,
    uciToMoveObject,
} from "../../Engine/analysis";

export default function ReviewPage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const { preferences: enginePreferences } = useEnginePreferences();

    const reviewMoves = view.review?.moves ?? [];
    const activeReviewMove = useMemo(
        () =>
            reviewMoves.find((move) => move.nodeId === view.currentNodeId) ??
            null,
        [reviewMoves, view.currentNodeId],
    );

    const displayBoard = useMemo(() => {
        let arrows = [...(view.board.arrows ?? [])];
        let moveAnnotation = view.board.moveAnnotation ?? null;
        let changed = false;

        if (enginePreferences.showBestMoveArrow) {
            const arrow = bestMoveArrow(view.engine);
            if (arrow) {
                arrows = arrows.filter(
                    (existing) =>
                        !(existing.from === arrow.from && existing.to === arrow.to),
                );
                arrows.push(arrow);
                changed = true;
            }
        }

        if (activeReviewMove?.uci) {
            const move = uciToMoveObject(activeReviewMove.uci);
            if (move) {
                moveAnnotation = {
                    from: move.from,
                    to: move.to,
                    classification: activeReviewMove.classification,
                };
                changed = true;
            }
        }

        if (!changed) return view.board;
        return { ...view.board, arrows, moveAnnotation };
    }, [
        view.board,
        view.engine,
        activeReviewMove,
        enginePreferences.showBestMoveArrow,
    ]);

    const activeMeta = activeReviewMove
        ? (CLASSIFICATION_META[activeReviewMove.classification] ?? {
              label: activeReviewMove.classification,
              tone: activeReviewMove.classification,
          })
        : null;
    const liveEngine = !!view.engine?.enabled;
    const reviewScore = activeReviewMove?.evalWhite ?? null;

    return (
        <div className="review-page">
            <div className="review-board-area">
                <MaterialDock material={view.board.material} />
                <div className="review-board-row">
                    {enginePreferences.showEvalBar && (
                        <EvalBar
                            engine={liveEngine ? view.engine : undefined}
                            score={liveEngine ? undefined : reviewScore}
                            visible={liveEngine || !!reviewScore}
                            source={liveEngine ? "Stockfish" : "Game review"}
                            flipped={view.board.flipped}
                        />
                    )}
                    <div className="review-board-stage">
                        <ChessBoardView
                            board={displayBoard}
                            {...boardActions}
                        />
                    </div>
                </div>
                <div className="review-board-footer">
                    <TypedMoveInput
                        onSubmit={(move) =>
                            dispatch(Commands.TYPED_MOVE, { move })
                        }
                        error={view.typedMoveError ?? ""}
                    />
                    <div className="review-active-move-slot">
                        {activeReviewMove && activeMeta && (
                            <div
                                className={`review-active-move ${activeMeta.tone}`}
                            >
                                <span
                                    className={`classification-badge ${activeMeta.tone}`}
                                >
                                    {activeMeta.label}
                                </span>
                                <span className="review-active-move-san">
                                    {activeReviewMove.san}
                                </span>
                                <span className="review-active-move-eval">
                                    {activeReviewMove.evalWhiteText ?? "--"}
                                </span>
                                {!activeReviewMove.isBest &&
                                    activeReviewMove.bestMoveSan && (
                                        <span className="review-active-move-best">
                                            Best: {activeReviewMove.bestMoveSan}
                                        </span>
                                    )}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="review-side-column">
                <div className="review-panel-host">
                    <GameReviewPanel
                        review={view.review}
                        players={view.players}
                        currentNodeId={view.currentNodeId}
                        onStart={() => dispatch(Commands.ENGINE_REVIEW_START)}
                        onStop={() => dispatch(Commands.ENGINE_REVIEW_STOP)}
                        onClear={() => dispatch(Commands.ENGINE_REVIEW_CLEAR)}
                        onSelectMove={(nodeId) =>
                            dispatch(Commands.NOTATION_SELECT, { nodeId })
                        }
                        onOpenSettings={() =>
                            workbench?.setSettingsOpen(true)
                        }
                        extraActions={
                            <div className="review-save-actions">
                                {view.databaseGame && (
                                    <div
                                        className="option"
                                        title="Save this review back to the database game (only deeper analysis overwrites)"
                                        onClick={() =>
                                            workbench.saveAnalysisToDatabase()
                                        }
                                    >
                                        Save to DB
                                    </div>
                                )}
                                <SaveButton view={view} workbench={workbench} />
                                <SaveButton
                                    view={view}
                                    workbench={workbench}
                                    mode="saveAs"
                                />
                            </div>
                        }
                    />
                </div>

                <details className="review-live-engine">
                    <summary>Live engine analysis</summary>
                    <EnginePanel
                        engine={view.engine}
                        onToggle={() => dispatch(Commands.ENGINE_TOGGLE)}
                        onRetry={() => dispatch(Commands.ENGINE_RESTART)}
                        onOpenSettings={() =>
                            workbench?.setSettingsOpen(true)
                        }
                    />
                </details>
            </div>
        </div>
    );
}

import "./AnalysisPage.css";
import { useCallback, useMemo } from "react";
import Notation from "../../Components/Notation/Notation";
import EvalBar from "../../Components/StockFish/EvalBar";
import EnginePanel from "../../Components/StockFish/EnginePanel";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import TabPanel from "../../ReusableComponents/TabPanel/TabPanel";
import PlayerShowcase from "../../Components/PlayerShowcase/PlayerShowcase.jsx";
import MaterialDock from "../../Components/MaterialDock/MaterialDock.jsx";
import PlayerStats from "../../Components/PlayerStats/PlayerStats.jsx";
import OpeningExplorer from "../../Components/OpeningExplorer/OpeningExplorer.jsx";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";
import { useEnginePreferences } from "../../Workbench/enginePreferences";
import { bestMoveArrow } from "../../Engine/analysis";

function gameLabel(game) {
    const result =
        game.result && game.result !== "*" ? ` (${game.result})` : "";
    const event = game.event ? ` · ${game.event}` : "";
    const white = game.white && game.white !== "?" ? game.white : "";
    const black = game.black && game.black !== "?" ? game.black : "";
    if (!white && !black) {
        return `Chapter ${game.index + 1}${event}`;
    }
    return `${game.index + 1}. ${white || "?"} vs ${black || "?"}${result}${event}`;
}

export default function AnalysisPage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const { preferences: enginePreferences } = useEnginePreferences();
    const flipped = view.board.flipped;
    const games = view.games;

    const displayBoard = useMemo(() => {
        if (!enginePreferences.showBestMoveArrow) return view.board;
        const arrow = bestMoveArrow(view.engine);
        if (!arrow) return view.board;
        const arrows = (view.board.arrows ?? []).filter(
            (existing) =>
                !(existing.from === arrow.from && existing.to === arrow.to),
        );
        return { ...view.board, arrows: [...arrows, arrow] };
    }, [
        view.board,
        view.engine,
        enginePreferences.showBestMoveArrow,
    ]);

    const userColor = view.board?.orientation === "b" ? "b" : "w";
    const selectNode = useCallback(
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
                userColor,
            }),
        [dispatch, userColor],
    );
    const playLine = useCallback(
        (nodeId) =>
            dispatch(Commands.REQUEST_PLAY_LINE, {
                nodeId,
                userColor,
            }),
        [dispatch, userColor],
    );

    const tabs = [
        {
            key: "ScoreSheet",
            label: "Score Sheet",
            content: (
                <Notation
                    notation={view.notation}
                    onSelectNode={selectNode}
                    onDeleteVariation={deleteVariation}
                    onPromoteVariation={promoteVariation}
                    onSetAnnotation={setAnnotation}
                    onRequestAnnotation={requestAnnotation}
                    onTrainFromNode={trainFromNode}
                    onPlayLine={playLine}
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
            key: "PlayerStats",
            label: "Player Stats",
            content: (
                <PlayerStats
                    stats={view.stats}
                    dispatch={dispatch}
                    workbench={workbench}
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
                        <div className="board-stack">
                            <MaterialDock material={view.board.material} />
                            <div className="board-wrapper">
                                <ChessBoardView
                                    board={displayBoard}
                                    {...boardActions}
                                />
                            </div>
                        </div>
                        <PlayerShowcase
                            name={view.players.white.name}
                            elo={view.players.white.elo}
                            color="white"
                        />
                    </div>
                    {enginePreferences.showEvalBar && (
                        <EvalBar engine={view.engine} flipped={flipped} />
                    )}
                </div>
                <div className="right-content-container">
                    {(games?.total > 1 || view.type === "analysis") && (
                        <div className="game-nav">
                            {games?.total > 1 && (
                                <>
                                    <button
                                        type="button"
                                        className="game-nav-button"
                                        title="Previous game"
                                        disabled={games.index <= 0}
                                        onClick={() =>
                                            dispatch(Commands.GAME_PREVIOUS)
                                        }
                                    >
                                        ‹
                                    </button>
                                    <select
                                        className="game-nav-select"
                                        aria-label="Select game"
                                        value={games.index}
                                        onChange={(e) =>
                                            dispatch(Commands.GAME_SELECT, {
                                                index: Number(e.target.value),
                                            })
                                        }
                                    >
                                        {games.items.map((game) => (
                                            <option
                                                key={game.index}
                                                value={game.index}
                                            >
                                                {gameLabel(game)}
                                            </option>
                                        ))}
                                    </select>
                                    <span className="game-nav-count">
                                        {games.index + 1}/{games.total}
                                    </span>
                                    <button
                                        type="button"
                                        className="game-nav-button"
                                        title="Next game"
                                        disabled={
                                            games.index >= games.total - 1
                                        }
                                        onClick={() =>
                                            dispatch(Commands.GAME_NEXT)
                                        }
                                    >
                                        ›
                                    </button>
                                </>
                            )}
                            {view.type === "analysis" && (
                                <button
                                    type="button"
                                    className="game-nav-button game-nav-add"
                                    title="Add a new chapter to this PGN"
                                    onClick={() =>
                                        dispatch(Commands.GAME_ADD_CHAPTER)
                                    }
                                >
                                    + Chapter
                                </button>
                            )}
                            {view.type === "analysis" && (
                                <button
                                    type="button"
                                    className="game-nav-button game-nav-delete"
                                    title={
                                        games?.total > 1
                                            ? "Delete the current chapter"
                                            : "A PGN must keep at least one chapter"
                                    }
                                    disabled={!games || games.total <= 1}
                                    onClick={() =>
                                        dispatch(
                                            Commands.GAME_DELETE_CHAPTER,
                                            { index: games.index },
                                        )
                                    }
                                >
                                    Delete Chapter
                                </button>
                            )}
                        </div>
                    )}
                    <EnginePanel
                        engine={view.engine}
                        onToggle={() => dispatch(Commands.ENGINE_TOGGLE)}
                        onRetry={() => dispatch(Commands.ENGINE_RESTART)}
                        onOpenSettings={() => workbench?.setSettingsOpen(true)}
                        onReview={() => workbench?.openReview()}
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

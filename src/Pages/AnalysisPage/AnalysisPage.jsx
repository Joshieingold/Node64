import "./AnalysisPage.css";
import { useCallback, useMemo, useState } from "react";
import Notation from "../../Components/Notation/Notation";
import EvalBar from "../../Components/StockFish/EvalBar";
import EnginePanel from "../../Components/StockFish/EnginePanel";
import { SaveButton } from "../../ReusableComponents/SaveButton";
import GameInfoModal from "../../ReusableComponents/GameInfoModal";
import ChessBoardView from "../../Components/ChessBoard/ChessBoard";
import TabPanel from "../../ReusableComponents/TabPanel/TabPanel";
import PlayerShowcase from "../../Components/PlayerShowcase/PlayerShowcase.jsx";
import PlayerStats from "../../Components/PlayerStats/PlayerStats.jsx";
import OpeningExplorer from "../../Components/OpeningExplorer/OpeningExplorer.jsx";
import { Commands } from "../../Workbench/Commands";
import { useBoardActions } from "../../Workbench/useBoardActions";
import { useEnginePreferences } from "../../Workbench/enginePreferences";
import { bestMoveArrow } from "../../Engine/analysis";
import TypedMoveInput from "../../Components/TypedMoveInput/TypedMoveInput";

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


function cleanHeader(value) {
    const text = String(value ?? "").trim();
    if (
        !text ||
        text === "?" ||
        text === "??" ||
        /^\?+(\.\?+)*$/.test(text)
    ) {
        return "";
    }
    return text;
}

function resultTone(result) {
    if (result === "1-0") return "white";
    if (result === "0-1") return "black";
    if (result === "½-½" || result === "1/2-1/2") return "draw";
    return "unknown";
}

function AnalysisGameHeader({ headers = {}, onEdit }) {
    const event = cleanHeader(headers.event) || "Untitled event";
    const date = cleanHeader(headers.date);
    const site = cleanHeader(headers.site);
    const round = cleanHeader(headers.round);
    const timeControl = cleanHeader(headers.timeControl);
    const opening = cleanHeader(headers.opening);
    const eco = cleanHeader(headers.eco);
    const openingLabel = [eco, opening].filter(Boolean).join(" · ");
    const details = [
        date,
        site,
        round ? `Round ${round}` : "",
        timeControl,
    ].filter(Boolean);
    const rawResult = cleanHeader(headers.result) || "*";
    const result = rawResult === "1/2-1/2" ? "½-½" : rawResult;
    const tone = resultTone(result);

    return (
        <div className="analysis-game-header">
            <div className="analysis-game-heading">
                <div className="analysis-game-event-row">
                    <span className="analysis-game-event" title={event}>
                        {event}
                    </span>
                    {openingLabel && (
                        <span
                            className="analysis-game-opening"
                            title={openingLabel}
                        >
                            {openingLabel}
                        </span>
                    )}
                </div>
                <div className="analysis-game-details">
                    {details.length > 0 ? (
                        details.map((detail, index) => (
                            <span key={`${detail}-${index}`}>{detail}</span>
                        ))
                    ) : (
                        <span className="analysis-game-details-empty">
                            No event details yet
                        </span>
                    )}
                </div>
            </div>
            <div className="analysis-game-actions">
                <span
                    className={`analysis-game-result ${tone}`}
                    title="Game result"
                >
                    {result}
                </span>
                {onEdit && (
                    <button
                        type="button"
                        className="analysis-game-edit-button"
                        onClick={onEdit}
                        title="Edit event, players, and game information"
                    >
                        Edit Info
                    </button>
                )}
            </div>
        </div>
    );
}

export default function AnalysisPage({ view, workbench, dispatch }) {
    const boardActions = useBoardActions(dispatch);
    const [infoOpen, setInfoOpen] = useState(false);
    const { preferences: enginePreferences } = useEnginePreferences();
    const flipped = view.board.flipped;
    const games = view.games;
    const material = view.board.material ?? {
        white: [],
        black: [],
        score: 0,
    };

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
                    <div className="analysis-board-column">
                        <div
                            className={`player-info ${flipped ? "reverse" : ""}`}
                        >
                            <PlayerShowcase
                                name={view.players.black.name}
                                elo={view.players.black.elo}
                                title={view.players.black.title}
                                color="black"
                                active={view.board.turn === "b"}
                                onEdit={() => setInfoOpen(true)}
                                materialPieces={material.black}
                                materialScore={
                                    material.score < 0 ? -material.score : 0
                                }
                            />
                            <div className="board-stack">
                                <div className="analysis-board-row">
                                    {enginePreferences.showEvalBar && (
                                        <EvalBar
                                            engine={view.engine}
                                            flipped={flipped}
                                        />
                                    )}
                                    <div className="board-wrapper">
                                        <ChessBoardView
                                            board={displayBoard}
                                            {...boardActions}
                                        />
                                    </div>
                                </div>
                                <div className="analysis-typed-move-slot">
                                    <TypedMoveInput
                                        onSubmit={(move) =>
                                            dispatch(Commands.TYPED_MOVE, {
                                                move,
                                            })
                                        }
                                        error={view.typedMoveError ?? ""}
                                    />
                                </div>
                            </div>
                            <PlayerShowcase
                                name={view.players.white.name}
                                elo={view.players.white.elo}
                                title={view.players.white.title}
                                color="white"
                                active={view.board.turn === "w"}
                                onEdit={() => setInfoOpen(true)}
                                materialPieces={material.white}
                                materialScore={
                                    material.score > 0 ? material.score : 0
                                }
                            />
                        </div>
                    </div>
                </div>
                <div className="right-content-container">
                    {(games?.total > 1 || view.type === "analysis") && (
                        <div className="analysis-chapters-panel">
                            <AnalysisGameHeader
                                headers={view.headers}
                                onEdit={() => setInfoOpen(true)}
                            />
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
                                    <div
                                        className="option"
                                        onClick={() => setInfoOpen(true)}
                                    >
                                        Edit Info
                                    </div>
                                    <div
                                        className="option"
                                        title="Create a puzzle from the current analysis position"
                                        onClick={() =>
                                            workbench?.openPuzzleCreateModal(
                                                view.id,
                                            )
                                        }
                                    >
                                        Create Puzzle
                                    </div>
                                    {view.databaseGame && (
                                        <div
                                            className="option"
                                            title="Save this analysis back to the database game (only deeper analysis overwrites)"
                                            onClick={() =>
                                                workbench.saveAnalysisToDatabase()
                                            }
                                        >
                                            Save to DB
                                        </div>
                                    )}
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
            <GameInfoModal
                open={infoOpen}
                onClose={() => setInfoOpen(false)}
                view={view}
                workbench={workbench}
                onApply={(headers) =>
                    dispatch(Commands.UPDATE_HEADERS, { headers })
                }
            />
        </div>
    );
}

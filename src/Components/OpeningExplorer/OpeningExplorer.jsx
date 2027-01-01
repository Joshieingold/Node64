import { useCallback, useEffect, useState } from "react";
import { Chess } from "chess.js";
import "./OpeningExplorer.css";
import DatabasePlayers from "./DatabasePlayers";
import {
    GameHoverPreview,
    useGameHoverPreview,
} from "../GamePreview/GameHoverPreview";
import { backend } from "../../Workbench/Services/backend";
import { Commands } from "../../Workbench/Commands";

function formatCount(value) {
    return Number(value ?? 0).toLocaleString();
}

function formatPct(value) {
    const rounded = Math.round((value ?? 0) * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function movePercentages(move) {
    const total = Number(move.games ?? 0);
    if (total <= 0) return { white: 0, draw: 0, black: 0 };
    return {
        white: (Number(move.whiteWins ?? 0) / total) * 100,
        draw: (Number(move.draws ?? 0) / total) * 100,
        black: (Number(move.blackWins ?? 0) / total) * 100,
    };
}

function normalizeSan(san) {
    return String(san ?? "").replace(/[+#]/g, "");
}

function gameMeta(game) {
    const parts = [];
    if (game.result && game.result !== "*") parts.push(game.result);
    if (game.date && !game.date.startsWith("????")) {
        parts.push(game.date.slice(0, 4));
    }
    if (game.whiteElo && game.blackElo) {
        parts.push(`${game.whiteElo}/${game.blackElo}`);
    }
    if (game.event) parts.push(game.event);
    return parts.join(" · ");
}

export default function OpeningExplorer({ fen, workbench, dispatch }) {
    const selectedDatabase = workbench?.selectedDatabase ?? "";
    const databases = workbench?.databases ?? [];
    const databaseRevision = workbench?.databaseRevision ?? 0;
    const importing = !!workbench?.databaseImporting;
    const [mode, setMode] = useState("moves");
    const [result, setResult] = useState(null);
    const [games, setGames] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const gameHover = useGameHoverPreview({
        resetKey: `${selectedDatabase}:${databaseRevision}`,
    });

    useEffect(() => {
        let cancelled = false;
        if (!selectedDatabase || !fen) {
            setResult(null);
            setGames([]);
            setError("");
            setLoading(false);
            return () => {
                cancelled = true;
            };
        }
        setLoading(true);
        setError("");
        setResult(null);
        setGames([]);
        Promise.all([
            backend.n64ExplorerByFen(fen),
            backend.n64RepresentativeGames(fen, 8),
        ])
            .then(([explorerResult, explorerGames]) => {
                if (cancelled) return;
                setResult(explorerResult ?? null);
                setGames(Array.isArray(explorerGames) ? explorerGames : []);
                setLoading(false);
            })
            .catch((err) => {
                if (cancelled) return;
                setResult(null);
                setGames([]);
                setError(err?.message ?? String(err));
                setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [fen, selectedDatabase, databaseRevision]);

    const playMove = useCallback(
        (san) => {
            if (!fen) return;
            try {
                const scratch = new Chess(fen);
                const legal = scratch.moves({ verbose: true });
                const match =
                    legal.find((move) => move.san === san) ??
                    legal.find(
                        (move) =>
                            normalizeSan(move.san) === normalizeSan(san),
                    );
                if (!match) {
                    workbench?.setStatus(
                        `Move ${san} is not legal in this position`,
                        true,
                    );
                    return;
                }
                dispatch(Commands.MOVE_PIECE, {
                    from: match.from,
                    to: match.to,
                    promotion: match.promotion,
                });
            } catch (err) {
                workbench?.setStatus(
                    `Cannot play ${san}: ${err?.message ?? err}`,
                    true,
                );
            }
        },
        [fen, workbench, dispatch],
    );

    const openGame = useCallback(
        (gameId) => {
            workbench?.openDatabaseGame(gameId);
        },
        [workbench],
    );

    const moves = result?.moves ?? [];
    const positionGames = result?.positionGames ?? result?.totalGames ?? 0;
    const appeared = !!result && positionGames > 0;
    const isPlayersView = mode === "players";
    const description = !selectedDatabase
        ? "Select a database to explore its positions and players."
        : isPlayersView
          ? "Search players and review their games, openings, and results."
          : "Next-move statistics for the current board position.";

    return (
        <div className="opening-explorer">
            <GameHoverPreview
                preview={gameHover.preview}
                cardRef={gameHover.previewRef}
            />
            <div className="db-explorer-top">
                <div className="db-explorer-header">
                    <div>
                        <h3>
                            {isPlayersView
                                ? "Player Explorer"
                                : "Opening Explorer"}
                        </h3>
                        <p>{description}</p>
                    </div>
                </div>

                <div className="db-explorer-database-row">
                    <select
                        aria-label="Selected database"
                        value={selectedDatabase}
                        onChange={(event) =>
                            workbench.setDefaultDatabase(event.target.value)
                        }
                    >
                        <option value="">No database selected</option>
                        {databases.map((database) => (
                            <option key={database.name} value={database.name}>
                                {database.name} (
                                {formatCount(database.gameCount)})
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={() => workbench.setDatabaseManagerOpen(true)}
                        title="Manage chess databases"
                    >
                        Manage
                    </button>
                </div>

                {selectedDatabase && (
                    <div
                        className="db-explorer-tabs"
                        role="tablist"
                        aria-label="Database explorer view"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={!isPlayersView}
                            className={`db-explorer-tab ${
                                !isPlayersView ? "active" : ""
                            }`}
                            onClick={() => setMode("moves")}
                        >
                            Moves
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={isPlayersView}
                            className={`db-explorer-tab ${
                                isPlayersView ? "active" : ""
                            }`}
                            onClick={() => setMode("players")}
                        >
                            Players
                        </button>
                    </div>
                )}
            </div>

            <div className="db-explorer-content">
                {importing && (
                    <div className="db-explorer-note" role="status">
                        Importing games into {selectedDatabase}…
                    </div>
                )}

                {!selectedDatabase ? (
                    <div className="db-explorer-empty">
                        <p>
                            {databases.length === 0
                                ? "No chess databases yet. Create one and add PGN files to explore positions, moves, and players."
                                : "Choose a database above or manage your databases to get started."}
                        </p>
                        <button
                            type="button"
                            className="db-explorer-primary"
                            onClick={() =>
                                workbench.setDatabaseManagerOpen(true)
                            }
                        >
                            {databases.length === 0
                                ? "Create Database"
                                : "Manage Databases"}
                        </button>
                    </div>
                ) : isPlayersView ? (
                    <DatabasePlayers
                        key={selectedDatabase}
                        workbench={workbench}
                        selectedDatabase={selectedDatabase}
                        databaseRevision={databaseRevision}
                    />
                ) : (
                    <>
                        {loading && (
                            <div className="db-explorer-note" role="status">
                                Searching database…
                            </div>
                        )}
                        {error && (
                            <div className="db-explorer-error" role="alert">
                                {error}
                            </div>
                        )}
                        {!loading && !error && result && (
                            <>
                                <div
                                    className={`db-explorer-status ${
                                        appeared ? "found" : "missing"
                                    }`}
                                    role="status"
                                >
                                    {appeared
                                        ? `Position appeared in ${formatCount(
                                              positionGames,
                                          )} game${
                                              positionGames === 1 ? "" : "s"
                                          }`
                                        : "Position not found in the selected database."}
                                </div>

                                {appeared && moves.length === 0 && (
                                    <div className="db-explorer-note">
                                        This is the final position of the
                                        matching game
                                        {positionGames === 1 ? "" : "s"}; no
                                        next moves are recorded.
                                    </div>
                                )}

                                {moves.length > 0 && (
                                    <div className="db-explorer-table">
                                        <div className="db-explorer-table-head">
                                            <span>Move</span>
                                            <span>Games</span>
                                            <span>White / Draw / Black</span>
                                        </div>
                                        {moves.map((move) => {
                                            const pct = movePercentages(move);
                                            return (
                                                <button
                                                    type="button"
                                                    key={move.san}
                                                    className="db-explorer-move"
                                                    onClick={() =>
                                                        playMove(move.san)
                                                    }
                                                    title={`Play ${move.san} — ${formatCount(
                                                        move.whiteWins,
                                                    )} White wins, ${formatCount(
                                                        move.draws,
                                                    )} draws, ${formatCount(
                                                        move.blackWins,
                                                    )} Black wins${
                                                        move.avgRating
                                                            ? ` · avg rating ${Math.round(
                                                                  move.avgRating,
                                                              )}`
                                                            : ""
                                                    }`}
                                                >
                                                    <span className="db-move-san">
                                                        {move.san}
                                                    </span>
                                                    <span className="db-move-games">
                                                        {formatCount(
                                                            move.games,
                                                        )}
                                                    </span>
                                                    <span className="db-move-stats">
                                                        <span className="db-move-bar">
                                                            <span
                                                                className="db-bar-white"
                                                                style={{
                                                                    width: `${pct.white}%`,
                                                                }}
                                                            />
                                                            <span
                                                                className="db-bar-draw"
                                                                style={{
                                                                    width: `${pct.draw}%`,
                                                                }}
                                                            />
                                                            <span
                                                                className="db-bar-black"
                                                                style={{
                                                                    width: `${pct.black}%`,
                                                                }}
                                                            />
                                                        </span>
                                                        <span className="db-move-pcts">
                                                            <span className="db-pct-white">
                                                                W{" "}
                                                                {formatPct(
                                                                    pct.white,
                                                                )}
                                                                %
                                                            </span>
                                                            <span className="db-pct-draw">
                                                                D{" "}
                                                                {formatPct(
                                                                    pct.draw,
                                                                )}
                                                                %
                                                            </span>
                                                            <span className="db-pct-black">
                                                                L{" "}
                                                                {formatPct(
                                                                    pct.black,
                                                                )}
                                                                %
                                                            </span>
                                                        </span>
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {games.length > 0 && (
                                    <section className="db-explorer-games">
                                        <div className="db-explorer-section-head">
                                            <h4>Source games</h4>
                                            <span>Click to open</span>
                                        </div>
                                        <div
                                            className="db-game-list"
                                            {...gameHover.containerProps}
                                        >
                                            {games.map((game) => (
                                                <button
                                                    type="button"
                                                    key={game.id}
                                                    className="db-game-row"
                                                    data-game-preview-id={
                                                        game.id
                                                    }
                                                    onClick={() =>
                                                        openGame(game.id)
                                                    }
                                                    title="Open this game in an analysis tab"
                                                >
                                                    <span className="db-game-players">
                                                        <span>
                                                            {game.white ||
                                                                "Unknown"}
                                                        </span>
                                                        <span className="db-game-vs">
                                                            vs
                                                        </span>
                                                        <span>
                                                            {game.black ||
                                                                "Unknown"}
                                                        </span>
                                                    </span>
                                                    <span className="db-game-meta">
                                                        {gameMeta(game)}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </section>
                                )}
                            </>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

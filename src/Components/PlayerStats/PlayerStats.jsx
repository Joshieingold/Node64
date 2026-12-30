import { useCallback, useEffect, useMemo, useState } from "react";
import "./PlayerStats.css";
import Modal from "../OptionsBar/Modal";
import PlayerProfileDetail, {
    formatPct,
    scoreLine,
} from "./PlayerProfileDetail";
import { backend } from "../../Workbench/Services/backend";
import { Commands } from "../../Workbench/Commands";

function flattenPgnFiles(node, acc = []) {
    if (!node) return acc;
    if (node.isDirectory) {
        for (const child of node.children ?? []) {
            flattenPgnFiles(child, acc);
        }
        return acc;
    }
    const ext = (node.name.split(".").pop() || "").toLowerCase();
    if (ext === "pgn") acc.push({ name: node.name, path: node.path });
    return acc;
}

function normalizePath(path) {
    return String(path ?? "").replace(/\\/g, "/");
}

export default function PlayerStats({ stats, dispatch, workbench }) {
    const [selectedPlayerId, setSelectedPlayerId] = useState(null);
    const [playerFilter, setPlayerFilter] = useState("");
    const [filesOpen, setFilesOpen] = useState(false);
    const [workspaceFiles, setWorkspaceFiles] = useState([]);
    const [selectedFiles, setSelectedFiles] = useState(() => new Set());
    const [filesLoading, setFilesLoading] = useState(false);
    const [filesError, setFilesError] = useState("");

    const players = stats?.players ?? [];
    const openings = stats?.openings ?? [];
    const games = stats?.games ?? [];
    const sources = stats?.sources ?? [];
    const totals = stats?.totals ?? {
        games: 0,
        players: 0,
        openings: 0,
        events: 0,
        whiteWins: 0,
        blackWins: 0,
        draws: 0,
        unfinished: 0,
    };

    const selectedPlayer =
        players.find((player) => player.id === selectedPlayerId) ??
        players[0] ??
        null;

    const selectedGames = useMemo(() => {
        if (!selectedPlayer) return games;
        const ids = new Set(selectedPlayer.gameIds);
        return games.filter((game) => ids.has(game.id));
    }, [games, selectedPlayer]);

    const filteredPlayers = useMemo(() => {
        const term = playerFilter.trim().toLowerCase();
        if (!term) return players;
        return players.filter((player) =>
            player.name.toLowerCase().includes(term),
        );
    }, [players, playerFilter]);

    const loadWorkspaceFiles = useCallback(async () => {
        if (!workbench?.workspaceRoot) {
            setWorkspaceFiles([]);
            return;
        }
        setFilesLoading(true);
        setFilesError("");
        try {
            const tree = await backend.listDirectory(workbench.workspaceRoot);
            const files = flattenPgnFiles(tree).sort((a, b) =>
                a.path.localeCompare(b.path),
            );
            setWorkspaceFiles(files);
        } catch (err) {
            setFilesError(err?.message ?? String(err));
            setWorkspaceFiles([]);
        } finally {
            setFilesLoading(false);
        }
    }, [workbench]);

    useEffect(() => {
        if (!filesOpen) return;
        setSelectedFiles(new Set());
        loadWorkspaceFiles();
    }, [filesOpen, loadWorkspaceFiles]);

    const existingPaths = useMemo(
        () => new Set(sources.map((source) => normalizePath(source.path))),
        [sources],
    );

    const toggleFile = (path) => {
        setSelectedFiles((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path);
            else next.add(path);
            return next;
        });
    };

    const addWorkspaceFiles = () => {
        const paths = [...selectedFiles];
        if (paths.length === 0) return;
        dispatch(Commands.STATS_ADD_FILES, { paths });
        setFilesOpen(false);
    };

    const browseFiles = async () => {
        setFilesError("");
        try {
            const { open } = await import("@tauri-apps/plugin-dialog");
            const selection = await open({
                multiple: true,
                filters: [{ name: "PGN files", extensions: ["pgn"] }],
            });
            if (!selection) return;
            const paths = Array.isArray(selection) ? selection : [selection];
            if (paths.length === 0) return;
            dispatch(Commands.STATS_ADD_FILES, { paths });
            setFilesOpen(false);
        } catch (err) {
            setFilesError(
                `Cannot open file browser: ${err?.message ?? String(err)}`,
            );
        }
    };

    const openGame = (game) => {
        dispatch(Commands.STATS_OPEN_GAME, {
            sourcePath: game.sourcePath,
            sourceGameIndex: game.sourceGameIndex,
        });
    };

    return (
        <div className="player-stats">
            <div className="stats-header">
                <div>
                    <h3>Player Stats</h3>
                    <p>
                        {totals.games} game{totals.games === 1 ? "" : "s"} across{" "}
                        {totals.players} player
                        {totals.players === 1 ? "" : "s"}
                    </p>
                </div>
                <div className="stats-header-actions">
                    <button
                        type="button"
                        onClick={() => setFilesOpen(true)}
                        title="Add PGN files to this stats view"
                    >
                        Add files
                    </button>
                    <button
                        type="button"
                        className="secondary"
                        onClick={() => dispatch(Commands.STATS_RELOAD)}
                        title="Reload added PGN files"
                        disabled={sources.length <= 1}
                    >
                        Reload
                    </button>
                </div>
            </div>

            <div className="stats-sources">
                {sources.map((source) => (
                    <span
                        key={`${source.isPrimary ? "primary" : "extra"}-${source.path || source.name}`}
                        className={`stats-source-chip ${source.isPrimary ? "primary" : ""} ${source.error ? "error" : ""}`}
                        title={source.error || source.path || source.name}
                    >
                        <span className="stats-source-name">
                            {source.name}
                            {source.loading ? " (loading…)" : ""}
                        </span>
                        {source.error ? (
                            <span className="stats-source-error">
                                {source.error}
                            </span>
                        ) : (
                            <span className="stats-source-count">
                                {source.gameCount}g
                            </span>
                        )}
                        {!source.isPrimary && !source.loading && (
                            <button
                                type="button"
                                className="stats-source-remove"
                                aria-label={`Remove ${source.name}`}
                                onClick={() =>
                                    dispatch(Commands.STATS_REMOVE_FILE, {
                                        path: source.path,
                                    })
                                }
                            >
                                ×
                            </button>
                        )}
                    </span>
                ))}
            </div>

            {totals.games === 0 ? (
                <div className="stats-empty">
                    No games with player information were found. Add PGN files
                    to this view to build player statistics.
                </div>
            ) : (
                <>
                    <div className="stats-summary-grid">
                        <div className="stats-summary-card">
                            <span className="stats-summary-value">
                                {totals.games}
                            </span>
                            <span className="stats-summary-label">Games</span>
                        </div>
                        <div className="stats-summary-card">
                            <span className="stats-summary-value">
                                {totals.players}
                            </span>
                            <span className="stats-summary-label">Players</span>
                        </div>
                        <div className="stats-summary-card">
                            <span className="stats-summary-value">
                                {totals.openings}
                            </span>
                            <span className="stats-summary-label">
                                Openings
                            </span>
                        </div>
                        <div className="stats-summary-card">
                            <span className="stats-summary-value">
                                {totals.whiteWins}/
                                {totals.draws}/
                                {totals.blackWins}
                            </span>
                            <span className="stats-summary-label">
                                White / Draw / Black
                            </span>
                        </div>
                    </div>

                    <section className="stats-section">
                        <div className="stats-section-head">
                            <h4>Players</h4>
                            <input
                                type="search"
                                className="stats-search"
                                placeholder="Search players…"
                                value={playerFilter}
                                onChange={(event) =>
                                    setPlayerFilter(event.target.value)
                                }
                            />
                        </div>
                        <div className="stats-player-list">
                            {filteredPlayers.length === 0 ? (
                                <div className="stats-muted">
                                    No matching players
                                </div>
                            ) : (
                                filteredPlayers.map((player) => (
                                    <button
                                        type="button"
                                        key={player.id}
                                        className={`stats-player-row ${
                                            selectedPlayer?.id === player.id
                                                ? "active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            setSelectedPlayerId(player.id)
                                        }
                                    >
                                        <span className="stats-player-identity">
                                            <span className="stats-player-name">
                                                {player.title
                                                    ? `${player.title} `
                                                    : ""}
                                                {player.name}
                                            </span>
                                            {player.elo > 0 && (
                                                <span className="stats-player-elo">
                                                    {player.elo}
                                                </span>
                                            )}
                                        </span>
                                        <span className="stats-player-record">
                                            <span>{player.games}g</span>
                                            <span>
                                                {scoreLine(player)}
                                            </span>
                                            <span>
                                                {formatPct(
                                                    player.scorePercent,
                                                )}
                                                %
                                            </span>
                                        </span>
                                    </button>
                                ))
                            )}
                        </div>
                    </section>

                    {selectedPlayer && (
                        <PlayerProfileDetail
                            key={selectedPlayer.id}
                            player={selectedPlayer}
                            games={selectedGames}
                            onOpenGame={openGame}
                        />
                    )}

                    {openings.length > 0 && (
                        <section className="stats-section">
                            <h4>All openings</h4>
                            <div className="stats-list">
                                {openings.map((opening) => (
                                    <div
                                        key={opening.key}
                                        className="stats-opening-row"
                                        title={opening.label}
                                    >
                                        <span className="stats-opening-name">
                                            {opening.label}
                                        </span>
                                        <span className="stats-opening-meta">
                                            {opening.games}g ·{" "}
                                            {opening.whiteWins}W/
                                            {opening.draws}D/
                                            {opening.blackWins}L (white)
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            )}

            <Modal
                open={filesOpen}
                onClose={() => setFilesOpen(false)}
                title="Add PGN files to stats"
                footer={
                    <div className="stats-modal-actions">
                        <button
                            type="button"
                            className="modal-btn secondary"
                            onClick={browseFiles}
                        >
                            Browse any PGN…
                        </button>
                        <button
                            type="button"
                            className="modal-btn secondary"
                            onClick={() => setFilesOpen(false)}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="modal-btn primary"
                            disabled={selectedFiles.size === 0}
                            onClick={addWorkspaceFiles}
                        >
                            Add selected ({selectedFiles.size})
                        </button>
                    </div>
                }
            >
                <div className="stats-files-modal">
                    <p className="stats-muted">
                        Choose analysis PGN files from the workspace to include
                        in this stats view. The current file is always
                        included.
                    </p>
                    {filesError && (
                        <div className="stats-error" role="alert">
                            {filesError}
                        </div>
                    )}
                    {filesLoading ? (
                        <div className="stats-muted">Loading workspace…</div>
                    ) : workspaceFiles.length === 0 ? (
                        <div className="stats-muted">
                            No other PGN files were found in the workspace.
                            Use “Browse any PGN…” to choose files elsewhere.
                        </div>
                    ) : (
                        <div className="stats-file-list">
                            {workspaceFiles.map((file) => {
                                const already = existingPaths.has(
                                    normalizePath(file.path),
                                );
                                const checked = selectedFiles.has(file.path);
                                return (
                                    <label
                                        key={file.path}
                                        className={`stats-file-row ${
                                            already ? "already" : ""
                                        }`}
                                        title={file.path}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={already || checked}
                                            disabled={already}
                                            onChange={() =>
                                                toggleFile(file.path)
                                            }
                                        />
                                        <span className="stats-file-name">
                                            {file.name}
                                        </span>
                                        {already && (
                                            <span className="stats-muted">
                                                included
                                            </span>
                                        )}
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </div>
            </Modal>
        </div>
    );
}

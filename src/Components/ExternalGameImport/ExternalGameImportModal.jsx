import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Modal from "../OptionsBar/Modal";
import {
    EXTERNAL_GAME_SOURCES,
    GAME_TYPE_FILTERS,
    RATED_FILTERS,
    fetchGamePgn,
    normalizeGameLimit,
    previewMovesForGame,
    suggestedImportFileName,
    tokenizeMovetext,
} from "../../Workbench/Services/gameImport";
import "./ExternalGameImportModal.css";

const DEFAULT_LIMIT = "100";

function initialTarget(databases, selectedDatabase) {
    if (
        selectedDatabase &&
        databases.some((database) => database.name === selectedDatabase)
    ) {
        return selectedDatabase;
    }
    return databases[0]?.name ?? "__new__";
}

function emptyFilters(site) {
    return {
        dateFrom: "",
        dateTo: "",
        month: "",
        gameType: "",
        rated: "",
    };
}

function gameKey(game, index) {
    return `${game.id ?? game.externalId ?? index}`;
}

function LazyGamePreview({ game, expanded, onToggle }) {
    const [loadedMoves, setLoadedMoves] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!expanded) return undefined;
        let cancelled = false;
        const known = previewMovesForGame(game);
        if (known.length > 0) {
            setLoadedMoves(known);
            setError("");
            return undefined;
        }
        if (!game?.site || !game?.externalId) {
            setLoadedMoves([]);
            return undefined;
        }
        setLoading(true);
        setError("");
        fetchGamePgn(game)
            .then((pgn) => {
                if (cancelled) return;
                setLoadedMoves(tokenizeMovetext(pgn));
            })
            .catch((err) => {
                if (cancelled) return;
                setError(err?.message ?? String(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [expanded, game]);

    const moves = loadedMoves ?? previewMovesForGame(game);
    const preview = moves.slice(0, 12).join(" ");

    return (
        <div className="external-import-game-preview-wrap">
            <button
                type="button"
                className="external-import-preview-toggle"
                aria-expanded={expanded}
                onClick={() => onToggle(game)}
            >
                {expanded ? "Hide preview" : "Preview"}
            </button>
            {expanded && (
                <div className="external-import-game-preview" aria-live="polite">
                    {loading ? (
                        <span>Loading game…</span>
                    ) : error ? (
                        <span className="external-import-preview-error">
                            {error}
                        </span>
                    ) : preview ? (
                        <>
                            <span className="external-import-preview-moves">
                                {preview}
                                {moves.length > 12 ? " …" : ""}
                            </span>
                            {game.ratingInfo && (
                                <span className="external-import-preview-meta">
                                    {game.ratingInfo}
                                </span>
                            )}
                        </>
                    ) : (
                        <span>No moves in this game.</span>
                    )}
                </div>
            )}
        </div>
    );
}

export default function ExternalGameImportModal({
    open,
    onClose,
    workbench,
    databases = [],
    selectedDatabase = "",
}) {
    const [site, setSite] = useState("lichess");
    const [username, setUsername] = useState("");
    const [limit, setLimit] = useState(DEFAULT_LIMIT);
    const [filters, setFilters] = useState(() => emptyFilters("lichess"));
    const [games, setGames] = useState([]);
    const [selection, setSelection] = useState(() => new Set());
    const [previewId, setPreviewId] = useState(null);
    const [destination, setDestination] = useState("database");
    const [databaseTarget, setDatabaseTarget] = useState(() =>
        initialTarget(databases, selectedDatabase),
    );
    const [newDatabaseName, setNewDatabaseName] = useState("");
    const [fetching, setFetching] = useState(false);
    const [importing, setImporting] = useState(false);
    const [rowBusy, setRowBusy] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const selectAllRef = useRef(null);

    const databaseKey = databases
        .map((database) => database.name)
        .join("\u0000");

    useEffect(() => {
        if (!open) return;
        setError("");
        setSuccess("");
        setFetching(false);
        setImporting(false);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        setDatabaseTarget((current) => {
            if (
                current &&
                current !== "__new__" &&
                databases.some((database) => database.name === current)
            ) {
                return current;
            }
            return initialTarget(databases, selectedDatabase);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, databaseKey, selectedDatabase]);

    const sourceConfig =
        EXTERNAL_GAME_SOURCES[site] ?? EXTERNAL_GAME_SOURCES.lichess;
    const creatingDatabase =
        destination === "database" && databaseTarget === "__new__";
    const numericLimit = normalizeGameLimit(limit, site);
    const canFetch =
        !fetching &&
        !importing &&
        username.trim().length > 0 &&
        numericLimit !== null;
    const selectedGames = useMemo(
        () => games.filter((game, index) => selection.has(gameKey(game, index))),
        [games, selection],
    );
    const allSelected = games.length > 0 && selectedGames.length === games.length;
    const someSelected = selectedGames.length > 0 && !allSelected;

    useEffect(() => {
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = someSelected;
        }
    }, [someSelected]);

    const handleSiteChange = (nextSite) => {
        setSite(nextSite);
        setFilters(emptyFilters(nextSite));
        setGames([]);
        setSelection(new Set());
        setPreviewId(null);
        setError("");
        setSuccess("");
    };

    const updateFilter = (key, value) => {
        setFilters((current) => ({ ...current, [key]: value }));
        setSuccess("");
        setError("");
    };

    const handleFetch = async (event) => {
        event?.preventDefault?.();
        if (!canFetch) return;
        setFetching(true);
        setError("");
        setSuccess("");
        setGames([]);
        setSelection(new Set());
        setPreviewId(null);
        try {
            const list = await workbench.listExternalGames({
                site,
                username,
                filters,
                limit: numericLimit,
            });
            const next = Array.isArray(list) ? list : [];
            setGames(next);
            setSuccess(
                `Found ${next.length} matching game${next.length === 1 ? "" : "s"}.`,
            );
        } catch (err) {
            setError(err?.message ?? String(err));
        } finally {
            setFetching(false);
        }
    };

    const toggleGame = (index) => {
        const game = games[index];
        const key = gameKey(game, index);
        setSelection((current) => {
            const next = new Set(current);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const toggleAll = () => {
        if (allSelected) {
            setSelection(new Set());
        } else {
            setSelection(
                new Set(games.map((game, index) => gameKey(game, index))),
            );
        }
    };

    const handleRowAction = async (action, game) => {
        if (!game || rowBusy || importing) return;
        setRowBusy(gameKey(game, 0));
        setError("");
        setSuccess("");
        try {
            if (action === "open") {
                await workbench.openExternalGame(game, { site, username });
                onClose();
            } else if (action === "play") {
                await workbench.playExternalGameLine(game);
                onClose();
            } else if (action === "story") {
                await workbench.startExternalBlindfoldStory(game);
                onClose();
            }
        } catch (err) {
            setError(err?.message ?? String(err));
        } finally {
            setRowBusy(null);
        }
    };

    const canImport =
        !importing &&
        !fetching &&
        !rowBusy &&
        selectedGames.length > 0 &&
        (destination === "pgn" ||
            (destination === "database" &&
                (databaseTarget === "__new__"
                    ? newDatabaseName.trim().length > 0
                    : Boolean(databaseTarget))));

    const handleImport = async () => {
        if (!canImport) return;
        setImporting(true);
        setError("");
        setSuccess("");
        try {
            const result = await workbench.importExternalSelection(
                selectedGames,
                {
                    site,
                    username,
                    destination,
                    databaseName: databaseTarget,
                    newDatabaseName,
                    filters,
                },
            );
            if (!result || result.cancelled) {
                setImporting(false);
                return;
            }
            setSuccess(result.message ?? "Import complete.");
            setSelection(new Set());
            if (destination === "pgn") {
                setImporting(false);
                return;
            }
        } catch (err) {
            setError(err?.message ?? String(err));
        } finally {
            setImporting(false);
        }
    };

    const importLabel = importing
        ? "Importing…"
        : destination === "database"
          ? `Import ${selectedGames.length || ""} selected to database`
          : `Save ${selectedGames.length || ""} selected as PGN…`;

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Import Games from Chess.com / Lichess"
            className="external-import-modal"
        >
            <div className="external-import">
                <form
                    className="external-import-search"
                    onSubmit={handleFetch}
                    aria-label="Find external games"
                >
                    <div className="external-import-grid">
                        <label>
                            <span>Website</span>
                            <select
                                value={site}
                                onChange={(event) =>
                                    handleSiteChange(event.target.value)
                                }
                                disabled={fetching || importing}
                            >
                                <option value="lichess">Lichess</option>
                                <option value="chesscom">Chess.com</option>
                            </select>
                        </label>
                        <label>
                            <span>Username</span>
                            <input
                                type="text"
                                value={username}
                                onChange={(event) => {
                                    setUsername(event.target.value);
                                    setSuccess("");
                                    setError("");
                                }}
                                placeholder={
                                    site === "lichess"
                                        ? "e.g. thibault"
                                        : "e.g. hikaru"
                                }
                                autoFocus
                                disabled={fetching || importing}
                            />
                        </label>
                        <label>
                            <span>Maximum games to list</span>
                            <input
                                type="number"
                                min={sourceConfig.minLimit}
                                max={sourceConfig.maxLimit}
                                step="1"
                                value={limit}
                                onChange={(event) => {
                                    setLimit(event.target.value);
                                    setSuccess("");
                                    setError("");
                                }}
                                disabled={fetching || importing}
                            />
                        </label>
                    </div>

                    <div className="external-import-filters">
                        {site === "chesscom" && (
                            <label>
                                <span>Month</span>
                                <input
                                    type="month"
                                    value={filters.month}
                                    onChange={(event) =>
                                        updateFilter(
                                            "month",
                                            event.target.value,
                                        )
                                    }
                                    disabled={fetching || importing}
                                />
                            </label>
                        )}
                        <label>
                            <span>From date</span>
                            <input
                                type="date"
                                value={filters.dateFrom}
                                onChange={(event) =>
                                    updateFilter(
                                        "dateFrom",
                                        event.target.value,
                                    )
                                }
                                disabled={fetching || importing}
                            />
                        </label>
                        <label>
                            <span>To date</span>
                            <input
                                type="date"
                                value={filters.dateTo}
                                onChange={(event) =>
                                    updateFilter("dateTo", event.target.value)
                                }
                                disabled={fetching || importing}
                            />
                        </label>
                        <label>
                            <span>Game type</span>
                            <select
                                value={filters.gameType}
                                onChange={(event) =>
                                    updateFilter(
                                        "gameType",
                                        event.target.value,
                                    )
                                }
                                disabled={fetching || importing}
                            >
                                {(GAME_TYPE_FILTERS[site] ?? []).map(
                                    ([value, label]) => (
                                        <option key={value} value={value}>
                                            {label}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>
                        <label>
                            <span>Rated</span>
                            <select
                                value={filters.rated}
                                onChange={(event) =>
                                    updateFilter("rated", event.target.value)
                                }
                                disabled={fetching || importing}
                            >
                                {RATED_FILTERS.map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>

                    <div className="external-import-search-actions">
                        <button
                            type="submit"
                            className="primary"
                            disabled={!canFetch}
                        >
                            {fetching ? "Finding games…" : "Find games"}
                        </button>
                    </div>
                </form>

                <div className="external-import-results">
                    {games.length === 0 ? (
                        <div className="external-import-empty">
                            {fetching
                                ? "Fetching matching games…"
                                : "Enter a username and filters, then find games to preview and import."}
                        </div>
                    ) : (
                        <>
                            <div className="external-import-list-header">
                                <label className="external-import-select-all">
                                    <input
                                        ref={selectAllRef}
                                        type="checkbox"
                                        checked={allSelected}
                                        onChange={toggleAll}
                                        disabled={importing}
                                    />
                                    <span>
                                        Select all ({selectedGames.length}/
                                        {games.length})
                                    </span>
                                </label>
                            </div>
                            <div className="external-import-list">
                                {games.map((game, index) => {
                                    const key = gameKey(game, index);
                                    const checked = selection.has(key);
                                    const busy = rowBusy === key;
                                    return (
                                        <div
                                            key={key}
                                            className={`external-import-row${
                                                checked ? " selected" : ""
                                            }`}
                                        >
                                            <div className="external-import-row-main">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    aria-label={`Select ${game.white} vs ${game.black}`}
                                                    onChange={() =>
                                                        toggleGame(index)
                                                    }
                                                    disabled={importing}
                                                />
                                                <div className="external-import-row-info">
                                                    <div className="external-import-row-players">
                                                        <span>
                                                            {game.white ||
                                                                "Unknown"}
                                                        </span>
                                                        <span className="vs">
                                                            vs
                                                        </span>
                                                        <span>
                                                            {game.black ||
                                                                "Unknown"}
                                                        </span>
                                                        <span className="result">
                                                            {game.result || "*"}
                                                        </span>
                                                    </div>
                                                    <div className="external-import-row-meta">
                                                        {[
                                                            game.date,
                                                            game.event,
                                                            game.gameType,
                                                            game.rated
                                                                ? "Rated"
                                                                : "Casual",
                                                        ]
                                                            .filter(Boolean)
                                                            .join(" · ")}
                                                    </div>
                                                    <LazyGamePreview
                                                        game={game}
                                                        expanded={
                                                            previewId === key
                                                        }
                                                        onToggle={(g) =>
                                                            setPreviewId(
                                                                (current) =>
                                                                    current ===
                                                                    gameKey(
                                                                        g,
                                                                        index,
                                                                    )
                                                                        ? null
                                                                        : gameKey(
                                                                              g,
                                                                              index,
                                                                          ),
                                                            )
                                                        }
                                                    />
                                                </div>
                                                <div className="external-import-row-actions">
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            busy ||
                                                            importing ||
                                                            fetching
                                                        }
                                                        onClick={() =>
                                                            handleRowAction(
                                                                "open",
                                                                game,
                                                            )
                                                        }
                                                    >
                                                        Open
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            busy ||
                                                            importing ||
                                                            fetching
                                                        }
                                                        onClick={() =>
                                                            handleRowAction(
                                                                "play",
                                                                game,
                                                            )
                                                        }
                                                    >
                                                        Play line
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            busy ||
                                                            importing ||
                                                            fetching
                                                        }
                                                        onClick={() =>
                                                            handleRowAction(
                                                                "story",
                                                                game,
                                                            )
                                                        }
                                                    >
                                                        Story
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>

                <fieldset
                    className="external-import-output"
                    disabled={importing || fetching}
                >
                    <legend>Bulk action for selected games</legend>
                    <div className="external-import-bulk-choices">
                        <label className="external-import-option">
                            <input
                                type="radio"
                                name="external-import-destination"
                                value="database"
                                checked={destination === "database"}
                                onChange={(event) =>
                                    setDestination(event.target.value)
                                }
                            />
                            <span>
                                <strong>Import into a database</strong>
                            </span>
                        </label>
                        <label className="external-import-option">
                            <input
                                type="radio"
                                name="external-import-destination"
                                value="pgn"
                                checked={destination === "pgn"}
                                onChange={(event) =>
                                    setDestination(event.target.value)
                                }
                            />
                            <span>
                                <strong>Save to a PGN file</strong>
                            </span>
                        </label>
                    </div>
                    {destination === "database" && (
                        <div className="external-import-subfields">
                            <label>
                                <span>Database</span>
                                <select
                                    value={databaseTarget}
                                    onChange={(event) =>
                                        setDatabaseTarget(event.target.value)
                                    }
                                >
                                    {databases.map((database) => (
                                        <option
                                            key={database.name}
                                            value={database.name}
                                        >
                                            {database.name}
                                            {database.name === selectedDatabase
                                                ? " (selected)"
                                                : ""}
                                        </option>
                                    ))}
                                    <option value="__new__">
                                        New database…
                                    </option>
                                </select>
                            </label>
                            {creatingDatabase && (
                                <label>
                                    <span>New database name</span>
                                    <input
                                        type="text"
                                        value={newDatabaseName}
                                        onChange={(event) =>
                                            setNewDatabaseName(
                                                event.target.value,
                                            )
                                        }
                                        placeholder="e.g. Lichess Games"
                                    />
                                </label>
                            )}
                        </div>
                    )}
                </fieldset>

                {error && (
                    <div className="external-import-message error" role="alert">
                        {error}
                    </div>
                )}
                {success && (
                    <div className="external-import-message success">
                        {success}
                    </div>
                )}

                <div className="external-import-actions">
                    <button type="button" onClick={onClose} disabled={importing}>
                        Close
                    </button>
                    <button
                        type="button"
                        className="primary"
                        disabled={!canImport}
                        onClick={handleImport}
                    >
                        {importLabel}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

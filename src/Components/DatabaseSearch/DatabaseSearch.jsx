import { useEffect, useRef, useState } from "react";
import { backend } from "../../Workbench/Services/backend";
import DatabasePlayers from "../OpeningExplorer/DatabasePlayers";
import FenBoardPicker from "./FenBoardPicker";
import "./DatabaseSearch.css";

const PAGE_SIZE = 50;

const EMPTY_FILTERS = {
    player: "",
    white: "",
    black: "",
    event: "",
    opening: "",
    eco: "",
    result: "",
    dateFrom: "",
    dateTo: "",
    minElo: "",
    moveSequence: "",
    fen: "",
    pieceFen: "",
    whiteAccuracyMin: "",
    blackAccuracyMin: "",
    determination: "",
    determinationColor: "either",
    minDeterminationCount: "",
};

const DETERMINATIONS = [
    ["brilliant", "Brilliant"],
    ["best", "Best"],
    ["excellent", "Excellent"],
    ["good", "Good"],
    ["inaccuracy", "Inaccuracy"],
    ["miss", "Miss"],
    ["mistake", "Mistake"],
    ["blunder", "Blunder"],
];

function formatCount(value) {
    return Number(value ?? 0).toLocaleString();
}

function formatPct(value) {
    const rounded = Math.round((value ?? 0) * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function gameOpening(game) {
    const eco = String(game.eco ?? "").trim();
    const opening = String(game.openingName ?? "").trim();
    if (eco && opening) return `${eco} ${opening}`;
    return eco || opening;
}

function gameMeta(game) {
    const parts = [];
    if (game.date && !game.date.startsWith("????")) parts.push(game.date);
    if (game.event) parts.push(game.event);
    if (game.whiteElo || game.blackElo) {
        parts.push(
            `${game.whiteElo ?? "?"} / ${game.blackElo ?? "?"}`,
        );
    }
    if (game.whiteAccuracy != null || game.blackAccuracy != null) {
        parts.push(
            `Acc ${game.whiteAccuracy != null ? Number(game.whiteAccuracy).toFixed(1) : "–"} / ${game.blackAccuracy != null ? Number(game.blackAccuracy).toFixed(1) : "–"}`,
        );
    }
    const opening = gameOpening(game);
    if (opening) parts.push(opening);
    return parts.join(" · ");
}

function buildPayload(filters, offset) {
    const payload = {
        limit: PAGE_SIZE,
        offset,
        sortBy: "date",
        sortDesc: true,
    };
    const textFields = [
        ["player", "player"],
        ["white", "white"],
        ["black", "black"],
        ["event", "event"],
        ["opening", "openingName"],
        ["eco", "eco"],
        ["result", "result"],
        ["dateFrom", "dateFrom"],
        ["dateTo", "dateTo"],
        ["moveSequence", "moveSequence"],
        ["fen", "fen"],
        ["pieceFen", "pieceFen"],
    ];
    for (const [key, field] of textFields) {
        const value = String(filters[key] ?? "").trim();
        if (value) payload[field] = value;
    }
    const minElo = String(filters.minElo ?? "").trim();
    if (minElo) {
        const parsed = Number(minElo);
        if (Number.isFinite(parsed) && parsed > 0) {
            payload.minElo = Math.round(parsed);
        }
    }
    const numericField = (key, target, { clamp } = {}) => {
        const raw = String(filters[key] ?? "").trim();
        if (!raw) return;
        let parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;
        if (clamp) parsed = clamp(parsed);
        payload[target] = parsed;
    };
    numericField("whiteAccuracyMin", "whiteAccuracyMin", {
        clamp: (value) => Math.max(0, Math.min(100, value)),
    });
    numericField("blackAccuracyMin", "blackAccuracyMin", {
        clamp: (value) => Math.max(0, Math.min(100, value)),
    });
    const determination = String(filters.determination ?? "").trim();
    if (determination) {
        payload.determination = determination;
        payload.determinationColor = filters.determinationColor || "either";
        const rawCount = String(filters.minDeterminationCount ?? "").trim();
        const count = rawCount ? Number(rawCount) : 1;
        payload.minDeterminationCount = Number.isFinite(count)
            ? Math.max(1, Math.round(count))
            : 1;
    }
    return payload;
}

function SuggestionInput({
    label,
    field,
    value,
    onChange,
    workbench,
    placeholder,
}) {
    const [suggestions, setSuggestions] = useState([]);
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const requestRef = useRef(0);
    const timerRef = useRef(null);

    useEffect(() => {
        const close = (event) => {
            if (wrapRef.current && !wrapRef.current.contains(event.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", close);
        return () => {
            document.removeEventListener("mousedown", close);
            window.clearTimeout(timerRef.current);
        };
    }, []);

    const loadSuggestions = (text, delay = 0) => {
        const requestId = ++requestRef.current;
        window.clearTimeout(timerRef.current);
        const run = async () => {
            const results = await workbench.fieldSuggestions(field, text, 12);
            if (requestId !== requestRef.current) return;
            setSuggestions(Array.isArray(results) ? results : []);
        };
        if (delay > 0) {
            timerRef.current = window.setTimeout(run, delay);
        } else {
            void run();
        }
    };

    return (
        <label className="db-search-field" ref={wrapRef}>
            <span>{label}</span>
            <div className="db-search-suggestion-wrap">
                <input
                    type="text"
                    value={value}
                    placeholder={placeholder}
                    autoComplete="off"
                    onChange={(event) => {
                        onChange(event.target.value);
                        setOpen(true);
                        loadSuggestions(event.target.value, 180);
                    }}
                    onFocus={() => {
                        setOpen(true);
                        loadSuggestions(value);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") setOpen(false);
                    }}
                />
                {open && suggestions.length > 0 && (
                    <div className="db-search-suggestions" role="listbox">
                        {suggestions.map((suggestion) => (
                            <button
                                type="button"
                                key={suggestion}
                                role="option"
                                className="db-search-suggestion"
                                onMouseDown={(event) =>
                                    event.preventDefault()
                                }
                                onClick={() => {
                                    requestRef.current++;
                                    window.clearTimeout(timerRef.current);
                                    onChange(suggestion);
                                    setOpen(false);
                                    setSuggestions([]);
                                }}
                            >
                                {suggestion}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </label>
    );
}

export default function DatabaseSearch({ state, workbench }) {
    const selectedDatabase = state?.selectedDatabase ?? "";
    const databaseRevision = state?.databaseRevision ?? 0;
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [view, setView] = useState("games");
    const [showBoard, setShowBoard] = useState(false);
    const [openMenuId, setOpenMenuId] = useState(null);
    useEffect(() => {
        if (openMenuId === null) return undefined;
        const close = (event) => {
            if (event.target?.closest?.(".db-search-result-menu-wrap")) return;
            setOpenMenuId(null);
        };
        window.addEventListener("mousedown", close);
        return () => window.removeEventListener("mousedown", close);
    }, [openMenuId]);
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [offset, setOffset] = useState(0);
    const [refreshToken, setRefreshToken] = useState(0);
    const [result, setResult] = useState({ games: [], totalCount: 0 });
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        setOffset(0);
    }, [selectedDatabase, databaseRevision]);

    useEffect(() => {
        if (!selectedDatabase) {
            setResult({ games: [], totalCount: 0 });
            setStats(null);
            setError("");
            setLoading(false);
            return undefined;
        }
        let cancelled = false;
        const payload = buildPayload(filters, offset);
        setLoading(true);
        setError("");
        const timer = window.setTimeout(
            async () => {
                // Keep searches batched while the user types.
                try {
                    const [searchResult, searchStats] = await Promise.all([
                        backend.n64SearchGames(payload),
                        backend.n64SearchStats(payload),
                    ]);
                    if (cancelled) return;
                    setResult({
                        games: Array.isArray(searchResult?.games)
                            ? searchResult.games
                            : [],
                        totalCount: Number(searchResult?.totalCount ?? 0),
                    });
                    setStats(searchStats ?? null);
                } catch (err) {
                    if (cancelled) return;
                    setResult({ games: [], totalCount: 0 });
                    setStats(null);
                    setError(err?.message ?? String(err));
                } finally {
                    if (!cancelled) setLoading(false);
                }
            },
            350,
        );
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [filters, offset, selectedDatabase, databaseRevision, refreshToken]);

    const updateFilter = (key, value) => {
        setOffset(0);
        setFilters((prev) => ({ ...prev, [key]: value }));
    };

    const resetFilters = () => {
        setOffset(0);
        setFilters(EMPTY_FILTERS);
        setShowBoard(false);
        setShowAdvancedFilters(false);
    };

    const games = result.games;
    const totalCount = result.totalCount;
    const hasNext = offset + games.length < totalCount;
    const hasPrev = offset > 0;
    const hasActiveFilters = Object.entries(filters).some(
        ([key, value]) =>
            key !== "determinationColor" &&
            String(value ?? "").trim().length > 0,
    );
    const advancedFilterKeys = [
        "white",
        "black",
        "event",
        "eco",
        "minElo",
        "fen",
        "pieceFen",
        "moveSequence",
        "whiteAccuracyMin",
        "blackAccuracyMin",
        "determination",
        "minDeterminationCount",
    ];
    const advancedActiveCount = advancedFilterKeys.filter((key) =>
        String(filters[key] ?? "").trim(),
    ).length;

    return (
        <div className="db-search">
            <div className="db-search-dbrow">
                <select
                    aria-label="Selected database"
                    value={selectedDatabase}
                    onChange={(event) =>
                        workbench.setDefaultDatabase(event.target.value)
                    }
                >
                    <option value="">No database selected</option>
                    {(state?.databases ?? []).map((database) => (
                        <option key={database.name} value={database.name}>
                            {database.name} ({formatCount(database.gameCount)})
                        </option>
                    ))}
                </select>
                <button
                    type="button"
                    title="Manage chess databases"
                    onClick={() => workbench.setDatabaseManagerOpen(true)}
                >
                    Manage
                </button>
            </div>

            {selectedDatabase && (
                <div
                    className="db-search-view-tabs"
                    role="tablist"
                    aria-label="Database view"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={view === "games"}
                        className={`db-search-view-tab ${
                            view === "games" ? "active" : ""
                        }`}
                        onClick={() => setView("games")}
                    >
                        Games
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={view === "players"}
                        className={`db-search-view-tab ${
                            view === "players" ? "active" : ""
                        }`}
                        onClick={() => setView("players")}
                    >
                        Player stats
                    </button>
                </div>
            )}

            {selectedDatabase && view === "games" && (
                <div className="db-search-play-row">
                    <button
                        type="button"
                        title={`Play against ${selectedDatabase}'s most common opening moves; Stockfish takes over out of book`}
                        onClick={() =>
                            workbench.startDatabasePlay({
                                mode: "database",
                                databaseName: selectedDatabase,
                            })
                        }
                    >
                        Play vs database
                    </button>
                    <button
                        type="button"
                        disabled={!filters.player.trim()}
                        title={
                            filters.player.trim()
                                ? `Play against ${filters.player.trim()}'s opening moves from ${selectedDatabase}`
                                : "Enter a player name in the Player filter first"
                        }
                        onClick={() =>
                            workbench.startDatabasePlay({
                                mode: "player",
                                player: filters.player.trim(),
                                databaseName: selectedDatabase,
                            })
                        }
                    >
                        {filters.player.trim()
                            ? `Play vs ${filters.player.trim()}`
                            : "Play vs player"}
                    </button>
                    <button
                        type="button"
                        title="Blindfold Story Teller: hear a random game from this database and answer blindfold quizzes"
                        onClick={() =>
                            workbench.startBlindfoldStory({
                                random: true,
                                databaseName: selectedDatabase,
                            })
                        }
                    >
                        Blindfold story
                    </button>
                </div>
            )}

            {!selectedDatabase ? (
                <div className="db-search-empty">
                    Choose or create a database to query its games directly.
                    <button
                        type="button"
                        className="db-search-primary"
                        onClick={() => workbench.setDatabaseManagerOpen(true)}
                    >
                        Manage Databases
                    </button>
                </div>
            ) : view === "players" ? (
                <DatabasePlayers
                    key={selectedDatabase}
                    workbench={workbench}
                    selectedDatabase={selectedDatabase}
                    databaseRevision={databaseRevision}
                />
            ) : (
                <>
                    <div className="db-search-filters">
                        <SuggestionInput
                            label="Player"
                            field="player"
                            value={filters.player}
                            onChange={(value) => updateFilter("player", value)}
                            workbench={workbench}
                            placeholder="White or black"
                        />
                        <SuggestionInput
                            label="Opening"
                            field="opening"
                            value={filters.opening}
                            onChange={(value) =>
                                updateFilter("opening", value)
                            }
                            workbench={workbench}
                            placeholder="Opening name"
                        />
                        <div className="db-search-pair">
                            <label className="db-search-field">
                                <span>Date from</span>
                                <input
                                    type="text"
                                    value={filters.dateFrom}
                                    placeholder="YYYY.MM.DD"
                                    onChange={(event) =>
                                        updateFilter(
                                            "dateFrom",
                                            event.target.value,
                                        )
                                    }
                                />
                            </label>
                            <label className="db-search-field">
                                <span>Date to</span>
                                <input
                                    type="text"
                                    value={filters.dateTo}
                                    placeholder="YYYY.MM.DD"
                                    onChange={(event) =>
                                        updateFilter(
                                            "dateTo",
                                            event.target.value,
                                        )
                                    }
                                />
                            </label>
                        </div>
                        <div className="db-search-pair">
                            <label className="db-search-field">
                                <span>Result</span>
                                <select
                                    value={filters.result}
                                    onChange={(event) =>
                                        updateFilter(
                                            "result",
                                            event.target.value,
                                        )
                                    }
                                >
                                    <option value="">Any</option>
                                    <option value="1-0">1-0</option>
                                    <option value="0-1">0-1</option>
                                    <option value="1/2-1/2">½-½</option>
                                </select>
                            </label>
                            <label className="db-search-field">
                                <span>Min Elo</span>
                                <input
                                    type="number"
                                    min={0}
                                    value={filters.minElo}
                                    placeholder="Both players"
                                    onChange={(event) =>
                                        updateFilter(
                                            "minElo",
                                            event.target.value,
                                        )
                                    }
                                />
                            </label>
                        </div>

                        <button
                            type="button"
                            className={`db-search-advanced-toggle ${
                                showAdvancedFilters ? "open" : ""
                            }`}
                            aria-expanded={showAdvancedFilters}
                            onClick={() =>
                                setShowAdvancedFilters((open) => !open)
                            }
                        >
                            <span>
                                {showAdvancedFilters ? "▾" : "▸"} Advanced
                                filters
                            </span>
                            {advancedActiveCount > 0 && (
                                <span className="db-search-advanced-count">
                                    {advancedActiveCount} active
                                </span>
                            )}
                        </button>

                        {showAdvancedFilters && (
                            <div className="db-search-advanced">
                                <SuggestionInput
                                    label="White"
                                    field="white"
                                    value={filters.white}
                                    onChange={(value) =>
                                        updateFilter("white", value)
                                    }
                                    workbench={workbench}
                                    placeholder="White name"
                                />
                                <SuggestionInput
                                    label="Black"
                                    field="black"
                                    value={filters.black}
                                    onChange={(value) =>
                                        updateFilter("black", value)
                                    }
                                    workbench={workbench}
                                    placeholder="Black name"
                                />
                                <SuggestionInput
                                    label="Event"
                                    field="event"
                                    value={filters.event}
                                    onChange={(value) =>
                                        updateFilter("event", value)
                                    }
                                    workbench={workbench}
                                    placeholder="Event name"
                                />
                                <SuggestionInput
                                    label="ECO"
                                    field="eco"
                                    value={filters.eco}
                                    onChange={(value) =>
                                        updateFilter("eco", value)
                                    }
                                    workbench={workbench}
                                    placeholder="e.g. B12"
                                />
                                <label className="db-search-field">
                                    <span>FEN (exact position)</span>
                                    <input
                                        type="text"
                                        value={filters.fen}
                                        placeholder="rnbqkbnr/… w KQkq - 0 1"
                                        onChange={(event) =>
                                            updateFilter(
                                                "fen",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </label>
                                <label className="db-search-field">
                                    <span>Move sequence</span>
                                    <input
                                        type="text"
                                        value={filters.moveSequence}
                                        placeholder="1.e4 c6 2.d4 d5"
                                        onChange={(event) =>
                                            updateFilter(
                                                "moveSequence",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </label>
                                <div className="db-search-pair">
                                    <label className="db-search-field">
                                        <span>White accuracy ≥</span>
                                        <input
                                            type="number"
                                            min={0}
                                            max={100}
                                            step={0.1}
                                            value={filters.whiteAccuracyMin}
                                            placeholder="0–100"
                                            onChange={(event) =>
                                                updateFilter(
                                                    "whiteAccuracyMin",
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                    <label className="db-search-field">
                                        <span>Black accuracy ≥</span>
                                        <input
                                            type="number"
                                            min={0}
                                            max={100}
                                            step={0.1}
                                            value={filters.blackAccuracyMin}
                                            placeholder="0–100"
                                            onChange={(event) =>
                                                updateFilter(
                                                    "blackAccuracyMin",
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                </div>
                                <div className="db-search-triple">
                                    <label className="db-search-field">
                                        <span>Move determination</span>
                                        <select
                                            value={filters.determination}
                                            onChange={(event) =>
                                                updateFilter(
                                                    "determination",
                                                    event.target.value,
                                                )
                                            }
                                        >
                                            <option value="">Any</option>
                                            {DETERMINATIONS.map(
                                                ([value, label]) => (
                                                    <option
                                                        key={value}
                                                        value={value}
                                                    >
                                                        {label}
                                                    </option>
                                                ),
                                            )}
                                        </select>
                                    </label>
                                    <label className="db-search-field">
                                        <span>Count ≥</span>
                                        <input
                                            type="number"
                                            min={1}
                                            step={1}
                                            value={
                                                filters.minDeterminationCount
                                            }
                                            placeholder="1"
                                            disabled={!filters.determination}
                                            onChange={(event) =>
                                                updateFilter(
                                                    "minDeterminationCount",
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                    <label className="db-search-field">
                                        <span>For</span>
                                        <select
                                            value={filters.determinationColor}
                                            disabled={!filters.determination}
                                            onChange={(event) =>
                                                updateFilter(
                                                    "determinationColor",
                                                    event.target.value,
                                                )
                                            }
                                        >
                                            <option value="either">Either</option>
                                            <option value="white">White</option>
                                            <option value="black">Black</option>
                                        </select>
                                    </label>
                                </div>

                                <div className="db-search-board-toggle">
                                    <button
                                        type="button"
                                        className={
                                            showBoard ? "active" : ""
                                        }
                                        onClick={() =>
                                            setShowBoard((open) => !open)
                                        }
                                    >
                                        {showBoard
                                            ? "Hide visual board"
                                            : "Visual FEN board"}
                                    </button>
                                    {filters.pieceFen && (
                                        <button
                                            type="button"
                                            className="db-search-clear-board"
                                            title="Clear visual board filter"
                                            onClick={() =>
                                                updateFilter("pieceFen", "")
                                            }
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                                {showBoard && (
                                    <div className="db-search-board-panel">
                                        <p>
                                            Click a piece, then click squares to
                                            place it. Right-click a square to
                                            erase. Matches piece placement
                                            regardless of side to move or
                                            castling rights.
                                        </p>
                                        <FenBoardPicker
                                            value={
                                                filters.pieceFen ||
                                                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"
                                            }
                                            onChange={(placement) =>
                                                updateFilter(
                                                    "pieceFen",
                                                    placement,
                                                )
                                            }
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="db-search-actions">
                            <button
                                type="button"
                                className="db-search-primary"
                                onClick={() => {
                                    setOffset(0);
                                    setRefreshToken((value) => value + 1);
                                }}
                            >
                                Search
                            </button>
                            <button
                                type="button"
                                disabled={!hasActiveFilters}
                                onClick={resetFilters}
                            >
                                Reset
                            </button>
                        </div>
                    </div>

                    <div className="db-search-summary">
                        {loading && games.length === 0 ? (
                            <span>Searching database…</span>
                        ) : error ? (
                            <span className="db-search-error">{error}</span>
                        ) : (
                            <>
                                <span>
                                    {formatCount(totalCount)} game
                                    {totalCount === 1 ? "" : "s"}
                                </span>
                                {stats && totalCount > 0 && (
                                    <span className="db-search-stats">
                                        W {formatPct(stats.whiteWinPct)}% · D{" "}
                                        {formatPct(stats.drawPct)}% · L{" "}
                                        {formatPct(stats.blackWinPct)}%
                                    </span>
                                )}
                            </>
                        )}
                    </div>

                    <div className="db-search-results">
                        {!loading &&
                            !error &&
                            games.length === 0 && (
                                <div className="db-search-empty">
                                    No games match these filters.
                                </div>
                            )}
                        {games.map((game) => (
                            <div
                                key={game.id}
                                className="db-search-result"
                                data-game-preview-id={game.id}
                            >
                                <button
                                    type="button"
                                    className="db-search-result-main"
                                    title="Open this game in an analysis tab"
                                    onClick={() =>
                                        workbench.openDatabaseGame(game.id)
                                    }
                                >
                                    <span className="db-search-result-players">
                                        <span>{game.white || "Unknown"}</span>
                                        <span className="db-search-vs">vs</span>
                                        <span>{game.black || "Unknown"}</span>
                                        <span className="db-search-result-score">
                                            {game.result || "*"}
                                        </span>
                                        {game.analysisDepth > 0 && (
                                            <span
                                                className="db-search-reviewed"
                                                title={`Reviewed (depth ${game.analysisDepth})`}
                                            >
                                                ✓ Reviewed
                                            </span>
                                        )}
                                    </span>
                                    <span className="db-search-result-meta">
                                        {gameMeta(game) || "No metadata"}
                                    </span>
                                </button>
                                <div className="db-search-result-menu-wrap">
                                    <button
                                        type="button"
                                        className="db-search-result-menu-button"
                                        aria-label="Game actions"
                                        aria-expanded={openMenuId === game.id}
                                        title="More actions"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            setOpenMenuId((current) =>
                                                current === game.id
                                                    ? null
                                                    : game.id,
                                            );
                                        }}
                                    >
                                        ⋮
                                    </button>
                                    {openMenuId === game.id && (
                                        <div className="db-search-result-menu" role="menu">
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                    setOpenMenuId(null);
                                                    workbench.openDatabaseGame(
                                                        game.id,
                                                    );
                                                }}
                                            >
                                                Open in Analysis
                                            </button>
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                    setOpenMenuId(null);
                                                    workbench.playDatabaseLine(
                                                        game.id,
                                                    );
                                                }}
                                            >
                                                Play line
                                            </button>
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                    setOpenMenuId(null);
                                                    workbench.startBlindfoldStory({
                                                        gameId: game.id,
                                                        databaseName:
                                                            selectedDatabase,
                                                    });
                                                }}
                                            >
                                                Blindfold story
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>

                    {(hasPrev || hasNext) && (
                        <div className="db-search-pager">
                            <button
                                type="button"
                                disabled={!hasPrev}
                                onClick={() =>
                                    setOffset((current) =>
                                        Math.max(0, current - PAGE_SIZE),
                                    )
                                }
                            >
                                ‹ Prev
                            </button>
                            <span>
                                {offset + 1}–
                                {Math.min(totalCount, offset + games.length)} of{" "}
                                {formatCount(totalCount)}
                            </span>
                            <button
                                type="button"
                                disabled={!hasNext}
                                onClick={() =>
                                    setOffset((current) => current + PAGE_SIZE)
                                }
                            >
                                Next ›
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

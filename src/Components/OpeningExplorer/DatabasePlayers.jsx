import { useEffect, useMemo, useState } from "react";
import { backend } from "../../Workbench/Services/backend";
import PlayerProfileDetail, {
    formatPct,
    scoreLine,
} from "../PlayerStats/PlayerProfileDetail";
import "../PlayerStats/PlayerStats.css";
import "./DatabasePlayers.css";

function formatCount(value) {
    return Number(value ?? 0).toLocaleString();
}

function normalizeName(value) {
    return String(value ?? "")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
}

function normalizeResult(value) {
    const raw = String(value ?? "").trim();
    if (raw === "1-0") return "1-0";
    if (raw === "0-1") return "0-1";
    if (
        raw === "1/2-1/2" ||
        raw === "½-½" ||
        raw === "0.5-0.5" ||
        raw === "1/2"
    ) {
        return "1/2-1/2";
    }
    return "*";
}

function outcomeForColor(result, color) {
    if (result === "1-0") return color === "w" ? "win" : "loss";
    if (result === "0-1") return color === "w" ? "loss" : "win";
    if (result === "1/2-1/2") return "draw";
    return null;
}

function openingLabel(game) {
    const eco = String(game.eco ?? "").trim().toUpperCase();
    const opening = String(game.openingName ?? "").trim();
    if (eco && opening) return `${eco} ${opening}`;
    return eco || opening || "Unclassified";
}

export default function DatabasePlayers({
    workbench,
    selectedDatabase,
    databaseRevision,
}) {
    const [query, setQuery] = useState("");
    const [players, setPlayers] = useState([]);
    const [playersLoading, setPlayersLoading] = useState(false);
    const [playersError, setPlayersError] = useState("");
    const [selectedName, setSelectedName] = useState("");
    const [profile, setProfile] = useState(null);
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState("");

    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(
            async () => {
                setPlayersLoading(true);
                setPlayersError("");
                try {
                    const result = await backend.n64ListPlayers(
                        query.trim(),
                        80,
                    );
                    if (cancelled) return;
                    const list = Array.isArray(result) ? result : [];
                    setPlayers(list);
                    if (list.length > 0) {
                        setSelectedName((current) => current || list[0].name);
                    }
                } catch (err) {
                    if (cancelled) return;
                    setPlayers([]);
                    setPlayersError(err?.message ?? String(err));
                } finally {
                    if (!cancelled) setPlayersLoading(false);
                }
            },
            query.trim() ? 180 : 0,
        );
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [query, selectedDatabase, databaseRevision]);

    useEffect(() => {
        if (!selectedName) {
            setProfile(null);
            setProfileError("");
            setProfileLoading(false);
            return undefined;
        }
        let cancelled = false;
        setProfile(null);
        setProfileLoading(true);
        setProfileError("");
        backend
            .n64PlayerProfile(selectedName)
            .then((result) => {
                if (cancelled) return;
                setProfile(result ?? null);
                setProfileLoading(false);
            })
            .catch((err) => {
                if (cancelled) return;
                setProfile(null);
                setProfileError(err?.message ?? String(err));
                setProfileLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [selectedName, selectedDatabase, databaseRevision]);

    const player = useMemo(() => {
        if (!profile) return null;
        return {
            ...profile,
            id: normalizeName(profile.name),
            title: "",
            elo: profile.maxElo ?? 0,
            scorePercent: profile.scorePct ?? 0,
        };
    }, [profile]);

    const games = useMemo(() => {
        if (!player || !profile) return [];
        return (profile.gameList ?? []).map((game) => {
            const result = normalizeResult(game.result);
            const whiteName = game.white?.trim() || "Unknown";
            const blackName = game.black?.trim() || "Unknown";
            return {
                id: game.id,
                whiteName,
                blackName,
                whiteKey: normalizeName(whiteName),
                blackKey: normalizeName(blackName),
                whiteOutcome: outcomeForColor(result, "w"),
                blackOutcome: outcomeForColor(result, "b"),
                result,
                openingLabel: openingLabel(game),
                event: game.event ?? "",
                date: game.date ?? "",
                sourceName: selectedDatabase,
            };
        });
    }, [player, profile, selectedDatabase]);

    return (
        <div className="db-players">
            <section className="stats-section db-players-search-section">
                <div className="stats-section-head">
                    <div>
                        <h4>Players</h4>
                        <span className="db-players-hint">
                            {query.trim()
                                ? `${formatCount(players.length)} matching player${
                                      players.length === 1 ? "" : "s"
                                  }`
                                : "Top players by games in this database"}
                        </span>
                    </div>
                    <input
                        type="search"
                        className="stats-search db-players-search"
                        placeholder="Search players…"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        aria-label="Search players in selected database"
                    />
                </div>

                {playersError && (
                    <div className="db-explorer-error" role="alert">
                        {playersError}
                    </div>
                )}

                <div className="stats-player-list db-player-list">
                    {playersLoading && players.length === 0 ? (
                        <div className="stats-muted db-player-empty">
                            Searching players…
                        </div>
                    ) : players.length === 0 ? (
                        <div className="stats-muted db-player-empty">
                            {query.trim()
                                ? `No players match “${query.trim()}”.`
                                : "No named players found in this database."}
                        </div>
                    ) : (
                        players.map((entry) => (
                            <button
                                type="button"
                                key={entry.name}
                                className={`stats-player-row ${
                                    selectedName === entry.name ? "active" : ""
                                }`}
                                onClick={() => setSelectedName(entry.name)}
                            >
                                <span className="stats-player-identity">
                                    <span className="stats-player-name">
                                        {entry.name}
                                    </span>
                                    {entry.maxElo > 0 && (
                                        <span className="stats-player-elo">
                                            {entry.maxElo}
                                        </span>
                                    )}
                                </span>
                                <span className="stats-player-record">
                                    <span>{formatCount(entry.games)}g</span>
                                    <span>{scoreLine(entry)}</span>
                                    <span>{formatPct(entry.scorePct)}%</span>
                                </span>
                            </button>
                        ))
                    )}
                </div>
            </section>

            {profileError && (
                <div className="db-explorer-error" role="alert">
                    {profileError}
                </div>
            )}

            {profileLoading && !profile && (
                <div className="db-explorer-note">Loading player stats…</div>
            )}

            {player && (
                <div className="db-player-profile">
                    <PlayerProfileDetail
                        key={player.id}
                        player={player}
                        games={games}
                        onOpenGame={(game) =>
                            workbench?.openDatabaseGame(game.id)
                        }
                        gameFilterPlaceholder="Filter games…"
                        enableHoverPreview
                        previewResetKey={`${selectedDatabase}:${databaseRevision}`}
                    />
                </div>
            )}
        </div>
    );
}

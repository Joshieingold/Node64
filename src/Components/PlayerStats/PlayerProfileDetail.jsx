import { useEffect, useMemo, useState } from "react";
import {
    GameHoverPreview,
    useGameHoverPreview,
} from "../GamePreview/GameHoverPreview";

export function formatPct(value) {
    const rounded = Math.round((value ?? 0) * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

export function formatScore(score) {
    const value = Number(score ?? 0);
    if (Number.isInteger(value)) return `${value}`;
    return value.toFixed(1);
}

export function scoreLine(bucket) {
    return `${bucket?.wins ?? 0}W ${bucket?.draws ?? 0}D ${bucket?.losses ?? 0}L`;
}

export function resultClassForPlayer(game, _playerId, key) {
    const outcome = key === "white" ? game.whiteOutcome : game.blackOutcome;
    if (outcome === "win") return "win";
    if (outcome === "loss") return "loss";
    if (outcome === "draw") return "draw";
    return "unfinished";
}

export default function PlayerProfileDetail({
    player,
    games,
    onOpenGame,
    gameFilterPlaceholder = "Filter games…",
    enableHoverPreview = false,
    previewResetKey = "",
}) {
    const [gameFilter, setGameFilter] = useState("");
    const gameHover = useGameHoverPreview({
        enabled: enableHoverPreview,
        resetKey: previewResetKey,
    });

    useEffect(() => {
        setGameFilter("");
    }, [player.id]);

    const filteredGames = useMemo(() => {
        const term = gameFilter.trim().toLowerCase();
        if (!term) return games;
        return games.filter((game) => {
            const haystack = [
                game.whiteName,
                game.blackName,
                game.openingLabel,
                game.event,
                game.date,
                game.result,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return haystack.includes(term);
        });
    }, [games, gameFilter]);

    return (
        <section className="stats-section stats-player-detail">
            <div className="stats-player-heading">
                <div>
                    <h4>
                        {player.title ? `${player.title} ` : ""}
                        {player.name}
                    </h4>
                    <div className="stats-player-sub">
                        {player.elo > 0 ? `Elo ${player.elo} · ` : ""}
                        {player.games} games · {scoreLine(player)} ·{" "}
                        {formatScore(player.score)} pts (
                        {formatPct(player.scorePercent)}%)
                    </div>
                </div>
            </div>

            <div className="stats-color-grid">
                <div className="stats-color-card">
                    <span className="stats-color-title">As White</span>
                    <span>
                        {player.white?.games ?? 0}g ·{" "}
                        {scoreLine(player.white)}
                    </span>
                    <span className="stats-muted">
                        {formatPct(player.white?.scorePercent)}%
                    </span>
                </div>
                <div className="stats-color-card">
                    <span className="stats-color-title">As Black</span>
                    <span>
                        {player.black?.games ?? 0}g ·{" "}
                        {scoreLine(player.black)}
                    </span>
                    <span className="stats-muted">
                        {formatPct(player.black?.scorePercent)}%
                    </span>
                </div>
            </div>

            <div className="stats-subsection">
                <h5>Openings played</h5>
                {player.openings.length === 0 ? (
                    <div className="stats-muted">No openings recorded</div>
                ) : (
                    <div className="stats-list stats-scroll-list">
                        {player.openings.map((opening) => (
                            <div
                                key={opening.key}
                                className="stats-opening-row"
                                title={opening.label}
                            >
                                <span className="stats-opening-name">
                                    {opening.label}
                                </span>
                                <span className="stats-opening-meta">
                                    {opening.games}g · {scoreLine(opening)} ·{" "}
                                    {formatPct(opening.scorePercent)}%
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {player.opponents.length > 0 && (
                <div className="stats-subsection">
                    <h5>Opponents</h5>
                    <div className="stats-list stats-scroll-list">
                        {player.opponents.map((opponent) => (
                            <div
                                key={opponent.id}
                                className="stats-opening-row"
                                title={opponent.name}
                            >
                                <span className="stats-opening-name">
                                    {opponent.name}
                                </span>
                                <span className="stats-opening-meta">
                                    {opponent.games}g · {scoreLine(opponent)}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="stats-subsection">
                <div className="stats-subsection-head">
                    <h5>
                        Games of {player.name} ({games.length})
                    </h5>
                    <input
                        type="search"
                        className="stats-search stats-game-search"
                        placeholder={gameFilterPlaceholder}
                        value={gameFilter}
                        onChange={(event) => setGameFilter(event.target.value)}
                        aria-label={`Filter games of ${player.name}`}
                    />
                </div>
                {filteredGames.length === 0 ? (
                    <div className="stats-muted">No games match this filter</div>
                ) : (
                    <div
                        className="stats-game-list"
                        {...(enableHoverPreview
                            ? gameHover.containerProps
                            : {})}
                    >
                        {filteredGames.map((game) => {
                            const playerIsWhite =
                                game.whiteKey === player.id;
                            return (
                                <button
                                    type="button"
                                    key={game.id}
                                    className="stats-game-row"
                                    data-game-preview-id={
                                        enableHoverPreview
                                            ? game.id
                                            : undefined
                                    }
                                    onClick={() => onOpenGame(game)}
                                    title={`${game.whiteName} vs ${game.blackName}`}
                                >
                                    <span className="stats-game-players">
                                        <span
                                            className={
                                                playerIsWhite
                                                    ? "stats-game-self"
                                                    : ""
                                            }
                                        >
                                            {game.whiteName}
                                        </span>
                                        <span
                                            className={`stats-game-result ${resultClassForPlayer(
                                                game,
                                                player.id,
                                                playerIsWhite
                                                    ? "white"
                                                    : "black",
                                            )}`}
                                        >
                                            {game.result}
                                        </span>
                                        <span
                                            className={
                                                !playerIsWhite
                                                    ? "stats-game-self"
                                                    : ""
                                            }
                                        >
                                            {game.blackName}
                                        </span>
                                    </span>
                                    <span className="stats-game-meta">
                                        {game.openingLabel}
                                        {game.event
                                            ? ` · ${game.event}`
                                            : ""}
                                        {game.date ? ` · ${game.date}` : ""}
                                    </span>
                                    <span className="stats-game-source">
                                        {playerIsWhite ? "White" : "Black"}
                                        {game.sourceName
                                            ? ` · ${game.sourceName}`
                                            : ""}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
            <GameHoverPreview
                preview={gameHover.preview}
                cardRef={gameHover.previewRef}
            />
        </section>
    );
}

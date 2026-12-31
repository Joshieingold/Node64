import "./PlayerShowcase.css";

function cleanTitle(title) {
    const value = String(title ?? "").trim();
    if (!value || value === "?" || value.toLowerCase() === "none") return "";
    return value;
}

export default function PlayerShowcase({
    name = "",
    elo = "",
    title = "",
    color = "white",
    active = false,
    onEdit,
}) {
    const isBlack = color === "black";
    const fallbackName = isBlack ? "Black" : "White";
    const cleanName = String(name ?? "").trim();
    const displayName =
        !cleanName || cleanName === "?" || cleanName === "Unknown"
            ? fallbackName
            : cleanName;
    const rawElo = String(elo ?? "").trim();
    const displayElo =
        !rawElo ||
        rawElo === "?" ||
        rawElo === "??" ||
        rawElo.toLowerCase() === "unrated"
            ? "Unrated"
            : rawElo;
    const displayTitle = cleanTitle(title);
    const colorLabel = isBlack ? "Black" : "White";

    return (
        <div
            className={`player-showcase ${color}${active ? " active" : ""}`}
        >
            <div className="player-main">
                <span
                    className={`player-swatch ${color}`}
                    aria-hidden="true"
                />
                <div className="player-text">
                    <div className="player-name-row">
                        {displayTitle && (
                            <span
                                className="player-title"
                                title={`Title: ${displayTitle}`}
                            >
                                {displayTitle}
                            </span>
                        )}
                        <span className="player-name" title={displayName}>
                            {displayName}
                        </span>
                    </div>
                    <div className="player-subline">
                        <span>{colorLabel}</span>
                        {active && (
                            <span className="player-turn-indicator">
                                <span className="player-turn-dot" />
                                To move
                            </span>
                        )}
                    </div>
                </div>
            </div>
            <div className="player-right">
                <span className="player-rating">
                    {displayElo === "Unrated" ? (
                        "Unrated"
                    ) : (
                        <>
                            <span className="player-rating-label">Elo</span>
                            {displayElo}
                        </>
                    )}
                </span>
                {onEdit && (
                    <button
                        type="button"
                        className="player-edit-button"
                        title="Edit player and game information"
                        aria-label={`Edit ${displayName} information`}
                        onClick={onEdit}
                    >
                        ✎
                    </button>
                )}
            </div>
        </div>
    );
}

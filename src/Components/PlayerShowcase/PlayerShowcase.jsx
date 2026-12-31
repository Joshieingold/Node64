import "./PlayerShowcase.css";
import {
    getPieceSrc,
    useBoardPreferences,
} from "../ChessBoard/boardPreferences";

const PIECE_NAMES = {
    p: "pawn",
    n: "knight",
    b: "bishop",
    r: "rook",
    q: "queen",
    k: "king",
};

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
    materialPieces = [],
    materialScore = 0,
}) {
    const { preferences } = useBoardPreferences();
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
    const pieces = materialPieces ?? [];
    const advantage = Number(materialScore) || 0;
    const materialLabel =
        pieces.length > 0 || advantage > 0
            ? `${colorLabel} material: ${
                  pieces.length > 0
                      ? pieces
                            .map(
                                (piece) =>
                                    PIECE_NAMES[piece.type] ?? piece.type,
                            )
                            .join(", ")
                      : "even"
              }${advantage > 0 ? ` (+${advantage})` : ""}`
            : "";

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
                {(pieces.length > 0 || advantage > 0) && (
                    <div
                        className="player-material"
                        title={materialLabel}
                        aria-label={materialLabel}
                    >
                        {pieces.length > 0 && (
                            <div className="player-material-pieces">
                                {pieces.map((piece, index) => (
                                    <img
                                        key={`${piece.color}${piece.type}-${index}`}
                                        className="player-material-piece"
                                        src={getPieceSrc(
                                            piece,
                                            preferences.pieceSet,
                                        )}
                                        alt=""
                                        draggable={false}
                                    />
                                ))}
                            </div>
                        )}
                        {advantage > 0 && (
                            <span className="player-material-score">
                                +{advantage}
                            </span>
                        )}
                    </div>
                )}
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

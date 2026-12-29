import "./MaterialDock.css";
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
};

function pieceLabel(piece) {
    return `${piece.color === "w" ? "White" : "Black"} extra ${PIECE_NAMES[piece.type] ?? piece.type}`;
}

export default function MaterialDock({ material }) {
    const { preferences } = useBoardPreferences();
    if (!material) return null;

    const { white = [], black = [], score = 0 } = material;
    const pieces = [...white, ...black];
    const label =
        score > 0
            ? `White is ahead by ${score}`
            : score < 0
              ? `Black is ahead by ${-score}`
              : "Material is equal";
    const scoreText = score > 0 ? `+${score}` : `${score}`;
    const sideClass =
        score > 0
            ? "white-advantage"
            : score < 0
              ? "black-advantage"
              : "even";

    return (
        <div
            className={`material-dock ${sideClass}`}
            title={label}
            aria-label={label}
        >
            <span className="material-dock-label">Material</span>
            <div className="material-dock-pieces">
                {pieces.length === 0 ? (
                    <span className="material-dock-even">Equal material</span>
                ) : (
                    pieces.map((piece, index) => (
                        <img
                            key={`${piece.color}${piece.type}-${index}`}
                            className="material-piece"
                            src={getPieceSrc(piece, preferences.pieceSet)}
                            alt={pieceLabel(piece)}
                            title={pieceLabel(piece)}
                            draggable={false}
                        />
                    ))
                )}
            </div>
            <span className={`material-dock-score ${sideClass}`}>
                {scoreText}
            </span>
        </div>
    );
}

import "./PieceLayer.css";
import { transformXY, squareToXY } from "../LayerFunctions";
import { getPieceSrc } from "../../boardPreferences";

export default function PieceLayer({ squares, drag, flipped, pieceSet, blindfold }) {
    if (blindfold) return <div className="piece-layer" />;

    const pieces = [];
    const hiding =
        drag && drag.isDraggablePiece && drag.moved
            ? squareToXY(drag.square)
            : null;

    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const piece = squares[y * 8 + x];
            if (!piece) continue;
            if (hiding && hiding.x === x && hiding.y === y) continue;
            const t = transformXY(x, y, flipped);
            pieces.push(
                <img
                    key={`${piece.color}${piece.type}-${x}-${y}`}
                    className="piece"
                    src={getPieceSrc(piece, pieceSet)}
                    draggable={false}
                    style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                />,
            );
        }
    }
    return <div className="piece-layer">{pieces}</div>;
}

import { squareToXY, transformXY } from "../LayerFunctions";
import { ANNOTATION_SYMBOLS } from "../../../../Documents/Utils/AnnotationHelpers";
import "./LastMoveLayer.css";

export default function LastMoveLayer({ lastMove, moveAnnotation, flipped }) {
    const move = moveAnnotation ?? lastMove;
    if (!move) return null;
    const tone = moveAnnotation
        ? moveAnnotation.classification || moveAnnotation.tone
        : null;
    const symbol = tone ? ANNOTATION_SYMBOLS[tone] ?? "●" : null;
    return (
        <div className="last-move-layer">
            {[move.from, move.to].map((square) => {
                if (!square) return null;
                const { x, y } = squareToXY(square);
                const t = transformXY(x, y, flipped);
                return (
                    <div
                        key={`lastmove-${square}`}
                        className={`last-move-square ${tone ? `move-annotation ${tone}` : ""}`}
                        style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                    />
                );
            })}
            {symbol && move.to && (
                <div
                    className={`move-classification-badge ${tone}`}
                    title={moveAnnotation?.classificationLabel ?? tone}
                    style={{
                        left: `${transformXY(
                            squareToXY(move.to).x,
                            squareToXY(move.to).y,
                            flipped,
                        ).x * 12.5}%`,
                        top: `${transformXY(
                            squareToXY(move.to).x,
                            squareToXY(move.to).y,
                            flipped,
                        ).y * 12.5}%`,
                    }}
                >
                    <span>{symbol}</span>
                </div>
            )}
        </div>
    );
}

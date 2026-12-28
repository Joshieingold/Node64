import { squareToXY, transformXY } from "../LayerFunctions";
import "./LastMoveLayer.css";

export default function LastMoveLayer({ lastMove, flipped }) {
    if (!lastMove) return null;
    return (
        <div className="last-move-layer">
            {[lastMove.from, lastMove.to].map((square) => {
                const { x, y } = squareToXY(square);
                const t = transformXY(x, y, flipped);
                return (
                    <div
                        key={`lastmove-${square}`}
                        className="last-move-square"
                        style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                    />
                );
            })}
        </div>
    );
}

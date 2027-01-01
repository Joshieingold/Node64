import "./HighlightLayer.css";
import { transformXY } from "../LayerFunctions";

export default function HighlightLayer({ board, flipped, dragHoverSquare }) {
    const highlights = [];
    const marked = new Map(
        (board.highlights ?? []).map((highlight) => [
            highlight.square,
            highlight.color ?? "G",
        ]),
    );
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const square = "abcdefgh"[x] + (8 - y);
            const t = transformXY(x, y, flipped);
            if (marked.has(square)) {
                const color = marked.get(square);
                highlights.push(
                    <div
                        key={`highlight-${square}`}
                        className={`square-highlight ${String(color).toLowerCase()}`}
                        style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                    />,
                );
            }
            if (board.selectedSquare === square) {
                highlights.push(
                    <div
                        key={`selected-${square}`}
                        className="selected-square"
                        style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                    />,
                );
            }
            if (board.legalMoves.includes(square)) {
                const piece = board.squares[y * 8 + x];
                const hovered = square === dragHoverSquare;
                highlights.push(
                    <div
                        key={`legal-${square}`}
                        className={`${piece ? "legal-capture" : "legal-move"}${
                            hovered ? " legal-hover" : ""
                        }`}
                        style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                    />,
                );
            }
            if (square === board.checkedKingSquare) {
                highlights.push(
                    <div
                        key={`check-${square}`}
                        className="check-square"
                        style={{ left: `${t.x * 12.5}%`, top: `${t.y * 12.5}%` }}
                    />,
                );
            }
        }
    }
    return <div className="highlight-layer">{highlights}</div>;
}

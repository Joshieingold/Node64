import { useLayoutEffect, useState } from "react";
import "./PieceLayer.css";
import { transformXY, squareToXY } from "../LayerFunctions";
import { getPieceSrc } from "../../boardPreferences";

const ANIMATION_DURATION = 220;

export default function PieceLayer({
    squares,
    drag,
    flipped,
    pieceSet,
    blindfold,
    animation,
}) {
    const [activeAnimation, setActiveAnimation] = useState(null);

    useLayoutEffect(() => {
        if (blindfold || !animation || !animation.moves?.length) {
            setActiveAnimation(null);
            return;
        }
        setActiveAnimation({
            id: animation.id,
            moves: animation.moves.map((move) => ({ ...move })),
        });
        const timer = setTimeout(() => {
            setActiveAnimation((current) =>
                current?.id === animation.id ? null : current,
            );
        }, ANIMATION_DURATION + 40);
        return () => clearTimeout(timer);
    }, [animation?.id, blindfold]);

    if (blindfold) return <div className="piece-layer" />;

    const pieces = [];
    const animatingSquares = new Set(
        (activeAnimation?.moves ?? []).map((move) => move.to),
    );
    const hiding =
        drag && drag.isDraggablePiece && drag.moved
            ? squareToXY(drag.square)
            : null;

    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const piece = squares[y * 8 + x];
            if (!piece) continue;
            if (animatingSquares.has(piece.square)) continue;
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

    const animatedPieces = (activeAnimation?.moves ?? []).map((move, index) => {
        const from = squareToXY(move.from);
        const to = squareToXY(move.to);
        const fromT = transformXY(from.x, from.y, flipped);
        const toT = transformXY(to.x, to.y, flipped);
        return (
            <img
                key={`animation-${activeAnimation.id}-${index}`}
                className="piece piece-animating"
                src={getPieceSrc({ color: move.color, type: move.piece }, pieceSet)}
                draggable={false}
                style={{
                    left: `${toT.x * 12.5}%`,
                    top: `${toT.y * 12.5}%`,
                    "--dx": fromT.x - toT.x,
                    "--dy": fromT.y - toT.y,
                }}
            />
        );
    });

    return (
        <div className="piece-layer">
            {pieces}
            {animatedPieces}
        </div>
    );
}

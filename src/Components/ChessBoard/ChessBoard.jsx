import { useEffect, useRef, useState } from "react";
import "./ChessBoard.css";
import Frame from "./Layers/Frame/Frame";
import SquareLayer from "./Layers/SquareLayer/SquareLayer";
import LastMoveLayer from "./Layers/LastMoveLayer/LastMoveLayer";
import HighlightLayer from "./Layers/HighlightLayer/HighlightLayer";
import PieceLayer from "./Layers/PieceLayer/PieceLayer";
import InputLayer from "./Layers/InputLayer/InputLayer";
import DragGhostLayer from "./Layers/DragGhostLayer/DragGhostLayer";
import ArrowLayer from "./Layers/ArrowLayer/ArrowLayer";
import { useBoardPreferences } from "./boardPreferences";

function squareFromPointer(e, rect, isFlipped) {
    let x = Math.floor((e.clientX - rect.left) / (rect.width / 8));
    let y = Math.floor((e.clientY - rect.top) / (rect.height / 8));
    x = Math.max(0, Math.min(7, x));
    y = Math.max(0, Math.min(7, y));
    if (isFlipped) {
        x = 7 - x;
        y = 7 - y;
    }
    return "abcdefgh"[x] + (8 - y);
}

function colorFromModifiers(e) {
    if (e.shiftKey) return "R";
    if (e.altKey) return "B";
    if (e.ctrlKey || e.metaKey) return "Y";
    return "G";
}

/**
 * Pure presentational chess board. Receives a plain `board` view-model and
 * reports user intent through callbacks; it has no knowledge of documents,
 * chess rules, or keyboard shortcuts.
 */
export default function ChessBoardView({
    board,
    onSquareClick = () => {},
    onSelectSquare = () => {},
    onMove = () => {},
    onToggleArrow = () => {},
    onClearArrows = () => {},
    width = 40,
    pieceSet,
    lightSquare,
    darkSquare,
}) {
    const [drag, setDrag] = useState(null);
    const [arrowDrag, setArrowDrag] = useState(null);
    const boardRef = useRef(null);
    const { preferences } = useBoardPreferences();
    const activePieceSet = pieceSet ?? preferences.pieceSet;
    const activeLightSquare = lightSquare ?? preferences.lightSquare;
    const activeDarkSquare = darkSquare ?? preferences.darkSquare;
    const flipped = board.flipped;

    useEffect(() => {
        if (!drag) return;
        const handlePointerMove = (e) => {
            setDrag((d) => {
                if (!d) return d;
                const dx = e.clientX - d.startX;
                const dy = e.clientY - d.startY;
                const moved = d.moved || Math.hypot(dx, dy) > 4;
                return { ...d, x: e.clientX, y: e.clientY, moved };
            });
        };
        const handlePointerUp = (e) => {
            const targetSquare = squareFromPointer(e, drag.rect, flipped);
            if (drag.isDraggablePiece && drag.moved) {
                onMove(drag.square, targetSquare);
            } else {
                onSquareClick(targetSquare);
            }
            setDrag(null);
        };
        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
        };
    }, [drag, flipped, onMove, onSquareClick]);

    useEffect(() => {
        const el = boardRef.current;
        if (!el) return;
        const handleContextMenu = (e) => e.preventDefault();
        const handlePointerDown = (e) => {
            if (e.button !== 2) return;
            e.preventDefault();
            const rect = el.getBoundingClientRect();
            setArrowDrag({
                rect,
                fromSquare: squareFromPointer(e, rect, flipped),
                startX: e.clientX,
                startY: e.clientY,
                x: e.clientX,
                y: e.clientY,
                color: colorFromModifiers(e),
            });
        };
        el.addEventListener("contextmenu", handleContextMenu);
        el.addEventListener("pointerdown", handlePointerDown);
        return () => {
            el.removeEventListener("contextmenu", handleContextMenu);
            el.removeEventListener("pointerdown", handlePointerDown);
        };
    }, [flipped]);

    useEffect(() => {
        if (!arrowDrag) return;
        const handleMove = (e) => {
            setArrowDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY } : d));
        };
        const handleUp = (e) => {
            const { rect, fromSquare, color } = arrowDrag;
            const toSquare = squareFromPointer(e, rect, flipped);
            if (toSquare === fromSquare) {
                onClearArrows();
            } else {
                onToggleArrow(fromSquare, toSquare, color);
            }
            setArrowDrag(null);
        };
        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleUp);
        return () => {
            window.removeEventListener("pointermove", handleMove);
            window.removeEventListener("pointerup", handleUp);
        };
    }, [arrowDrag, flipped, onToggleArrow, onClearArrows]);

    let previewArrow = null;
    if (arrowDrag && boardRef.current) {
        const liveToSquare = squareFromPointer(
            { clientX: arrowDrag.x, clientY: arrowDrag.y },
            arrowDrag.rect,
            flipped,
        );
        if (liveToSquare !== arrowDrag.fromSquare) {
            previewArrow = {
                from: arrowDrag.fromSquare,
                to: liveToSquare,
                color: arrowDrag.color,
            };
        }
    }

    return (
        <Frame
            isFlipped={flipped}
            ref={boardRef}
            width={width}
            lightSquare={activeLightSquare}
            darkSquare={activeDarkSquare}
        >
            <SquareLayer isFlipped={flipped} />
            <LastMoveLayer lastMove={board.lastMove} flipped={flipped} />
            <HighlightLayer board={board} flipped={flipped} />
            <PieceLayer
                squares={board.squares}
                drag={drag}
                flipped={flipped}
                pieceSet={activePieceSet}
            />
            <ArrowLayer
                arrows={board.arrows}
                flipped={flipped}
                previewArrow={previewArrow}
            />
            <InputLayer
                board={board}
                flipped={flipped}
                boardRef={boardRef}
                setDrag={setDrag}
                onSelectSquare={onSelectSquare}
            />
            <DragGhostLayer drag={drag} pieceSet={activePieceSet} />
        </Frame>
    );
}

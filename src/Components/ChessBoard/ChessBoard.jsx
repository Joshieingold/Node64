import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./ChessBoard.css";
import Frame from "./Layers/Frame/Frame";
import SquareLayer from "./Layers/SquareLayer/SquareLayer";
import LastMoveLayer from "./Layers/LastMoveLayer/LastMoveLayer";
import HighlightLayer from "./Layers/HighlightLayer/HighlightLayer";
import PieceLayer from "./Layers/PieceLayer/PieceLayer";
import InputLayer from "./Layers/InputLayer/InputLayer";
import DragGhostLayer from "./Layers/DragGhostLayer/DragGhostLayer";
import ArrowLayer from "./Layers/ArrowLayer/ArrowLayer";
import {
    BOARD_SIZE_MAX,
    BOARD_SIZE_MIN,
    useBoardPreferences,
} from "./boardPreferences";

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
function ChessBoardView({
    board,
    onSquareClick = () => {},
    onSelectSquare = () => {},
    onMove = () => {},
    onToggleArrow = () => {},
    onClearArrows = () => {},
    onToggleHighlight = () => {},
    pieceSet,
    lightSquare,
    darkSquare,
    blindfold = false,
}) {
    const [drag, setDrag] = useState(null);
    const [arrowDrag, setArrowDrag] = useState(null);
    const [availableSize, setAvailableSize] = useState(null);
    const [dragHoverSquare, setDragHoverSquare] = useState(null);
    const viewportRef = useRef(null);
    const boardRef = useRef(null);
    const dragDataRef = useRef(null);
    const dragHoverRef = useRef(null);
    const ghostRef = useRef(null);
    const legalMovesRef = useRef(board.legalMoves ?? []);
    legalMovesRef.current = board.legalMoves ?? [];
    const interactionRef = useRef({ onMove, onSquareClick });
    interactionRef.current = { onMove, onSquareClick };
    const { preferences, updatePreferences } = useBoardPreferences();
    const activePieceSet = pieceSet ?? preferences.pieceSet;
    const activeLightSquare = lightSquare ?? preferences.lightSquare;
    const activeDarkSquare = darkSquare ?? preferences.darkSquare;
    const flipped = board.flipped;
    const fittedSize =
        availableSize && availableSize > 0
            ? Math.min(preferences.size, availableSize)
            : preferences.size;

    useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport) return;
        const measure = () => {
            const rect = viewport.getBoundingClientRect();
            const next = Math.floor(Math.min(rect.width, rect.height));
            if (next <= 0) return;
            setAvailableSize((previous) =>
                previous === next ? previous : next,
            );
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(viewport);
        return () => observer.disconnect();
    }, []);

    const handleResizeStart = (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX;
        const startY = event.clientY;
        const startSize = Math.round(fittedSize);
        const handleMove = (moveEvent) => {
            const dx = moveEvent.clientX - startX;
            const dy = moveEvent.clientY - startY;
            const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
            const next = Math.min(
                BOARD_SIZE_MAX,
                Math.max(BOARD_SIZE_MIN, Math.round(startSize + delta)),
            );
            updatePreferences({ size: next });
        };
        const handleUp = () => {
            window.removeEventListener("pointermove", handleMove);
            window.removeEventListener("pointerup", handleUp);
            window.removeEventListener("pointercancel", handleUp);
        };
        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleUp);
        window.addEventListener("pointercancel", handleUp);
    };

    const applyGhostTransform = useCallback(() => {
        const data = dragDataRef.current;
        const ghost = ghostRef.current;
        if (!data || !ghost) return;
        const squareSize = data.rect.width / 8;
        const x = data.x - data.rect.left - squareSize / 2;
        const y = data.y - data.rect.top - squareSize / 2;
        ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }, []);

    const handleSetDrag = useCallback((next) => {
        dragDataRef.current = next ? { ...next } : null;
        setDrag(next);
    }, []);

    useLayoutEffect(() => {
        if (drag?.moved) applyGhostTransform();
    }, [drag?.moved, applyGhostTransform]);

    const dragActive = drag != null;
    useEffect(() => {
        if (!dragActive) return undefined;
        const handlePointerMove = (e) => {
            const data = dragDataRef.current;
            if (!data) return;
            data.x = e.clientX;
            data.y = e.clientY;
            if (
                !data.moved &&
                Math.hypot(
                    data.x - data.startX,
                    data.y - data.startY,
                ) > 4
            ) {
                data.moved = true;
                setDrag((d) => (d ? { ...d, moved: true } : d));
            }
            if (data.moved) {
                applyGhostTransform();
                const hovered = squareFromPointer(e, data.rect, flipped);
                const nextHover =
                    data.isDraggablePiece &&
                    legalMovesRef.current.includes(hovered)
                        ? hovered
                        : null;
                if (dragHoverRef.current !== nextHover) {
                    dragHoverRef.current = nextHover;
                    setDragHoverSquare(nextHover);
                }
            }
        };
        const finishDrag = (e, cancelled) => {
            const data = dragDataRef.current;
            dragDataRef.current = null;
            dragHoverRef.current = null;
            setDragHoverSquare(null);
            setDrag(null);
            if (!data || cancelled) return;
            const targetSquare = squareFromPointer(e, data.rect, flipped);
            const { onMove: moveHandler, onSquareClick: clickHandler } =
                interactionRef.current;
            if (data.isDraggablePiece && data.moved) {
                moveHandler(data.square, targetSquare);
            } else if (data.isDraggablePiece && !data.moved) {
                if (data.wasSelected) {
                    clickHandler(data.square);
                }
            } else {
                clickHandler(targetSquare);
            }
        };
        const handlePointerUp = (e) => finishDrag(e, false);
        const handlePointerCancel = (e) => finishDrag(e, true);
        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("pointercancel", handlePointerCancel);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("pointercancel", handlePointerCancel);
        };
    }, [dragActive, flipped, applyGhostTransform]);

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
                onToggleHighlight(fromSquare, color);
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
    }, [arrowDrag, flipped, onToggleArrow, onToggleHighlight]);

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
        <div className="board-viewport" ref={viewportRef}>
            <Frame
                isFlipped={flipped}
                ref={boardRef}
                width={fittedSize / 16}
                lightSquare={activeLightSquare}
                darkSquare={activeDarkSquare}
                onResizeStart={handleResizeStart}
            >
                <SquareLayer
                    flipped={flipped}
                    lightSquareSvg={preferences.lightSquareSvg}
                    darkSquareSvg={preferences.darkSquareSvg}
                />
                <LastMoveLayer
                    lastMove={board.lastMove}
                    moveAnnotation={board.moveAnnotation}
                    flipped={flipped}
                />
                <HighlightLayer
                    board={board}
                    flipped={flipped}
                    dragHoverSquare={dragHoverSquare}
                />
                <PieceLayer
                    squares={board.squares}
                    drag={drag}
                    flipped={flipped}
                    pieceSet={activePieceSet}
                    blindfold={blindfold}
                    animation={board.animation}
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
                    setDrag={handleSetDrag}
                    onSelectSquare={onSelectSquare}
                />
                {!blindfold && (
                    <DragGhostLayer
                        drag={drag}
                        pieceSet={activePieceSet}
                        ghostRef={ghostRef}
                    />
                )}
            </Frame>
        </div>
    );
}

function sameArrows(a, b) {
    const left = a ?? [];
    const right = b ?? [];
    if (left === right) return true;
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
        if (
            left[i].from !== right[i].from ||
            left[i].to !== right[i].to ||
            left[i].color !== right[i].color
        ) {
            return false;
        }
    }
    return true;
}

function sameHighlights(a, b) {
    const left = a ?? [];
    const right = b ?? [];
    if (left === right) return true;
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
        if (
            left[i].square !== right[i].square ||
            left[i].color !== right[i].color
        ) {
            return false;
        }
    }
    return true;
}

function sameBoard(prev, next) {
    if (prev === next) return true;
    if (!prev || !next) return false;
    return (
        prev.squares === next.squares &&
        prev.turn === next.turn &&
        prev.flipped === next.flipped &&
        prev.selectedSquare === next.selectedSquare &&
        prev.legalMoves === next.legalMoves &&
        prev.checkedKingSquare === next.checkedKingSquare &&
        prev.lastMove === next.lastMove &&
        prev.moveAnnotation === next.moveAnnotation &&
        prev.animation === next.animation &&
        prev.material === next.material &&
        sameArrows(prev.arrows, next.arrows) &&
        sameHighlights(prev.highlights, next.highlights)
    );
}

function areBoardPropsEqual(prev, next) {
    return (
        sameBoard(prev.board, next.board) &&
        prev.onSquareClick === next.onSquareClick &&
        prev.onSelectSquare === next.onSelectSquare &&
        prev.onMove === next.onMove &&
        prev.onToggleArrow === next.onToggleArrow &&
        prev.onClearArrows === next.onClearArrows &&
        prev.onToggleHighlight === next.onToggleHighlight &&
        prev.pieceSet === next.pieceSet &&
        prev.lightSquare === next.lightSquare &&
        prev.darkSquare === next.darkSquare &&
        prev.blindfold === next.blindfold
    );
}

export default memo(ChessBoardView, areBoardPropsEqual);

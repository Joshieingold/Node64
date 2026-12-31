import "./InputLayer.css";

export default function InputLayer({
    board,
    flipped,
    boardRef,
    setDrag,
    onSelectSquare,
}) {
    const handlePointerDown = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const rect = boardRef.current.getBoundingClientRect();
        let x = Math.floor((e.clientX - rect.left) / (rect.width / 8));
        let y = Math.floor((e.clientY - rect.top) / (rect.height / 8));
        if (flipped) {
            x = 7 - x;
            y = 7 - y;
        }
        const square = "abcdefgh"[x] + (8 - y);
        const piece = board.squares[y * 8 + x];
        const isTurnPiece = piece && piece.color === board.turn;
        const wasSelected = board.selectedSquare === square;
        const isDraggablePiece = !!isTurnPiece;

        if (isDraggablePiece && !wasSelected) {
            onSelectSquare(square);
        }

        setDrag({
            square,
            piece: isDraggablePiece ? piece : null,
            isDraggablePiece,
            wasSelected,
            startX: e.clientX,
            startY: e.clientY,
            x: e.clientX,
            y: e.clientY,
            moved: false,
            rect,
        });
    };

    return (
        <div
            className="input-layer"
            onPointerDown={handlePointerDown}
            style={{ touchAction: "none" }}
        />
    );
}

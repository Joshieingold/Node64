import "./Frame.css";
export default function Frame({
    isFlipped,
    children,
    ref,
    width = 45,
    lightSquare,
    darkSquare,
    onResizeStart,
}) {
    const FILES = "ABCDEFGH";
    const RANKS = "87654321";
    return (
        <div
            className="frame"
            style={{
                width: `${width}rem`,
                ...(lightSquare ? { "--light-sq-color": lightSquare } : {}),
                ...(darkSquare ? { "--dark-sq-color": darkSquare } : {}),
            }}
        >
            <div
                className={`spacer-rank rank-wrap rank-left ${isFlipped ? "flip-rank" : ""}`}
            >
                {RANKS.split("").map((char, index) => (
                    <div key={index} className="engraving">
                        {char}
                    </div>
                ))}
            </div>
            <div className="content-container" ref={ref}>
                {children}
            </div>
            <div className="spacer-rank rank-right" />
            <div
                className={`spacer-file file-wrap file-bottom ${isFlipped ? "flip-file" : ""}`}
            >
                {FILES.split("").map((char, index) => (
                    <div key={index} className="engraving">
                        {char}
                    </div>
                ))}
            </div>
            {onResizeStart && (
                <div
                    className="board-resize-handle"
                    title="Drag to resize board"
                    onPointerDown={onResizeStart}
                    onContextMenu={(e) => e.preventDefault()}
                />
            )}
        </div>
    );
}

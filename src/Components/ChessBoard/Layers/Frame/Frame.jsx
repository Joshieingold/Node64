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
    const FILES = isFlipped ? "HGFEDCBA" : "ABCDEFGH";
    const RANKS = isFlipped ? "12345678" : "87654321";
    return (
        <div
            className="frame"
            style={{
                width: `${width}rem`,
                ...(lightSquare ? { "--light-sq-color": lightSquare } : {}),
                ...(darkSquare ? { "--dark-sq-color": darkSquare } : {}),
            }}
        >
            <div className="spacer-rank rank-wrap rank-left">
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
            <div className="spacer-file file-wrap file-bottom">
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

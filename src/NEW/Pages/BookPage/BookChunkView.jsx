import { LichessPgnViewerWidget } from "./LichessPgnViewWidget.jsx";
import { MiniBoard } from "./MiniBoard.jsx";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function BookChunkView({ chunk, onAnalyze }) {
    if (chunk.type === "text") {
        return <p className="book-chunk-text">{chunk.text}</p>;
    }

    if (chunk.type === "diagram") {
        return (
            <div className="book-chunk book-chunk-diagram">
                {chunk.text && (
                    <p className="book-chunk-caption">{chunk.text}</p>
                )}
                <MiniBoard fen={chunk.fen} />
                <button
                    className="analyze-btn"
                    onClick={() => onAnalyze(chunk.fen)}
                >
                    Analyze this position →
                </button>
            </div>
        );
    }

    if (chunk.type === "pgn") {
        const anchorFen = chunk.fen || START_FEN;
        return (
            <div className="book-chunk book-chunk-pgn">
                {chunk.text && (
                    <p className="book-chunk-caption">{chunk.text}</p>
                )}
                <LichessPgnViewerWidget pgn={chunk.pgn} fen={chunk.fen} />
                <button
                    className="analyze-btn"
                    onClick={() => onAnalyze(anchorFen)}
                >
                    Analyze from this line's start →
                </button>
            </div>
        );
    }

    return null;
}

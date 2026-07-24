import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ChessBoard from "../../ChessBoard/ChessBoard";
import { BookReader } from "./BookReader";
import "./BookPage.css";

export default function BookPage({ activeTabRef }) {
    const elementRef = useRef(null);
    const [, forceUpdate] = useState(0);
    const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
    const lastCommitted = useRef({ width: 0, height: 0 });

    useEffect(() => {
        if (!activeTabRef) return;
        return activeTabRef.bookDocument.subscribe(() =>
            forceUpdate((v) => v + 1),
        );
    }, [activeTabRef]);

    useLayoutEffect(() => {
        if (!elementRef.current) return;
        const resizeObserver = new ResizeObserver((entries) => {
            for (let entry of entries) {
                const { width, height } = entry.contentRect;
                const prev = lastCommitted.current;
                if (
                    Math.abs(width - prev.width) >= 3 ||
                    Math.abs(height - prev.height) >= 3
                ) {
                    lastCommitted.current = { width, height };
                    setDimensions({ width, height });
                }
            }
        });
        resizeObserver.observe(elementRef.current);
        return () => resizeObserver.disconnect();
    }, []);

    const book = activeTabRef.bookDocument;

    const handleAnalyze = (fen) => {
        if (!fen) return;
        // TODO confirm against the real AnalysisDocument API
        activeTabRef.chessDocument.loadFen(fen);
    };

    return (
        <div className="tab-page book-page">
            <div className="book-page-board" ref={elementRef}>
                <ChessBoard
                    tabDocument={activeTabRef}
                    inWidth={Math.min(dimensions.height, dimensions.width)}
                />
            </div>
            <div className="book-page-reader">
                {book.loading && <p className="book-status">Loading book…</p>}
                {book.error && (
                    <p className="book-status book-error">
                        Couldn't load book:{" "}
                        {book.error.message ?? String(book.error)}
                    </p>
                )}
                {!book.loading && !book.error && book.chunks.length > 0 && (
                    <BookReader book={book} onAnalyze={handleAnalyze} />
                )}
            </div>
        </div>
    );
}

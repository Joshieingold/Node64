import { useMemo, useState } from "react";
import { BookChunkView } from "./BookChunkView.jsx";

export function BookReader({ book, onAnalyze }) {
    const pageNumbers = useMemo(() => book.pageNumbers, [book]);
    const [pageIndex, setPageIndex] = useState(0);
    const currentPage = pageNumbers[pageIndex];
    const chunks = useMemo(
        () => (currentPage != null ? book.chunksForPage(currentPage) : []),
        [book, currentPage],
    );

    return (
        <div className="book-reader">
            <div className="book-reader-header">
                <h2>{book.title}</h2>
                {book.author && (
                    <span className="book-author">by {book.author}</span>
                )}
            </div>

            <div className="book-reader-pages">
                {chunks.map((chunk, i) => (
                    <BookChunkView
                        key={`${currentPage}-${i}`}
                        chunk={chunk}
                        onAnalyze={onAnalyze}
                    />
                ))}
            </div>

            {pageNumbers.length > 0 && (
                <div className="book-reader-nav">
                    <button
                        disabled={pageIndex === 0}
                        onClick={() => setPageIndex((i) => i - 1)}
                    >
                        ← Prev
                    </button>
                    <span>
                        Page {currentPage} ({pageIndex + 1} /{" "}
                        {pageNumbers.length})
                    </span>
                    <button
                        disabled={pageIndex === pageNumbers.length - 1}
                        onClick={() => setPageIndex((i) => i + 1)}
                    >
                        Next →
                    </button>
                </div>
            )}
        </div>
    );
}

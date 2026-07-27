import { useEffect, useState } from "react";
import { loadChessBook } from "./ChessBook.jsx";

export function useChessBook(pageUrl) {
    const [state, setState] = useState({
        book: null,
        loading: !!pageUrl,
        error: null,
    });

    useEffect(() => {
        if (!pageUrl) {
            setState({ book: null, loading: false, error: null });
            return;
        }
        let cancelled = false;
        setState((s) => ({ ...s, loading: true, error: null }));
        loadChessBook(pageUrl)
            .then((book) => {
                if (!cancelled) setState({ book, loading: false, error: null });
            })
            .catch((error) => {
                if (!cancelled) setState({ book: null, loading: false, error });
            });
        return () => {
            cancelled = true;
        };
    }, [pageUrl]);

    return state;
}

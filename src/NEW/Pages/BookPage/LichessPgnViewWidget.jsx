import { useEffect, useRef } from "react";
import LichessPgnViewer from "@lichess-org/pgn-viewer";
import "./lichess-pgn-viewer.css";

export function LichessPgnViewerWidget({ pgn, fen, orientation }) {
    const el = useRef(null);

    useEffect(() => {
        if (!el.current) return;
        el.current.innerHTML = "";
        LichessPgnViewer(el.current, {
            pgn: pgn || "*",
            fen: fen || undefined,
            orientation,
            showControls: true,
            showMoves: "auto",
            scrollToMove: true,
            keyboardToMove: false,
            menu: {
                getPgn: { enabled: true },
                practiceWithComputer: { enabled: false },
                analysisBoard: { enabled: false },
            },
        });
        return () => {
            if (el.current) el.current.innerHTML = "";
        };
    }, [pgn, fen, orientation]);

    return <div ref={el} className="lichess-pgn-viewer-embed" />;
}

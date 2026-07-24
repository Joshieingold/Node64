import { Chessground } from "chessground";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.brown.css"; // board theme
import "chessground/assets/chessground.cburnett.css"; // piece theme
import { useEffect, useRef } from "react";

export function MiniBoard({ fen, size = 10, orientation = "white" }) {
    const el = useRef(null);
    const cg = useRef(null);

    useEffect(() => {
        cg.current = Chessground(el.current, {
            fen,
            orientation,
            viewOnly: true,
            coordinates: false,
        });
        return () => cg.current?.destroy();
    }, []);

    useEffect(() => {
        cg.current?.set({ fen, orientation });
    }, [fen, orientation]);

    return <div ref={el} />;
}

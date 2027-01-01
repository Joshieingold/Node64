import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import { Chess } from "chess.js";
import { backend } from "../../Workbench/Services/backend";
import { buildGamePreview } from "../../Documents/Utils/GamePreview";
import {
    getPieceSrc,
    useBoardPreferences,
} from "../ChessBoard/boardPreferences";
import "./GameHoverPreview.css";

const DEFAULT_DELAY = 450;
const EDGE_MARGIN = 8;
const CURSOR_GAP = 18;

export function useGameHoverPreview({
    delay = DEFAULT_DELAY,
    enabled = true,
    resetKey = "",
} = {}) {
    const [preview, setPreview] = useState(null);
    const cardRef = useRef(null);
    const pointerRef = useRef({ x: 0, y: 0 });
    const timerRef = useRef(null);
    const hoveredIdRef = useRef(null);
    const visibleIdRef = useRef(null);
    const requestRef = useRef(0);
    const cacheRef = useRef(new Map());

    const clearTimer = useCallback(() => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    const hide = useCallback(() => {
        clearTimer();
        const wasActive =
            hoveredIdRef.current !== null || visibleIdRef.current !== null;
        hoveredIdRef.current = null;
        visibleIdRef.current = null;
        requestRef.current += 1;
        if (wasActive) setPreview(null);
    }, [clearTimer]);

    const positionCard = useCallback(() => {
        const card = cardRef.current;
        if (!card || typeof window === "undefined") return;
        const { x, y } = pointerRef.current;
        const rect = card.getBoundingClientRect();
        const width = rect.width || 232;
        const height = rect.height || 280;
        let left = x + CURSOR_GAP;
        if (left + width > window.innerWidth - EDGE_MARGIN) {
            left = x - width - CURSOR_GAP;
        }
        if (left < EDGE_MARGIN) left = EDGE_MARGIN;
        let top = y - 18;
        if (top + height > window.innerHeight - EDGE_MARGIN) {
            top = y - height + 18;
        }
        if (top < EDGE_MARGIN) top = EDGE_MARGIN;
        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(top)}px`;
    }, []);

    const show = useCallback(
        async (gameId) => {
            const requestId = ++requestRef.current;
            const cached = cacheRef.current.get(gameId);
            if (cached) {
                if (hoveredIdRef.current !== gameId) return;
                visibleIdRef.current = gameId;
                setPreview({ gameId, ...cached });
                return;
            }
            setPreview({ gameId, loading: true });
            try {
                const record = await backend.n64GetGame(Number(gameId));
                const built = buildGamePreview(record);
                const entry = built ?? {
                    error: "This game has no position to preview.",
                };
                cacheRef.current.set(gameId, entry);
                if (
                    hoveredIdRef.current !== gameId ||
                    requestRef.current !== requestId
                ) {
                    return;
                }
                visibleIdRef.current = gameId;
                setPreview({ gameId, ...entry });
            } catch (err) {
                if (
                    hoveredIdRef.current !== gameId ||
                    requestRef.current !== requestId
                ) {
                    return;
                }
                visibleIdRef.current = gameId;
                setPreview({
                    gameId,
                    error: err?.message ?? String(err),
                });
            }
        },
        [],
    );

    const handleMouseOver = useCallback(
        (event) => {
            if (!enabled) return;
            pointerRef.current = { x: event.clientX, y: event.clientY };
            const id =
                event.target?.closest?.("[data-game-preview-id]")
                    ?.getAttribute?.("data-game-preview-id") ?? null;
            if (!id) {
                if (hoveredIdRef.current !== null) hide();
                return;
            }
            if (hoveredIdRef.current === id) return;
            clearTimer();
            requestRef.current += 1;
            hoveredIdRef.current = id;
            visibleIdRef.current = null;
            setPreview(null);
            timerRef.current = window.setTimeout(() => {
                timerRef.current = null;
                if (hoveredIdRef.current !== id) return;
                void show(id);
            }, delay);
        },
        [clearTimer, delay, enabled, hide, show],
    );

    const handleMouseMove = useCallback(
        (event) => {
            if (!enabled) return;
            pointerRef.current = { x: event.clientX, y: event.clientY };
            if (visibleIdRef.current !== null) positionCard();
        },
        [enabled, positionCard],
    );

    const handleMouseOut = useCallback(
        (event) => {
            if (!enabled) return;
            const target = event.target?.closest?.(
                "[data-game-preview-id]",
            );
            if (!target) return;
            const related = event.relatedTarget;
            if (related && target.contains?.(related)) return;
            if (hoveredIdRef.current !== null) hide();
        },
        [enabled, hide],
    );

    const handleMouseLeave = useCallback(() => {
        if (enabled) hide();
    }, [enabled, hide]);

    const handleMouseDown = useCallback(() => {
        if (enabled) hide();
    }, [enabled, hide]);

    useEffect(() => {
        cacheRef.current.clear();
        hide();
    }, [resetKey, hide]);

    useEffect(() => {
        if (!enabled) {
            hide();
            return undefined;
        }
        const onScroll = () => hide();
        window.addEventListener("scroll", onScroll, true);
        window.addEventListener("blur", onScroll);
        return () => {
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("blur", onScroll);
        };
    }, [enabled, hide]);

    useEffect(
        () => () => {
            hoveredIdRef.current = null;
            visibleIdRef.current = null;
            requestRef.current += 1;
            clearTimer();
        },
        [clearTimer],
    );

    useLayoutEffect(() => {
        if (preview) positionCard();
    }, [preview, positionCard]);

    const containerProps = useMemo(
        () => ({
            onMouseOver: handleMouseOver,
            onMouseMove: handleMouseMove,
            onMouseOut: handleMouseOut,
            onMouseLeave: handleMouseLeave,
            onMouseDown: handleMouseDown,
        }),
        [
            handleMouseDown,
            handleMouseLeave,
            handleMouseMove,
            handleMouseOut,
            handleMouseOver,
        ],
    );

    return {
        preview,
        previewRef: cardRef,
        containerProps,
    };
}

function PreviewBoard({ fen, lastMove, preferences }) {
    const squares = useMemo(() => {
        let chess;
        try {
            chess = new Chess(fen);
        } catch {
            return [];
        }
        const board = chess.board();
        const list = [];
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                list.push({
                    square: "abcdefgh"[x] + (8 - y),
                    piece: board[y][x],
                    light: (x + y) % 2 === 0,
                });
            }
        }
        return list;
    }, [fen]);

    return (
        <div
            className="game-hover-board"
            role="img"
            aria-label="Middle-game board preview"
        >
            {squares.map(({ square, piece, light }) => {
                const isLast =
                    lastMove &&
                    (square === lastMove.from || square === lastMove.to);
                return (
                    <div
                        key={square}
                        className={`game-hover-square ${
                            light ? "light" : "dark"
                        } ${isLast ? "last" : ""}`}
                        style={{
                            backgroundColor: light
                                ? preferences.lightSquare
                                : preferences.darkSquare,
                        }}
                    >
                        {piece && (
                            <img
                                src={getPieceSrc(piece, preferences.pieceSet)}
                                alt=""
                                draggable={false}
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}

export function GameHoverPreview({ preview, cardRef }) {
    const { preferences } = useBoardPreferences();
    if (!preview || typeof document === "undefined") return null;

    return createPortal(
        <div
            ref={cardRef}
            className="game-hover-preview"
            role="tooltip"
        >
            {preview.loading ? (
                <div className="game-hover-message">
                    Loading position…
                </div>
            ) : preview.error ? (
                <div className="game-hover-message error">
                    {preview.error}
                </div>
            ) : (
                <>
                    <div className="game-hover-head">
                        <span className="game-hover-title">
                            Middle position
                        </span>
                        <span className="game-hover-turn">
                            {preview.sideToMoveLabel} to move
                        </span>
                    </div>
                    <PreviewBoard
                        fen={preview.fen}
                        lastMove={preview.lastMove}
                        preferences={preferences}
                    />
                    <div className="game-hover-foot">
                        <span>{preview.positionLabel}</span>
                        <span>{preview.moveCountLabel}</span>
                    </div>
                </>
            )}
        </div>,
        document.body,
    );
}

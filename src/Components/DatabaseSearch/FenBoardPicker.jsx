import { useEffect, useMemo, useState } from "react";
import {
    getPieceSrc,
    useBoardPreferences,
} from "../ChessBoard/boardPreferences";
import "./FenBoardPicker.css";

const FILES = "abcdefgh";
const PIECES = [
    { fen: "P", label: "White pawn" },
    { fen: "N", label: "White knight" },
    { fen: "B", label: "White bishop" },
    { fen: "R", label: "White rook" },
    { fen: "Q", label: "White queen" },
    { fen: "K", label: "White king" },
    { fen: "p", label: "Black pawn" },
    { fen: "n", label: "Black knight" },
    { fen: "b", label: "Black bishop" },
    { fen: "r", label: "Black rook" },
    { fen: "q", label: "Black queen" },
    { fen: "k", label: "Black king" },
];

const START_PLACEMENT =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

function emptyBoard() {
    return Array(64).fill("");
}

function parsePlacement(text) {
    const placement = String(text ?? "").trim().split(/\s+/)[0] ?? "";
    const ranks = placement.split("/");
    if (ranks.length !== 8) return null;
    const board = emptyBoard();
    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
        let file = 0;
        for (const char of ranks[rankIndex]) {
            if (/[1-8]/.test(char)) {
                file += Number(char);
            } else if (/[prnbqkPRNBQK]/.test(char)) {
                if (file > 7) return null;
                board[rankIndex * 8 + file] = char;
                file++;
            } else {
                return null;
            }
        }
        if (file !== 8) return null;
    }
    return board;
}

function placementFromBoard(board) {
    const ranks = [];
    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
        let out = "";
        let empty = 0;
        for (let file = 0; file < 8; file++) {
            const piece = board[rankIndex * 8 + file];
            if (piece) {
                if (empty > 0) {
                    out += String(empty);
                    empty = 0;
                }
                out += piece;
            } else {
                empty++;
            }
        }
        if (empty > 0) out += String(empty);
        ranks.push(out);
    }
    return ranks.join("/");
}

function pieceDescriptor(piece) {
    return {
        color: piece === piece.toUpperCase() ? "w" : "b",
        type: piece.toLowerCase(),
    };
}

export default function FenBoardPicker({ value, onChange }) {
    const { preferences } = useBoardPreferences();
    const [board, setBoard] = useState(
        () => parsePlacement(value) ?? parsePlacement(START_PLACEMENT),
    );
    const [tool, setTool] = useState("P");
    const [fenInput, setFenInput] = useState("");
    const [fenError, setFenError] = useState("");

    useEffect(() => {
        const parsed = parsePlacement(value);
        if (!parsed) return;
        const current = placementFromBoard(board);
        if (current !== placementFromBoard(parsed)) {
            setBoard(parsed);
        }
        // Only react to external placement changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    const placement = useMemo(() => placementFromBoard(board), [board]);

    const updateBoard = (nextBoard) => {
        setBoard(nextBoard);
        onChange?.(placementFromBoard(nextBoard));
    };

    const placeAt = (index, piece) => {
        const next = [...board];
        next[index] = piece;
        updateBoard(next);
    };

    const applyFen = () => {
        const parsed = parsePlacement(fenInput || placement);
        if (!parsed) {
            setFenError("Enter a valid FEN or piece placement");
            return;
        }
        setFenError("");
        updateBoard(parsed);
    };

    const squares = [];
    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
        for (let file = 0; file < 8; file++) {
            const index = rankIndex * 8 + file;
            const isLight = (rankIndex + file) % 2 === 0;
            const squareName = `${FILES[file]}${8 - rankIndex}`;
            const piece = board[index];
            squares.push(
                <button
                    type="button"
                    key={squareName}
                    className={`fen-picker-square ${isLight ? "light" : "dark"}`}
                    title={squareName}
                    aria-label={squareName}
                    style={{
                        background: isLight
                            ? preferences.lightSquare
                            : preferences.darkSquare,
                    }}
                    onClick={() => placeAt(index, tool)}
                    onContextMenu={(event) => {
                        event.preventDefault();
                        placeAt(index, "");
                    }}
                >
                    {piece && (
                        <img
                            className="fen-picker-piece"
                            src={getPieceSrc(
                                pieceDescriptor(piece),
                                preferences.pieceSet,
                            )}
                            alt=""
                            draggable={false}
                        />
                    )}
                </button>,
            );
        }
    }

    return (
        <div className="fen-picker">
            <div
                className="fen-picker-board"
                role="grid"
                aria-label="Position editor"
                style={{
                    borderColor: preferences.darkSquare,
                }}
            >
                {squares}
            </div>

            <div className="fen-picker-palette">
                <button
                    type="button"
                    className={`fen-picker-tool erase ${
                        tool === "" ? "active" : ""
                    }`}
                    title="Erase square"
                    aria-label="Erase square"
                    onClick={() => setTool("")}
                >
                    ×
                </button>
                {PIECES.map((piece) => (
                    <button
                        type="button"
                        key={piece.fen}
                        className={`fen-picker-tool ${
                            piece.fen === piece.fen.toUpperCase()
                                ? "white"
                                : "black"
                        } ${tool === piece.fen ? "active" : ""}`}
                        title={piece.label}
                        aria-label={piece.label}
                        onClick={() => setTool(piece.fen)}
                    >
                        <img
                            src={getPieceSrc(
                                pieceDescriptor(piece.fen),
                                preferences.pieceSet,
                            )}
                            alt=""
                            draggable={false}
                        />
                    </button>
                ))}
            </div>

            <div className="fen-picker-actions">
                <button
                    type="button"
                    onClick={() => updateBoard(parsePlacement(START_PLACEMENT))}
                >
                    Start
                </button>
                <button type="button" onClick={() => updateBoard(emptyBoard())}>
                    Clear
                </button>
            </div>

            <div className="fen-picker-fen">
                <input
                    type="text"
                    value={fenInput}
                    placeholder="Paste FEN or placement…"
                    aria-label="Load position from FEN"
                    onChange={(event) => {
                        setFenInput(event.target.value);
                        setFenError("");
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            applyFen();
                        }
                    }}
                />
                <button type="button" onClick={applyFen}>
                    Load
                </button>
            </div>
            {fenError && <div className="fen-picker-error">{fenError}</div>}
            <div className="fen-picker-placement" title={placement}>
                {placement}
            </div>
        </div>
    );
}

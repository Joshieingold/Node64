import { Chess } from "chess.js";
import StandardDocument from "./StandardDocument";
import StockfishEngine from "../Engine/StockfishEngine";
import { getEnginePreferences } from "../Workbench/enginePreferences";
import { parseTypedMove } from "./Utils/TypedMove";

const START_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function normalizeSan(san) {
    return String(san ?? "")
        .replace(/[+#!?]/g, "")
        .trim();
}

function fenTurn(fen) {
    return String(fen ?? "").split(/\s+/)[1] === "b" ? "b" : "w";
}

export default class PlayVsEngineTrainer extends StandardDocument {
    constructor({
        fen = START_FEN,
        userColor = null,
        sourceTitle = "Position",
        lineMoves = [],
        lineLabel = "",
        book = null,
        bookProvider = null,
    } = {}) {
        super();
        this.mode = "engine-play";
        this.sourceTitle = sourceTitle;
        this.title = "Play vs Stockfish";

        let validatedFen = START_FEN;
        try {
            validatedFen = new Chess(fen).fen();
        } catch {
            validatedFen = START_FEN;
        }
        this.startFen = validatedFen;
        this.userColor = ["w", "b"].includes(userColor)
            ? userColor
            : fenTurn(validatedFen);

        this.rawLineMoves = Array.isArray(lineMoves)
            ? lineMoves.map((move) => String(move ?? "").trim()).filter(Boolean)
            : [];
        this.lineMoves = [];
        this._prepareLineMoves();
        this.lineLabel = lineLabel || "";
        this.lineActive = this.lineMoves.length > 0;
        this.linePly = 0;

        this.book =
            book && typeof book === "object"
                ? {
                      kind: book.kind === "player" ? "player" : "database",
                      databaseName: String(book.databaseName ?? "").trim(),
                      player: String(book.player ?? "").trim(),
                      maxPlies:
                          Number(book.maxPlies) > 0
                              ? Math.trunc(Number(book.maxPlies))
                              : 30,
                  }
                : null;
        this.bookProvider =
            typeof bookProvider === "function" ? bookProvider : null;
        this.bookActive = !!(
            this.book &&
            this.bookProvider &&
            this.lineMoves.length === 0
        );
        this.bookPlies = 0;
        this.bookHits = 0;
        this.bookLastGames = 0;

        this.status = "playing";
        this.resultText = "";
        this.engineThinking = false;
        this.engineStatus = "idle";
        this.engineError = "";
        this.engine = null;
        this._engineToken = 0;
        this._engineTimer = null;
        this._disposed = false;

        this.computerAnimation = null;
        this.moveAnnouncement = null;
        this._announcementId = 0;
        this._animationId = 0;

        this.hint = null;
        this.typedMoveError = null;
        this.autoAdvance = false;
        this.shuffle = false;
        this.currentLineIndex = 0;
        this.currentLine = null;
        this.lineMoveIndex = 0;
        this.stats = {
            correct: 0,
            incorrect: 0,
            hints: 0,
            skipped: 0,
            linesCompleted: 0,
            totalLines: 0,
        };
    }

    _prepareLineMoves() {
        // Keep only moves that are legal from the starting position so a
        // truncated or annotated PGN line cannot break the engine follower.
        const probe = new Chess(this.startFen);
        const legal = [];
        for (const san of this.rawLineMoves) {
            let move = null;
            try {
                move = probe.move(san);
            } catch {
                move = null;
            }
            if (!move) break;
            legal.push(move.san);
        }
        this.lineMoves = legal;
    }

    startSession() {
        this._clearTimers();
        if (this.engine) {
            try {
                this.engine.stopSearch?.();
            } catch {
                // Ignore failed cancellation of an old engine search.
            }
        }
        this._engineToken++;
        this.lineActive = this.lineMoves.length > 0;
        this.linePly = 0;
        this.bookActive = !!(
            this.book &&
            this.bookProvider &&
            this.lineMoves.length === 0
        );
        this.bookPlies = 0;
        this.bookHits = 0;
        this.bookLastGames = 0;
        this.status = "playing";
        this.resultText = "";
        this.engineThinking = false;
        this.engineStatus = "idle";
        this.engineError = "";
        this.computerAnimation = null;
        this.moveAnnouncement = null;
        this.hint = null;
        this.typedMoveError = null;

        this.chessData.startFen = this.startFen;
        this.chessData.resetTree();
        this.chessData.currentNode = this.chessData.root;
        this.chessData.rebuildBoard();
        this.chessData.lastMove = null;
        this.notify();
        if (!this.isUserTurn()) this._queueEngineMove(300);
    }

    setUserColor(color) {
        if (!["w", "b"].includes(color)) return;
        this.userColor = color;
        this.startSession();
    }

    _clearTimers() {
        if (this._engineTimer) {
            clearTimeout(this._engineTimer);
            this._engineTimer = null;
        }
    }

    isUserTurn() {
        return (
            this.status === "playing" &&
            this.chessData.game.turn() === this.userColor
        );
    }

    _buildComputerAnimation(move) {
        const id = ++this._animationId;
        const moves = [
            {
                from: move.from,
                to: move.to,
                piece: move.piece,
                color: move.color,
            },
        ];
        const flags = move.flags ?? "";
        if (flags.includes("k") || flags.includes("q")) {
            const rank = move.color === "w" ? "1" : "8";
            const kingSide = flags.includes("k");
            moves.push({
                from: `${kingSide ? "h" : "a"}${rank}`,
                to: `${kingSide ? "f" : "d"}${rank}`,
                piece: "r",
                color: move.color,
            });
        }
        return { id, moves };
    }

    _announceMove(move) {
        if (!move?.san) return;
        this.moveAnnouncement = {
            id: ++this._announcementId,
            san: move.san,
            color: move.color,
        };
    }

    _gameResult() {
        const game = this.chessData.game;
        if (game.isCheckmate()) {
            return game.turn() === "w"
                ? "Checkmate — Black wins"
                : "Checkmate — White wins";
        }
        if (game.isStalemate()) return "Draw by stalemate";
        if (typeof game.isThreefoldRepetition === "function" && game.isThreefoldRepetition()) {
            return "Draw by threefold repetition";
        }
        if (typeof game.isInsufficientMaterial === "function" && game.isInsufficientMaterial()) {
            return "Draw by insufficient material";
        }
        if (game.isDraw()) return "Draw";
        return "";
    }

    _trackLine(move) {
        if (!this.lineActive) return;
        if (this.linePly >= this.lineMoves.length) {
            this.lineActive = false;
            return;
        }
        const expected = this.lineMoves[this.linePly];
        if (normalizeSan(move.san) === normalizeSan(expected)) {
            this.linePly++;
            if (this.linePly >= this.lineMoves.length) this.lineActive = false;
        } else {
            this.lineActive = false;
        }
    }

    _afterMove(move, { byEngine = false } = {}) {
        this._trackLine(move);
        this._announceMove(move);
        this.computerAnimation = byEngine
            ? this.chessData.animation ?? null
            : null;
        const result = this._gameResult();
        if (result) {
            this.status = "game-over";
            this.resultText = result;
            this.engineThinking = false;
            this.notify();
            return;
        }
        if (!byEngine) {
            this._queueEngineMove(220);
        }
        this.notify();
    }

    _queueEngineMove(delay = 200) {
        this._clearTimers();
        if (this.status !== "playing" || this.isUserTurn()) return;
        this.engineThinking = true;
        this.notify();
        this._engineTimer = setTimeout(() => {
            this._engineTimer = null;
            this._engineMove();
        }, delay);
    }

    _playSan(san) {
        let legal = [];
        try {
            legal = this.chessData.game.moves({ verbose: true });
        } catch {
            legal = [];
        }
        const match =
            legal.find((move) => move.san === san) ??
            legal.find(
                (move) => normalizeSan(move.san) === normalizeSan(san),
            );
        if (!match) return null;
        return this.chessData.movePiece(
            match.from,
            match.to,
            match.promotion,
        );
    }

    _playUci(uci) {
        const value = String(uci ?? "");
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(value)) return null;
        const from = value.slice(0, 2);
        const to = value.slice(2, 4);
        const promotion = value[4]?.toLowerCase();
        return this.chessData.movePiece(from, to, promotion);
    }

    async _engineMove() {
        if (
            this._disposed ||
            this.status !== "playing" ||
            this.isUserTurn()
        ) {
            this.engineThinking = false;
            this.notify();
            return;
        }

        const token = ++this._engineToken;

        if (this.lineActive && this.linePly < this.lineMoves.length) {
            const san = this.lineMoves[this.linePly];
            const played = this._playSan(san);
            if (played) {
                this.engineThinking = false;
                this.engineStatus = "line";
                this._afterMove(played, { byEngine: true });
                return;
            }
            this.lineActive = false;
        }

        if (this.bookActive && this.book && this.bookProvider) {
            this.engineThinking = true;
            this.engineStatus = "book";
            this.engineError = "";
            this.notify();
            let bookMove = null;
            try {
                bookMove = await this.bookProvider({
                    fen: this.chessData.game.fen(),
                    kind: this.book.kind,
                    databaseName: this.book.databaseName,
                    player: this.book.player,
                    maxPlies: this.book.maxPlies,
                    ply: this.chessData.getCurrentPath().length,
                });
            } catch {
                bookMove = null;
            }
            if (this._disposed || token !== this._engineToken) return;
            if (this.status !== "playing" || this.isUserTurn()) {
                this.engineThinking = false;
                this.notify();
                return;
            }
            if (bookMove?.san) {
                const played = this._playSan(bookMove.san);
                if (played) {
                    this.bookPlies++;
                    this.bookHits++;
                    this.bookLastGames = Number(bookMove.games ?? 0);
                    this.engineThinking = false;
                    this.engineStatus = "book";
                    this._afterMove(played, { byEngine: true });
                    return;
                }
            }
            this.bookActive = false;
        }

        this.engineThinking = true;
        this.engineStatus = "thinking";
        this.engineError = "";
        this.notify();

        const prefs = getEnginePreferences();
        const options = {
            MultiPV: 1,
            Hash: prefs.hashMb,
            "Skill Level": prefs.skillLevel,
        };
        if (!this.engine) {
            this.engine = new StockfishEngine({ engineOptions: options });
        } else {
            this.engine.configure(options);
        }
        const goOptions =
            prefs.mode === "time"
                ? { movetime: prefs.moveTimeMs }
                : { depth: prefs.depth };

        try {
            const fen = this.chessData.game.fen();
            const search = await this.engine.analyze(fen, goOptions);
            if (this._disposed || token !== this._engineToken) return;
            if (this.status !== "playing" || this.isUserTurn()) {
                this.engineThinking = false;
                return;
            }
            if (!search?.bestMoveUci) {
                this.engineThinking = false;
                this.engineStatus = "ready";
                const result = this._gameResult();
                if (result) {
                    this.status = "game-over";
                    this.resultText = result;
                }
                this.notify();
                return;
            }
            const played = this._playUci(search.bestMoveUci);
            this.engineThinking = false;
            this.engineStatus = "ready";
            if (played) {
                this._afterMove(played, { byEngine: true });
            } else {
                this.notify();
            }
        } catch (err) {
            if (this._disposed || token !== this._engineToken) return;
            this.engineThinking = false;
            this.engineStatus = "error";
            this.engineError = err?.message ?? String(err);
            this.notify();
        }
    }

    submitTypedMove(input) {
        if (!this.isUserTurn()) return false;
        const result = parseTypedMove(this.chessData.game.fen(), input);
        if (result.error) {
            this.typedMoveError = result.error;
            this.notify();
            return false;
        }
        this.typedMoveError = null;
        const played = this.movePiece(
            result.move.from,
            result.move.to,
            result.move.promotion,
        );
        return !!played;
    }

    selectSquare(square) {
        if (!this.isUserTurn()) return;
        const piece = this.chessData.getPiece(square);
        if (!piece) return;
        if (piece.color !== this.chessData.game.turn()) return;
        if (piece.color !== this.userColor) return;
        super.selectSquare(square);
    }

    movePiece(from, to, promotion) {
        if (!this.isUserTurn()) return null;
        this.typedMoveError = null;
        this.computerAnimation = null;
        this.chessData.animation = null;
        const legal = this.chessData.getLegalMoves(from).map((move) => move.to);
        if (!legal.includes(to)) {
            this.chessData.clearSelection();
            this.notify();
            return null;
        }
        const result = super.movePiece(from, to, promotion);
        if (!result) return null;
        this._afterMove(result, { byEngine: false });
        return result;
    }

    handleSquareClick(square) {
        if (!this.isUserTurn()) return;
        const selected = this.chessData.selectedSquare;
        if (!selected) {
            this.selectSquare(square);
            return;
        }
        if (selected === square) {
            this.chessData.clearSelection();
            this.notify();
            return;
        }
        const piece = this.chessData.getPiece(square);
        if (piece && piece.color === this.chessData.game.turn()) {
            this.selectSquare(square);
            return;
        }
        this.movePiece(selected, square);
    }

    dispose() {
        this._disposed = true;
        this._clearTimers();
        this._engineToken++;
        if (this.engine) {
            this.engine.dispose();
            this.engine = null;
        }
        super.dispose();
    }
}

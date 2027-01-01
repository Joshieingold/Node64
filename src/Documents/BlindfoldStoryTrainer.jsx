import { Chess } from "chess.js";
import StandardDocument from "./StandardDocument";

const START_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FILES = "abcdefgh";

export const STORY_DIFFICULTIES = {
    easy: {
        label: "Not often (easier)",
        gapMin: 7,
        gapMax: 11,
        tickMs: 2200,
        maxLevel: 1,
    },
    normal: {
        label: "Normal",
        gapMin: 4,
        gapMax: 8,
        tickMs: 1900,
        maxLevel: 2,
    },
    hard: {
        label: "Often (harder)",
        gapMin: 2,
        gapMax: 5,
        tickMs: 1600,
        maxLevel: 3,
    },
};

export function normalizeStoryDifficulty(value) {
    const key = String(value ?? "").toLowerCase();
    return STORY_DIFFICULTIES[key] ? key : "normal";
}

const COLOR_NAMES = { w: "White", b: "Black" };
const PIECE_NAMES = {
    p: { one: "pawn", many: "pawns" },
    n: { one: "knight", many: "knights" },
    b: { one: "bishop", many: "bishops" },
    r: { one: "rook", many: "rooks" },
    q: { one: "queen", many: "queens" },
    k: { one: "king", many: "kings" },
};

const ALL_SQUARES = [];
for (let rank = 8; rank >= 1; rank--) {
    for (const file of FILES) ALL_SQUARES.push(`${file}${rank}`);
}

function pieceLabel(color, type, count) {
    const names = PIECE_NAMES[type] ?? { one: type, many: type };
    return `${COLOR_NAMES[color]}'s ${count === 1 ? names.one : names.many}`;
}

function extractSanTokens(movetext) {
    const cleaned = String(movetext ?? "")
        .replace(/\{[^}]*\}/g, " ")
        .replace(/;[^\n]*/g, " ")
        .replace(/\([^()]*\)/g, " ")
        .replace(/\$\d+/g, " ");
    const tokens = [];
    for (const raw of cleaned.split(/\s+/)) {
        if (!raw) continue;
        const token = raw
            .replace(/^\d+\.+/, "")
            .replace(/[!?]+$/, "")
            .trim();
        if (!token || /^\.+$/.test(token)) continue;
        if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
        tokens.push(token);
    }
    return tokens;
}

function readMovetext(record) {
    if (record?.movetext) return record.movetext;
    const pgn = String(record?.pgn ?? "").replace(/\r/g, "");
    const separator = pgn.indexOf("\n\n");
    return separator >= 0 ? pgn.slice(separator + 2) : pgn;
}

function validStartFen(fen) {
    if (!fen) return START_FEN;
    try {
        return new Chess(fen).fen();
    } catch {
        return START_FEN;
    }
}

/**
 * Blindfold Story Teller.
 *
 * The document keeps a private simulation of the selected game so it can
 * narrate moves and generate quiz questions, but the board view exposed to
 * the UI contains no piece positions unless the user explicitly shows the
 * board for verification. Questions never mention source squares, so the
 * quiz cannot leak the location of a piece.
 */
export default class BlindfoldStoryTrainer extends StandardDocument {
    constructor({
        record = null,
        sourceTitle = "",
        difficulty = "normal",
        showMoveText = true,
        voiceMoves = true,
    } = {}) {
        super();

        this.mode = "blindfold-story";
        this.title = "Blindfold Story Teller";
        this.startFen = validStartFen(record?.startFen);
        this.sourceTitle = sourceTitle || this._defaultTitle(record);
        this.gameInfo = {
            white: record?.white ?? "",
            black: record?.black ?? "",
            event: record?.event ?? "",
            date: record?.date ?? "",
        };
        this.moves = this._parseMoves(readMovetext(record));
        this.difficulty = normalizeStoryDifficulty(difficulty);
        this.showMoveText = !!showMoveText;
        this.voiceMoves = !!voiceMoves;
        this.revealBoard = false;

        this._timer = null;
        this._animationId = 0;
        this._announcementId = 0;
        this._questionId = 0;
        this._lastQuestionKey = null;
        this._nextQuizPly = this.moves.length;

        this.phase = "idle";
        this.playing = false;
        this.ply = 0;
        this.log = [];
        this.selectedSquares = [];
        this.question = null;
        this.feedback = null;
        this.lastNarratedMove = null;
        this.announcement = null;
        this.storyGame = this._newGame();
        this.stats = {
            narratedMoves: 0,
            quizAnswered: 0,
            quizCorrect: 0,
        };
    }

    _defaultTitle(record) {
        const white = String(record?.white ?? "").trim() || "Unknown";
        const black = String(record?.black ?? "").trim() || "Unknown";
        return `${white} vs ${black}`;
    }

    _newGame() {
        try {
            return new Chess(this.startFen);
        } catch {
            this.startFen = START_FEN;
            return new Chess();
        }
    }

    _parseMoves(movetext) {
        const probe = this._newGame();
        const moves = [];
        for (const sanToken of extractSanTokens(movetext)) {
            let move = null;
            try {
                move = probe.move(sanToken);
            } catch {
                break;
            }
            if (!move) break;
            moves.push({
                san: move.san,
                color: move.color,
                from: move.from,
                to: move.to,
                promotion: move.promotion ?? undefined,
                piece: move.piece,
                captured: move.captured ?? null,
                flags: move.flags ?? "",
            });
        }
        return moves;
    }

    startSession() {
        this._clearTimer();
        this.phase = "story";
        this.playing = true;
        this.ply = 0;
        this.log = [];
        this.selectedSquares = [];
        this.question = null;
        this.feedback = null;
        this.lastNarratedMove = null;
        this.announcement = null;
        this.revealBoard = false;
        this._lastQuestionKey = null;
        this.storyGame = this._newGame();
        this.stats = {
            narratedMoves: 0,
            quizAnswered: 0,
            quizCorrect: 0,
        };
        this._nextQuizPly = this._pickNextQuizPly(0);
        this._animationId++;

        if (this.moves.length === 0) {
            this.phase = "complete";
            this.playing = false;
            this.notify();
            return;
        }
        this.notify();
        this._scheduleTick();
    }

    _difficultyConfig() {
        return (
            STORY_DIFFICULTIES[this.difficulty] ??
            STORY_DIFFICULTIES.normal
        );
    }

    _pickNextQuizPly(currentPly) {
        const remaining = this.moves.length - currentPly;
        if (remaining <= 0) return this.moves.length;
        const cfg = this._difficultyConfig();
        if (remaining <= cfg.gapMin) return this.moves.length;
        const minGap = Math.max(1, cfg.gapMin);
        const maxGap = Math.max(minGap, cfg.gapMax);
        const gap =
            minGap + Math.floor(Math.random() * (maxGap - minGap + 1));
        return Math.min(this.moves.length, currentPly + gap);
    }

    _clearTimer() {
        if (this._timer) {
            clearTimeout(this._timer);
            this._timer = null;
        }
    }

    _scheduleTick() {
        this._clearTimer();
        if (this.phase !== "story" || !this.playing) return;
        this._timer = setTimeout(() => {
            this._timer = null;
            if (this.phase === "story" && this.playing) {
                this._advanceOne();
            }
        }, this._difficultyConfig().tickMs);
    }

    _advanceOne() {
        if (this.phase !== "story") return;
        if (this.ply >= this._nextQuizPly || this.ply >= this.moves.length) {
            this._beginQuiz();
            return;
        }
        const move = this.moves[this.ply];
        try {
            this.storyGame.move({
                from: move.from,
                to: move.to,
                promotion: move.promotion,
            });
        } catch {
            // The simulation should always accept a move replayed from a
            // previously validated game; if it ever does not, end safely.
            this._complete();
            return;
        }
        this.ply++;
        this.lastNarratedMove = {
            san: move.san,
            color: move.color,
        };
        this.log = [
            ...this.log,
            { ply: this.ply, san: move.san, color: move.color },
        ];
        this.stats.narratedMoves = this.ply;
        this._announce(move);

        if (this.ply >= this._nextQuizPly || this.ply >= this.moves.length) {
            this._beginQuiz();
        } else {
            this.notify();
            if (this.playing) this._scheduleTick();
        }
    }

    stepStory() {
        if (this.phase !== "story") return;
        this.playing = false;
        this._clearTimer();
        this._advanceOne();
    }

    advanceStory() {
        if (this.phase !== "story") return;
        this._advanceOne();
    }

    _announce(move) {
        if (!move?.san) return;
        this.announcement = {
            id: ++this._announcementId,
            san: move.san,
            color: move.color ?? "w",
        };
    }

    replayLastMove() {
        if (!this.lastNarratedMove) return false;
        this._announce(this.lastNarratedMove);
        this.notify();
        if (this.phase === "story" && this.playing) this._scheduleTick();
        return true;
    }

    setPlaying(enabled) {
        if (this.phase !== "story") return;
        const next = !!enabled;
        if (this.playing === next) return;
        this.playing = next;
        if (next) this._scheduleTick();
        else this._clearTimer();
        this.notify();
    }

    _beginQuiz() {
        this._clearTimer();
        this.playing = false;
        this.selectedSquares = [];
        this.feedback = null;
        const question = this._generateQuestion();
        if (!question) {
            this._complete();
            return;
        }
        this.question = question;
        this.phase = "quiz";
        this.notify();
    }

    _complete() {
        this._clearTimer();
        this.playing = false;
        this.phase = "complete";
        this.selectedSquares = [];
        this.question = null;
        this.feedback = null;
        this.notify();
    }

    continueStory() {
        if (this.phase !== "feedback") return;
        this.feedback = null;
        this.question = null;
        this.selectedSquares = [];
        if (this.ply >= this.moves.length) {
            this._complete();
            return;
        }
        this._nextQuizPly = this._pickNextQuizPly(this.ply);
        this.phase = "story";
        this.playing = true;
        this.notify();
        this._scheduleTick();
    }

    _pieceMap() {
        const map = new Map();
        for (const row of this.storyGame.board()) {
            for (const cell of row) {
                if (cell) {
                    map.set(cell.square, {
                        square: cell.square,
                        type: cell.type,
                        color: cell.color,
                    });
                }
            }
        }
        return map;
    }

    _controlledSquares(color, predicate) {
        const pieces = this._pieceMap();
        const squares = new Set();
        for (const target of ALL_SQUARES) {
            let attackers = [];
            try {
                attackers = this.storyGame.attackers(target, color) ?? [];
            } catch {
                attackers = [];
            }
            if (
                attackers.some((square) => {
                    const piece = pieces.get(square);
                    return piece && predicate(piece, pieces);
                })
            ) {
                squares.add(target);
            }
        }
        return squares;
    }

    _pawnCaptureSquares(color) {
        const pieces = this._pieceMap();
        const enemy = color === "w" ? "b" : "w";
        const direction = color === "w" ? 1 : -1;
        const squares = new Set();
        for (const piece of pieces.values()) {
            if (piece.type !== "p" || piece.color !== color) continue;
            const fileIndex = piece.square.charCodeAt(0) - 97;
            const rank = Number(piece.square[1]) + direction;
            if (rank < 1 || rank > 8) continue;
            for (const deltaFile of [-1, 1]) {
                const nextFile = fileIndex + deltaFile;
                if (nextFile < 0 || nextFile > 7) continue;
                const target = `${FILES[nextFile]}${rank}`;
                const targetPiece = pieces.get(target);
                if (targetPiece && targetPiece.color === enemy) {
                    squares.add(target);
                }
            }
        }
        return squares;
    }

    _generateQuestion() {
        const pieces = [...this._pieceMap().values()];
        if (pieces.length === 0) return null;
        const candidates = [];
        const add = (kind, prompt, answer, level, key) => {
            const squares = [...new Set(answer)].sort();
            if (squares.length === 0) return;
            candidates.push({
                kind,
                prompt,
                answer: squares,
                level,
                key,
            });
        };

        const pawns = pieces.filter((piece) => piece.type === "p");
        const whitePawns = pawns.filter((piece) => piece.color === "w");
        const blackPawns = pawns.filter((piece) => piece.color === "b");

        if (whitePawns.length > 0) {
            add(
                "pawns",
                "Click every square that has a White pawn on it.",
                whitePawns.map((piece) => piece.square),
                1,
                "pawns-w",
            );
        }
        if (blackPawns.length > 0) {
            add(
                "pawns",
                "Click every square that has a Black pawn on it.",
                blackPawns.map((piece) => piece.square),
                1,
                "pawns-b",
            );
        }
        if (pawns.length > 0) {
            add(
                "pawns",
                "Click every square that has a pawn on it (either color).",
                pawns.map((piece) => piece.square),
                1,
                "pawns-all",
            );
        }

        for (const color of ["w", "b"]) {
            for (const type of ["n", "b", "r", "q"]) {
                const matching = pieces.filter(
                    (piece) => piece.color === color && piece.type === type,
                );
                if (matching.length === 0) continue;
                const pieceName = pieceLabel(
                    color,
                    type,
                    matching.length,
                );
                add(
                    "piece",
                    `Click every square that has ${
                        matching.length === 1
                            ? `a ${COLOR_NAMES[color]} ${
                                  PIECE_NAMES[type].one
                              }`
                            : pieceName
                    } on it.`,
                    matching.map((piece) => piece.square),
                    1,
                    `piece-${color}-${type}`,
                );

                const controlled = this._controlledSquares(
                    color,
                    (piece) =>
                        piece.color === color && piece.type === type,
                );
                if (controlled.size > 0) {
                    add(
                        "control",
                        `Click every square where ${pieceName} could capture an opposing piece, if one stood there.`,
                        [...controlled],
                        1,
                        `control-${color}-${type}`,
                    );
                }
            }

            const colorPawns = pieces.filter(
                (piece) => piece.color === color && piece.type === "p",
            );
            if (colorPawns.length > 0) {
                const controlled = this._controlledSquares(
                    color,
                    (piece) => piece.color === color && piece.type === "p",
                );
                if (controlled.size > 0) {
                    add(
                        "control",
                        `Click every square where ${pieceLabel(
                            color,
                            "p",
                            colorPawns.length,
                        )} could capture an opposing piece, if one stood there.`,
                        [...controlled],
                        1,
                        `control-${color}-p`,
                    );
                }
            }

            const captures = this._pawnCaptureSquares(color);
            if (captures.size > 0) {
                add(
                    "pawnCaptures",
                    `Click every square where a ${
                        COLOR_NAMES[color]
                    } pawn could capture an opposing piece right now.`,
                    [...captures],
                    1,
                    `captures-${color}`,
                );
            }

            const allControl = this._controlledSquares(color, () => true);
            if (allControl.size > 0) {
                add(
                    "allControl",
                    `Click every square where any ${
                        COLOR_NAMES[color]
                    } piece could capture an opposing piece, if one stood there.`,
                    [...allControl],
                    2,
                    `all-control-${color}`,
                );
            }

            const enemy = color === "w" ? "b" : "w";
            const attacked = pieces
                .filter(
                    (piece) =>
                        piece.color === color &&
                        (this.storyGame.attackers(piece.square, enemy) ?? [])
                            .length > 0,
                )
                .map((piece) => piece.square);
            if (attacked.length > 0) {
                add(
                    "attacked",
                    `Click every square that has a ${
                        COLOR_NAMES[color]
                    } piece on it that ${COLOR_NAMES[enemy]} could capture right now.`,
                    attacked,
                    3,
                    `attacked-${color}`,
                );
            }
        }

        const captures = this._pawnCaptureSquares("w");
        for (const square of this._pawnCaptureSquares("b")) {
            captures.add(square);
        }
        if (captures.size > 0) {
            add(
                "pawnCaptures",
                "Click every square where any pawn could capture an opposing piece right now.",
                [...captures],
                1,
                "captures-all",
            );
        }

        const maxLevel = this._difficultyConfig().maxLevel;
        let pool = candidates.filter(
            (candidate) => candidate.level <= maxLevel,
        );
        if (pool.length === 0) pool = candidates;
        if (pool.length === 0) return null;

        if (this._lastQuestionKey && pool.length > 1) {
            const fresh = pool.filter(
                (candidate) => candidate.key !== this._lastQuestionKey,
            );
            if (fresh.length > 0) pool = fresh;
        }
        const chosen = pool[Math.floor(Math.random() * pool.length)];
        this._lastQuestionKey = chosen.key;
        return {
            id: ++this._questionId,
            kind: chosen.kind,
            prompt: chosen.prompt,
            answer: chosen.answer,
        };
    }

    toggleSquare(square) {
        if (this.phase !== "quiz") return;
        const value = String(square ?? "");
        if (!/^[a-h][1-8]$/.test(value)) return;
        const next = new Set(this.selectedSquares);
        if (next.has(value)) next.delete(value);
        else next.add(value);
        this.selectedSquares = [...next].sort();
        this.notify();
    }

    handleSquareClick(square) {
        this.toggleSquare(square);
    }

    selectSquare(square) {
        this.toggleSquare(square);
    }

    movePiece() {
        return null;
    }

    clearSelection() {
        if (this.phase !== "quiz" || this.selectedSquares.length === 0) {
            return;
        }
        this.selectedSquares = [];
        this.notify();
    }

    submitAnswer() {
        if (this.phase !== "quiz" || !this.question) return false;
        if (this.selectedSquares.length === 0) return false;
        const expected = new Set(this.question.answer);
        const selected = new Set(this.selectedSquares);
        const correct =
            expected.size === selected.size &&
            [...expected].every((square) => selected.has(square));
        this.stats.quizAnswered++;
        if (correct) this.stats.quizCorrect++;
        this.feedback = {
            correct,
            expected: [...expected].sort(),
            selected: [...selected].sort(),
            prompt: this.question.prompt,
        };
        this.phase = "feedback";
        this.notify();
        return correct;
    }

    setShowMoveText(enabled) {
        const next = !!enabled;
        if (this.showMoveText === next) return;
        this.showMoveText = next;
        this.notify();
    }

    setVoiceMoves(enabled) {
        const next = !!enabled;
        if (this.voiceMoves === next) return;
        this.voiceMoves = next;
        this.notify();
    }

    setRevealBoard(enabled) {
        const next = !!enabled;
        if (this.revealBoard === next) return;
        this.revealBoard = next;
        this.notify();
    }

    setDifficulty(value) {
        const next = normalizeStoryDifficulty(value);
        if (this.difficulty === next) return;
        this.difficulty = next;
        this.startSession();
    }

    getBoardHighlights() {
        if (this.phase === "quiz") {
            return this.selectedSquares.map((square) => ({
                square,
                color: "Y",
            }));
        }
        if (this.phase === "feedback" && this.feedback) {
            const expected = new Set(this.feedback.expected);
            const marked = new Map();
            for (const square of expected) marked.set(square, "G");
            for (const square of this.selectedSquares) {
                if (!expected.has(square)) marked.set(square, "R");
            }
            return [...marked.entries()].map(([square, color]) => ({
                square,
                color,
            }));
        }
        return [];
    }

    getVisibleBoard() {
        if (!this.revealBoard) {
            return {
                squares: ALL_SQUARES.map(() => null),
                turn: null,
            };
        }
        const rows = this.storyGame.board();
        const squares = [];
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = rows[y][x];
                squares.push(
                    piece
                        ? {
                              square: `${FILES[x]}${8 - y}`,
                              type: piece.type,
                              color: piece.color,
                          }
                        : null,
                );
            }
        }
        return { squares, turn: this.storyGame.turn() };
    }

    getStoryView() {
        return {
            phase: this.phase,
            playing: this.playing,
            ply: this.ply,
            totalPlies: this.moves.length,
            sourceTitle: this.sourceTitle,
            gameInfo: { ...this.gameInfo },
            log: this.log.map((entry) => ({ ...entry })),
            showMoveText: this.showMoveText,
            voiceMoves: this.voiceMoves,
            showBoard: this.revealBoard,
            difficulty: this.difficulty,
            difficulties: Object.entries(STORY_DIFFICULTIES).map(
                ([value, cfg]) => ({ value, label: cfg.label }),
            ),
            lastMove: this.lastNarratedMove
                ? { ...this.lastNarratedMove }
                : null,
            announcement: this.announcement
                ? { ...this.announcement }
                : null,
            question: this.question
                ? {
                      id: this.question.id,
                      kind: this.question.kind,
                      prompt: this.question.prompt,
                  }
                : null,
            selectedSquares: [...this.selectedSquares],
            feedback: this.feedback
                ? {
                      correct: this.feedback.correct,
                      expected: [...this.feedback.expected],
                      selected: [...this.feedback.selected],
                      prompt: this.feedback.prompt,
                  }
                : null,
            stats: { ...this.stats },
        };
    }

    dispose() {
        this._clearTimer();
        super.dispose();
    }
}

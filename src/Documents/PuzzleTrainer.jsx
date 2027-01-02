import { Chess } from "chess.js";
import StandardDocument from "./StandardDocument";
import {
    PUZZLE_LIBRARY,
    puzzleThemeLabel,
    puzzleTitle,
} from "./PuzzleLibrary";
import {
    getPuzzleStats,
    isPuzzleDoneToday,
    recordPuzzleAttempt,
    recordPuzzleResult,
} from "./PuzzleStore";
import { parseTypedMove } from "./Utils/TypedMove";

function parseUciMove(token) {
    const raw = String(token ?? "").trim();
    if (raw.length < 4) return null;
    return {
        from: raw.slice(0, 2),
        to: raw.slice(2, 4),
        promotion: raw[4] ? raw[4].toLowerCase() : undefined,
    };
}

/**
 * Interactive tactics trainer. The user plays every even ply of each puzzle
 * solution; odd plies are automatic opponent replies. Puzzles are validated
 * against chess.js before being used.
 */
export default class PuzzleTrainer extends StandardDocument {
    constructor({
        puzzles = PUZZLE_LIBRARY,
        autoAdvance = true,
        shuffle = true,
        random = Math.random,
        setId = null,
        sourceTitle = "Tactics Puzzles",
        persist = true,
    } = {}) {
        super();
        this.mode = "puzzle";
        this.title = "Puzzle Trainer";
        this.sourceTitle = sourceTitle;
        this.setId = setId;
        this.persist = persist !== false;
        this.autoAdvance = !!autoAdvance;
        this.shuffle = !!shuffle;
        this.random = random;
        this._advanceTimer = null;
        this.computerAnimation = null;
        this.puzzles = (puzzles ?? [])
            .map((puzzle, index) => this._preparePuzzle(puzzle, index))
            .filter(Boolean);
        this._arrangePuzzles();
        this.puzzleIndex = 0;
        this._attemptRecorded = false;
        this._resultRecorded = false;
        this.currentPuzzle = null;
        this.solutionMoves = [];
        this.solutionIndex = 0;
        this.userColor = "w";
        this.Orientation = "w";
        this.status = "puzzle-ready";
        this.hint = null;
        this.feedback = null;
        this.typedMoveError = null;
        this.results = {};
        this.stats = {
            solved: 0,
            failed: 0,
            hints: 0,
            mistakes: 0,
            total: this.puzzles.length,
        };
        this._wrongTimer = null;
        this._replyTimer = null;

        if (this.puzzles.length > 0) {
            this._loadPuzzle(0);
        }
    }

    _preparePuzzle(raw, index = 0) {
        if (!raw?.fen || !Array.isArray(raw.solution) || raw.solution.length === 0) {
            return null;
        }
        let normalizedFen;
        try {
            normalizedFen = new Chess(raw.fen).fen();
        } catch {
            return null;
        }
        const probe = new Chess(normalizedFen);
        const solutionMoves = [];
        for (const token of raw.solution) {
            const move = parseUciMove(token);
            if (!move) return null;
            let played = null;
            try {
                played = probe.move(move);
            } catch {
                return null;
            }
            if (!played) return null;
            solutionMoves.push({
                from: played.from,
                to: played.to,
                promotion: played.promotion,
                san: played.san,
                color: played.color,
            });
        }
        if (solutionMoves.length === 0) return null;
        const themes = Array.isArray(raw.themes) ? [...raw.themes] : [];
        return {
            id: raw.id ?? `puzzle-${index + 1}`,
            fen: normalizedFen,
            solution: [...raw.solution],
            solutionMoves,
            themes,
            themeLabel: themes.map(puzzleThemeLabel).join(" · "),
            title: raw.title ?? puzzleTitle({ themes }),
            rating: Number.isFinite(Number(raw.rating))
                ? Number(raw.rating)
                : null,
            source: raw.source ?? "Lichess puzzle",
            affectsRating: raw.affectsRating === true,
            builtin: raw.builtin === true,
            lichessId: raw.lichessId ?? null,
        };
    }

    replacePuzzles(
        puzzles,
        { setId = this.setId, sourceTitle = this.sourceTitle, index = 0 } = {},
    ) {
        this._clearTimers();
        this.setId = setId;
        this.sourceTitle = sourceTitle;
        this.puzzles = (puzzles ?? [])
            .map((puzzle, puzzleIndex) =>
                this._preparePuzzle(puzzle, puzzleIndex),
            )
            .filter(Boolean);
        this._arrangePuzzles();
        this.results = {};
        this.stats = {
            solved: 0,
            failed: 0,
            hints: 0,
            mistakes: 0,
            total: this.puzzles.length,
        };
        this._loadPuzzle(index);
        return this.puzzles.length;
    }

    _shufflePuzzles() {
        if (this.shuffle) {
            for (let i = this.puzzles.length - 1; i > 0; i--) {
                const j = Math.floor(this.random() * (i + 1));
                [this.puzzles[i], this.puzzles[j]] = [
                    this.puzzles[j],
                    this.puzzles[i],
                ];
            }
        }
    }

    _arrangePuzzles() {
        this._shufflePuzzles();
        if (!this.persist || this.puzzles.length < 2) return;
        // Deprioritize puzzles already completed today, keeping their relative
        // order after today's fresh puzzles.
        const fresh = [];
        const doneToday = [];
        for (const puzzle of this.puzzles) {
            if (isPuzzleDoneToday(puzzle.id)) doneToday.push(puzzle);
            else fresh.push(puzzle);
        }
        if (doneToday.length > 0) {
            this.puzzles = [...fresh, ...doneToday];
        }
    }

    startSession() {
        this._clearTimers();
        this._arrangePuzzles();
        this.results = {};
        this.stats = {
            solved: 0,
            failed: 0,
            hints: 0,
            mistakes: 0,
            total: this.puzzles.length,
        };
        this._loadPuzzle(0);
    }

    _clearTimers() {
        if (this._wrongTimer) {
            clearTimeout(this._wrongTimer);
            this._wrongTimer = null;
        }
        if (this._replyTimer) {
            clearTimeout(this._replyTimer);
            this._replyTimer = null;
        }
        if (this._advanceTimer) {
            clearTimeout(this._advanceTimer);
            this._advanceTimer = null;
        }
    }

    _loadPuzzle(index) {
        this._clearTimers();
        this.computerAnimation = null;
        if (this.puzzles.length === 0) {
            this.currentPuzzle = null;
            this.solutionMoves = [];
            this.solutionIndex = 0;
            this.status = "puzzle-empty";
            this.hint = null;
            this.feedback = null;
            this.typedMoveError = null;
            this.chessData.resetTree();
            this.notify();
            return;
        }
        const count = this.puzzles.length;
        const requested = Math.trunc(Number(index));
        const target = Number.isFinite(requested) ? requested : 0;
        if (target >= count) {
            this._completeList();
            return;
        }
        const clamped = Math.max(0, target);
        this.puzzleIndex = clamped;
        const puzzle = this.puzzles[clamped];
        this.currentPuzzle = puzzle;
        this.solutionMoves = puzzle.solutionMoves.map((move) => ({ ...move }));
        this.solutionIndex = 0;
        this._attemptRecorded = false;
        this._resultRecorded = false;
        this.hint = null;
        this.feedback = null;
        this.typedMoveError = null;
        this.chessData.startFen = puzzle.fen;
        this.chessData.resetTree();
        this.chessData.rebuildBoard();
        const turn = this.chessData.game.turn();
        this.userColor = turn === "b" ? "b" : "w";
        this.Orientation = this.userColor;
        this.status = "awaiting-user";
        this.notify();
    }

    _completeList() {
        this._clearTimers();
        this.computerAnimation = null;
        this.chessData.animation = null;
        this.hint = null;
        this.feedback = null;
        this.typedMoveError = null;
        this.status = "list-complete";
        this.notify();
    }

    _ensureAttemptRecorded() {
        if (!this.persist || this._attemptRecorded) return;
        if (!this.currentPuzzle) return;
        this._attemptRecorded = true;
        recordPuzzleAttempt(this.currentPuzzle);
    }

    _recordResult(result) {
        if (!this.persist || !this.currentPuzzle) return;
        this._ensureAttemptRecorded();
        this._resultRecorded = true;
        recordPuzzleResult(this.currentPuzzle, result);
    }

    _setResult(result) {
        if (!this.currentPuzzle) return;
        const id = this.currentPuzzle.id;
        const previous = this.results[id];
        if (previous === result) return;
        this.results = { ...this.results, [id]: result };
        const values = Object.values(this.results);
        this.stats = {
            ...this.stats,
            solved: values.filter((value) => value === "solved").length,
            failed: values.filter((value) => value === "failed").length,
        };
        if (result === "solved" || result === "failed") {
            this._recordResult(result);
        }
        this.notify();
    }

    nextPuzzle() {
        if (this.puzzles.length === 0) return;
        if (this.status === "list-complete") return;
        if (this.puzzleIndex >= this.puzzles.length - 1) {
            this._completeList();
            return;
        }
        this._loadPuzzle(this.puzzleIndex + 1);
    }

    previousPuzzle() {
        if (this.puzzles.length === 0) return;
        if (this.status === "list-complete") {
            this._loadPuzzle(this.puzzleIndex);
            return;
        }
        if (this.puzzleIndex <= 0) return;
        this._loadPuzzle(this.puzzleIndex - 1);
    }

    restartPuzzle() {
        if (this.puzzles.length === 0) return;
        this._loadPuzzle(this.puzzleIndex);
    }

    selectSquare(square) {
        if (this.status !== "awaiting-user") return;
        const piece = this.chessData.getPiece(square);
        if (!piece || piece.color !== this.chessData.game.turn()) return;
        this.chessData.selectSquare(square);
    }

    movePiece(from, to, promotion) {
        if (this.status !== "awaiting-user") return null;
        this.typedMoveError = null;
        this.feedback = null;
        this.computerAnimation = null;
        this.chessData.animation = null;
        this.chessData.lastMove = this.chessData.currentNode?.move ?? null;
        const legal = this.chessData.getLegalMoves(from) ?? [];
        const matching = legal.filter((move) => move.to === to);
        if (matching.length === 0) {
            this.chessData.clearSelection();
            this.notify();
            return null;
        }
        const expected = this.solutionMoves[this.solutionIndex];
        if (!expected) return null;
        this._ensureAttemptRecorded();
        const promotionMatches =
            !expected.promotion ||
            promotion === undefined ||
            String(promotion).toLowerCase() === expected.promotion;
        const isCorrect =
            expected.from === from &&
            expected.to === to &&
            promotionMatches;

        if (!isCorrect) {
            this.stats = {
                ...this.stats,
                mistakes: this.stats.mistakes + 1,
            };
            this.status = "wrong-move";
            this.feedback = {
                type: "wrong",
                message: "That is not the best move. Try again.",
            };
            this.hint = null;
            this.chessData.clearSelection();
            this._setResult("failed");
            this.notify();
            this._wrongTimer = setTimeout(() => {
                this._wrongTimer = null;
                if (this.status === "wrong-move") {
                    this.status = "awaiting-user";
                    this.notify();
                }
            }, 900);
            return null;
        }

        const chosenPromotion =
            promotion ?? expected.promotion ?? matching[0]?.promotion;
        const played = this.chessData.movePiece(from, to, chosenPromotion);
        if (!played) return null;
        this.hint = null;
        this.solutionIndex++;
        if (this.solutionIndex >= this.solutionMoves.length) {
            this._finishSolved();
            return played;
        }
        this.status = "opponent-replying";
        this.feedback = {
            type: "correct",
            message: "Correct! Watch the opponent's reply.",
        };
        this.notify();
        this._replyTimer = setTimeout(() => {
            this._replyTimer = null;
            this._playOpponentReply();
        }, 500);
        return played;
    }

    _playOpponentReply() {
        if (this.status !== "opponent-replying") return;
        const reply = this.solutionMoves[this.solutionIndex];
        if (!reply) {
            this._finishSolved();
            return;
        }
        this.computerAnimation = null;
        this.chessData.animation = null;
        const played = this.chessData.movePiece(
            reply.from,
            reply.to,
            reply.promotion,
        );
        this.computerAnimation = this.chessData.animation ?? null;
        if (!played) {
            this.feedback = {
                type: "wrong",
                message: "Could not play the opponent's reply.",
            };
            this.status = "awaiting-user";
            this.notify();
            return;
        }
        this.solutionIndex++;
        if (this.solutionIndex >= this.solutionMoves.length) {
            this._finishSolved();
            return;
        }
        this.feedback = null;
        this.status = "awaiting-user";
        this.notify();
    }

    _finishSolved() {
        this._clearTimers();
        this.hint = null;
        this.status = "solved";
        this.feedback = {
            type: "solved",
            message: "Solved!",
        };
        this._setResult("solved");
        this.notify();
        if (this.autoAdvance) {
            this._advanceTimer = setTimeout(() => {
                this._advanceTimer = null;
                if (this.status === "solved") this.nextPuzzle();
            }, 900);
        }
    }

    handleSquareClick(square) {
        if (this.status !== "awaiting-user") return;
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

    submitTypedMove(input) {
        if (this.status !== "awaiting-user") return false;
        const result = parseTypedMove(this.chessData.game.fen(), input);
        if (result.error) {
            this.typedMoveError = result.error;
            this.notify();
            return false;
        }
        this.typedMoveError = null;
        this.movePiece(
            result.move.from,
            result.move.to,
            result.move.promotion,
        );
        return true;
    }

    setAutoAdvance(enabled) {
        this.autoAdvance = !!enabled;
        clearTimeout(this._advanceTimer);
        this._advanceTimer = null;
        if (this.autoAdvance && this.status === "solved") {
            this._advanceTimer = setTimeout(() => {
                this._advanceTimer = null;
                if (this.status === "solved") this.nextPuzzle();
            }, 900);
        }
        this.notify();
    }

    requestHint() {
        if (this.status !== "awaiting-user") return;
        const expected = this.solutionMoves[this.solutionIndex];
        if (!expected) return;
        if (!this.hint) {
            this.stats = { ...this.stats, hints: this.stats.hints + 1 };
        }
        this.hint = {
            from: expected.from,
            to: expected.to,
            san: expected.san,
        };
        this.notify();
    }

    showSolution() {
        if (!this.currentPuzzle) return;
        if (this.status === "solved" || this.status === "solution") return;
        this._clearTimers();
        this.computerAnimation = null;
        this.chessData.animation = null;
        this._setResult("failed");
        const remaining = this.solutionMoves.slice(this.solutionIndex);
        for (const move of remaining) {
            const played = this.chessData.movePiece(
                move.from,
                move.to,
                move.promotion,
            );
            if (!played) break;
        }
        this.solutionIndex = this.solutionMoves.length;
        this.hint = null;
        this.status = "solution";
        this.feedback = {
            type: "solution",
            message: "The solution is shown on the board and below.",
        };
        this.notify();
    }

    getCurrentPuzzleLine() {
        const puzzle = this.currentPuzzle;
        if (!puzzle) return null;
        return {
            id: puzzle.id,
            title: puzzle.title,
            fen: puzzle.fen,
            moves: puzzle.solutionMoves.map((move) => move.san),
            themeLabel: puzzle.themeLabel,
            source: puzzle.source,
        };
    }

    getPuzzleView() {
        const puzzle = this.currentPuzzle;
        const solutionLine =
            this.status === "solved" || this.status === "solution"
                ? this.solutionMoves.map((move) => move.san).join(" ")
                : "";
        const totalUserMoves = Math.ceil(this.solutionMoves.length / 2);
        const userMovesPlayed = Math.min(
            totalUserMoves,
            Math.floor((this.solutionIndex + 1) / 2),
        );
        return {
            index: this.puzzleIndex,
            number: this.puzzles.length > 0 ? this.puzzleIndex + 1 : 0,
            total: this.puzzles.length,
            id: puzzle?.id ?? "",
            title: puzzle?.title ?? "",
            themeLabel: puzzle?.themeLabel ?? "",
            themes: puzzle ? [...puzzle.themes] : [],
            rating: puzzle?.rating ?? null,
            source: puzzle?.source ?? "",
            setId: this.setId,
            affectsRating: puzzle?.affectsRating === true,
            playerRating: getPuzzleStats().playerRating,
            ratedGames: getPuzzleStats().ratedGames,
            lastDelta: getPuzzleStats().lastDelta,
            sideToMove: this.userColor,
            sideToMoveLabel: this.userColor === "b" ? "Black" : "White",
            status: this.status,
            feedback: this.feedback ? { ...this.feedback } : null,
            hint: this.hint ? { ...this.hint } : null,
            solutionLine,
            userMovesPlayed,
            totalUserMoves,
            stats: { ...this.stats },
            isSolved: this.status === "solved",
            listComplete: this.status === "list-complete",
            canPrevious: this.puzzleIndex > 0,
            canShowSolution: !["solved", "solution", "list-complete", "puzzle-empty"].includes(
                this.status,
            ),
            autoAdvance: this.autoAdvance,
        };
    }

    dispose() {
        this._clearTimers();
        super.dispose();
    }
}

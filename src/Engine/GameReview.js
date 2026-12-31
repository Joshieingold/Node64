import StockfishEngine from "./StockfishEngine";
import {
    moveToUci,
    reviewMoveFromEngine,
    summarizeReviewMoves,
    terminalEvaluation,
    uciToSan,
} from "./analysis";
import { getEnginePreferences } from "../Workbench/enginePreferences";
import { classifyMoveWithRust } from "./rustChess";

function negateScoreValue(score) {
    if (!score) return null;
    return { type: score.type, value: -score.value };
}

function cloneCounts(counts = {}) {
    return { ...counts };
}

function cloneSummary(summary) {
    if (!summary) return null;
    const cloneBucket = (bucket) => ({
        ...bucket,
        counts: cloneCounts(bucket.counts),
    });
    return {
        white: cloneBucket(summary.white),
        black: cloneBucket(summary.black),
        totalMoves: summary.totalMoves,
    };
}

function cloneMove(move) {
    return {
        ...move,
        evalWhite: move.evalWhite ? { ...move.evalWhite } : null,
        evalBeforeMover: move.evalBeforeMover
            ? { ...move.evalBeforeMover }
            : null,
        pvSan: [...(move.pvSan ?? [])],
    };
}

/**
 * Deep Stockfish review of the active analysis tree's mainline. Runs its own
 * engine so live board analysis is not interrupted.
 */
export default class GameReview {
    constructor(onChange, getMainlineMoves) {
        this.onChange = onChange;
        this.getMainlineMoves = getMainlineMoves;
        this.status = "idle";
        this.error = "";
        this.depth = getEnginePreferences().reviewDepth;
        this.moves = [];
        this.summary = summarizeReviewMoves([]);
        this.progress = { current: 0, total: 0 };
        this.currentDepth = 0;
        this.engine = null;
        this.runId = 0;
        this._progressTimer = null;
        this._lastProgressEmit = 0;
    }

    _emit() {
        if (this.onChange) this.onChange();
    }

    _emitProgressThrottled() {
        const now =
            typeof performance !== "undefined" ? performance.now() : Date.now();
        const elapsed = now - this._lastProgressEmit;
        if (elapsed >= 90) {
            this._lastProgressEmit = now;
            this._emit();
            return;
        }
        if (this._progressTimer) return;
        this._progressTimer = setTimeout(() => {
            this._progressTimer = null;
            this._lastProgressEmit =
                typeof performance !== "undefined"
                    ? performance.now()
                    : Date.now();
            this._emit();
        }, Math.max(16, 90 - elapsed));
    }

    _clearTimers() {
        if (this._progressTimer) {
            clearTimeout(this._progressTimer);
            this._progressTimer = null;
        }
    }

    _disposeEngine(engine = this.engine) {
        if (this.engine === engine) this.engine = null;
        engine?.dispose();
    }

    start() {
        this.stop({ emit: false });
        const runId = ++this.runId;
        const moves = this.getMainlineMoves?.() ?? [];
        const preferences = getEnginePreferences();
        this.depth = preferences.reviewDepth;
        this.progress = { current: 0, total: moves.length };
        this.currentDepth = 0;
        this.error = "";
        this.moves = [];
        this.summary = summarizeReviewMoves([]);

        if (moves.length === 0) {
            this.status = "empty";
            this.error = "Add moves to the game before running a review.";
            this._emit();
            return;
        }

        this.status = "running";
        this._emit();
        const engine = new StockfishEngine({
            engineOptions: {
                MultiPV: 1,
                Hash: preferences.hashMb,
                "Skill Level": 20,
            },
        });
        this.engine = engine;
        this._run(runId, engine, moves, preferences).catch((error) => {
            if (runId !== this.runId) return;
            this.status = "error";
            this.error = error?.message ?? String(error);
            this.currentDepth = 0;
            this._clearTimers();
            this._disposeEngine(engine);
            this._emit();
        });
    }

    stop({ emit = true } = {}) {
        this.runId++;
        this._clearTimers();
        const engine = this.engine;
        this.engine = null;
        if (engine) {
            engine.dispose();
        }
        if (this.status === "running") {
            this.status = "stopped";
            this.currentDepth = 0;
            if (emit) this._emit();
        }
    }

    reset() {
        const hadState =
            this.status !== "idle" ||
            this.moves.length > 0 ||
            !!this.engine ||
            !!this.error;
        this.runId++;
        this._clearTimers();
        const engine = this.engine;
        this.engine = null;
        if (engine) engine.dispose();
        this.status = "idle";
        this.error = "";
        this.depth = getEnginePreferences().reviewDepth;
        this.moves = [];
        this.summary = summarizeReviewMoves([]);
        this.progress = { current: 0, total: 0 };
        this.currentDepth = 0;
        if (hadState) this._emit();
    }

    restore(moves = [], { depth } = {}) {
        this.runId++;
        this._clearTimers();
        const engine = this.engine;
        this.engine = null;
        if (engine) engine.dispose();
        const hadState =
            this.status !== "idle" ||
            this.moves.length > 0 ||
            !!this.error;
        this.moves = moves.map((move) => cloneMove(move));
        this.summary = summarizeReviewMoves(this.moves);
        this.status = this.moves.length > 0 ? "complete" : "idle";
        this.error = "";
        this.depth =
            depth ??
            getEnginePreferences().reviewDepth;
        this.progress = {
            current: this.moves.length,
            total: this.moves.length,
        };
        this.currentDepth = 0;
        if (hadState || this.moves.length > 0) this._emit();
    }

    dispose() {
        this.runId++;
        this._clearTimers();
        const engine = this.engine;
        this.engine = null;
        if (engine) engine.dispose();
    }

    async _run(runId, engine, moves, preferences) {
        await engine.start();
        if (runId !== this.runId) return;
        engine.configure({
            MultiPV: 1,
            Hash: preferences.hashMb,
            "Skill Level": 20,
        });

        const analyzePosition = async (fen) => {
            if (runId !== this.runId) return null;
            const terminal = terminalEvaluation(fen);
            if (terminal) {
                return {
                    score: terminal,
                    bestUci: null,
                    bestSan: null,
                    pvSan: [],
                    depth: 0,
                };
            }
            const result = await engine.analyze(
                fen,
                { depth: preferences.reviewDepth },
                {
                    onInfo: (snapshot) => {
                        if (runId !== this.runId) return;
                        const depth = snapshot.depth ?? 0;
                        if (depth !== this.currentDepth) {
                            this.currentDepth = depth;
                            this._emitProgressThrottled();
                        }
                    },
                },
            );
            if (runId !== this.runId || !result || result.stopped) return null;
            const bestUci = result.bestMoveUci;
            return {
                score: result.score ?? { type: "cp", value: 0 },
                bestUci,
                bestSan:
                    result.bestMoveSan ??
                    (bestUci ? uciToSan(fen, bestUci) : null),
                pvSan: result.pvSan ?? [],
                depth: result.depth ?? 0,
            };
        };

        let before = await analyzePosition(moves[0].fenBefore);
        if (!before || runId !== this.runId) return;

        for (let i = 0; i < moves.length; i++) {
            this.currentDepth = 0;
            const after = await analyzePosition(moves[i].fenAfter);
            if (!after || runId !== this.runId) return;
            const determination = await classifyMoveWithRust({
                fenBefore: moves[i].fenBefore,
                playedUci: moves[i].uci,
                before: before.score,
                afterMover: negateScoreValue(after.score),
                bestUci: before.bestUci,
            });
            if (runId !== this.runId) return;
            const reviewed = reviewMoveFromEngine({
                move: moves[i],
                before: before.score,
                afterRaw: after.score,
                bestUci: before.bestUci,
                bestSan: before.bestSan,
                pvSan: before.pvSan,
                determination,
            });
            this.moves = [...this.moves, reviewed];
            this.summary = summarizeReviewMoves(this.moves);
            this.progress = { current: i + 1, total: moves.length };
            this._emit();
            before = after;
        }

        if (runId !== this.runId) return;
        this.status = "complete";
        this.currentDepth = 0;
        this.progress = { current: moves.length, total: moves.length };
        this._emit();
        this._disposeEngine(engine);
    }

    getView() {
        return {
            status: this.status,
            error: this.error,
            depth: this.depth,
            currentDepth: this.currentDepth,
            progress: { ...this.progress },
            moves: this.moves.map(cloneMove),
            summary: cloneSummary(this.summary),
            running: !!this.engine,
        };
    }
}

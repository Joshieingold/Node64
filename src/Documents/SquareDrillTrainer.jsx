import StandardDocument from "./StandardDocument";

const STORAGE_KEY = "node64.training.squareDrillHighScores";
const FILES = "abcdefgh";
export const SQUARE_DRILL_DURATIONS = [30, 60, 120];
const DEFAULT_DURATION = 60;

function loadHighScores() {
    try {
        if (typeof localStorage === "undefined") return {};
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return {};
        const scores = {};
        for (const duration of SQUARE_DRILL_DURATIONS) {
            const value = Number(parsed[duration]);
            if (Number.isFinite(value) && value > 0) {
                scores[duration] = Math.floor(value);
            }
        }
        return scores;
    } catch {
        return {};
    }
}

function saveHighScores(scores) {
    try {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(scores));
        }
    } catch {
        // Ignore storage failures.
    }
}

function allSquares() {
    const squares = [];
    for (let rank = 8; rank >= 1; rank--) {
        for (const file of FILES) squares.push(`${file}${rank}`);
    }
    return squares;
}

const ALL_SQUARES = allSquares();

function randomSquare(exclude = "") {
    if (ALL_SQUARES.length <= 1) return ALL_SQUARES[0];
    let square = exclude;
    while (square === exclude) {
        square = ALL_SQUARES[Math.floor(Math.random() * ALL_SQUARES.length)];
    }
    return square;
}

export default class SquareDrillTrainer extends StandardDocument {
    constructor({ duration = DEFAULT_DURATION } = {}) {
        super();
        this.mode = "square-drill";
        this.userColor = "both";
        this.sourceTitle = "Timed Square Clicking";
        this.title = "Square Drill";
        this.status = "drill-ready";
        this.durations = [...SQUARE_DRILL_DURATIONS];
        this.duration = SQUARE_DRILL_DURATIONS.includes(Number(duration))
            ? Number(duration)
            : DEFAULT_DURATION;
        this.highScores = loadHighScores();
        this.score = 0;
        this.hits = 0;
        this.misses = 0;
        this.target = randomSquare();
        this.timeLeft = this.duration;
        this.feedback = null;
        this.newBest = false;
        this._feedbackId = 0;
        this._endAt = 0;
        this._timer = null;
        this.stats = {
            correct: 0,
            incorrect: 0,
            hints: 0,
            skipped: 0,
            linesCompleted: 0,
            totalLines: 0,
        };
        this.currentLineIndex = 0;
        this.currentLine = null;
        this.lineMoveIndex = 0;
        this.hint = null;
        this.typedMoveError = null;
        this.autoAdvance = false;
        this.shuffle = false;
    }

    get bestScore() {
        return this.highScores[this.duration] ?? 0;
    }

    startSession() {
        this.startDrill();
    }

    resetDrill() {
        this._stopTimer();
        this.status = "drill-ready";
        this.score = 0;
        this.hits = 0;
        this.misses = 0;
        this.target = randomSquare();
        this.timeLeft = this.duration;
        this.feedback = null;
        this.newBest = false;
        this.notify();
    }

    setDuration(seconds) {
        const next = Number(seconds);
        if (!SQUARE_DRILL_DURATIONS.includes(next)) return;
        this._stopTimer();
        this.duration = next;
        this.status = "drill-ready";
        this.score = 0;
        this.hits = 0;
        this.misses = 0;
        this.target = randomSquare();
        this.timeLeft = this.duration;
        this.feedback = null;
        this.newBest = false;
        this.notify();
    }

    startDrill() {
        this._stopTimer();
        this.score = 0;
        this.hits = 0;
        this.misses = 0;
        this.target = randomSquare();
        this.timeLeft = this.duration;
        this.feedback = null;
        this.newBest = false;
        this.stats.correct = 0;
        this.stats.incorrect = 0;
        this.status = "drill-running";
        this._endAt = Date.now() + this.duration * 1000;
        this._timer = setInterval(() => this._tick(), 100);
        this.notify();
    }

    _tick() {
        if (this.status !== "drill-running") return;
        const remaining = Math.max(0, (this._endAt - Date.now()) / 1000);
        this.timeLeft = remaining;
        if (remaining <= 0) {
            this._finish();
            return;
        }
        this.notify();
    }

    _finish() {
        this._stopTimer();
        this.timeLeft = 0;
        this.status = "drill-complete";
        const previous = this.bestScore;
        if (this.score > previous) {
            this.highScores = { ...this.highScores, [this.duration]: this.score };
            saveHighScores(this.highScores);
            this.newBest = true;
        }
        this.notify();
    }

    _stopTimer() {
        if (this._timer) {
            clearInterval(this._timer);
            this._timer = null;
        }
    }

    selectSquare() {
        // Square clicks are handled directly by handleSquareClick.
    }

    movePiece() {
        return null;
    }

    handleSquareClick(square) {
        if (this.status !== "drill-running") return;
        const correct = square === this.target;
        this.feedback = {
            id: ++this._feedbackId,
            result: correct ? "correct" : "wrong",
            square,
        };
        if (correct) {
            this.score++;
            this.hits++;
            this.stats.correct = this.hits;
            this.target = randomSquare(this.target);
        } else {
            this.misses++;
            this.stats.incorrect = this.misses;
        }
        this.notify();
    }

    dispose() {
        this._stopTimer();
        super.dispose();
    }
}

import StockfishEngine from "../Engine/StockfishEngine";
import { formatScore, scoreToWhitePov } from "../Engine/analysis";
import {
    getEnginePreferences,
    subscribeEnginePreferences,
} from "../Workbench/enginePreferences";

function emptyInfo() {
    return {
        depth: 0,
        seldepth: 0,
        evaluation: "--",
        score: null,
        bestMove: "--",
        bestMoveUci: null,
        pv: [],
        pvUci: [],
        lines: [],
        nodes: 0,
        nps: 0,
        time: 0,
    };
}

function statusLabel(status) {
    switch (status) {
        case "loading":
            return "Loading";
        case "ready":
            return "Ready";
        case "thinking":
            return "Thinking";
        case "error":
            return "Error";
        default:
            return "Offline";
    }
}

function uciOptions(preferences) {
    return {
        MultiPV: preferences.multiPv,
        Hash: preferences.hashMb,
        "Skill Level": preferences.skillLevel,
    };
}

function goOptions(preferences) {
    if (preferences.mode === "time") {
        return { movetime: preferences.moveTimeMs };
    }
    return { depth: preferences.depth };
}

function normalizeLine(line, turn) {
    const whiteScore = scoreToWhitePov(line.score, turn);
    return {
        multipv: line.multipv ?? 1,
        depth: line.depth ?? 0,
        seldepth: line.seldepth ?? 0,
        nodes: line.nodes ?? 0,
        nps: line.nps ?? 0,
        time: line.time ?? 0,
        score: whiteScore,
        rawScore: line.score ? { ...line.score } : null,
        evaluation: formatScore(whiteScore),
        pv: [...(line.pvSan ?? [])],
        pvUci: [...(line.pvUci ?? [])],
        bestMove: line.pvSan?.[0] ?? null,
        bestMoveUci: line.pvUci?.[0] ?? null,
    };
}

/**
 * Live Stockfish analysis for one board/document. Every document owns an
 * independent wrapper, so enabling Stockfish on several boards analyzes each
 * board's current position independently.
 */
export default class StockFishDocument {
    constructor(onChange, getFen) {
        this.onChange = onChange;
        this.getFen = getFen;
        this.enabled = false;
        this.status = "offline";
        this.engineStatus = statusLabel("offline");
        this.error = "";
        this.engineInfo = emptyInfo();
        this.engineOptions = getEnginePreferences();
        this.engine = null;
        this.currentFen = null;
        this.currentTurn = "w";
        this.updateTimer = null;
        this.searchToken = 0;
        this._unsubscribePreferences = subscribeEnginePreferences(() =>
            this._handlePreferencesChange(),
        );
    }

    _emit() {
        if (this.onChange) this.onChange();
    }

    _resetInfo() {
        this.engineInfo = emptyInfo();
    }

    isEnabled() {
        return this.enabled;
    }

    toggle() {
        if (this.enabled) {
            this.turnOffStockFish();
        } else {
            this.turnOnStockFish();
        }
    }

    restartStockFish() {
        this.turnOffStockFish();
        this.turnOnStockFish();
    }

    turnOnStockFish() {
        if (this.enabled) return;
        this.enabled = true;
        this.error = "";
        this.status = "loading";
        this.engineStatus = statusLabel("loading");
        this.engineOptions = getEnginePreferences();
        this._resetInfo();
        this._emit();

        const engine = new StockfishEngine({
            engineOptions: uciOptions(this.engineOptions),
        });
        this.engine = engine;
        this._ensureStarted(engine);
    }

    async _ensureStarted(engine) {
        try {
            await engine.start();
            if (this.engine !== engine || !this.enabled) return;
            this.status = "ready";
            this.engineStatus = statusLabel("ready");
            this._emit();
            const fen = this.getFen ? this.getFen() : null;
            if (fen) this.updateStockfish(fen);
        } catch (error) {
            if (this.engine !== engine || !this.enabled) return;
            this.status = "error";
            this.engineStatus = statusLabel("error");
            this.error = error?.message ?? String(error);
            this._emit();
        }
    }

    turnOffStockFish() {
        const wasActive = this.enabled || !!this.engine;
        this.enabled = false;
        this.searchToken++;
        clearTimeout(this.updateTimer);
        this.updateTimer = null;
        if (this.engine) {
            this.engine.dispose();
            this.engine = null;
        }
        this.status = "offline";
        this.engineStatus = statusLabel("offline");
        this.error = "";
        this.currentFen = null;
        this._resetInfo();
        if (wasActive) this._emit();
    }

    dispose() {
        this._unsubscribePreferences?.();
        this._unsubscribePreferences = null;
        this.enabled = false;
        this.searchToken++;
        clearTimeout(this.updateTimer);
        this.updateTimer = null;
        if (this.engine) {
            this.engine.dispose();
            this.engine = null;
        }
        this.status = "offline";
        this.engineStatus = statusLabel("offline");
        this._resetInfo();
    }

    updateStockfish(fen) {
        if (!this.enabled || !this.engine || !fen) return;
        this.currentFen = fen;
        clearTimeout(this.updateTimer);
        this.updateTimer = setTimeout(() => {
            this.updateTimer = null;
            this._startSearch(this.currentFen);
        }, 110);
    }

    _startSearch(fen) {
        if (!this.enabled || !this.engine || !fen) return;
        const engine = this.engine;
        const preferences = getEnginePreferences();
        this.engineOptions = preferences;
        const token = ++this.searchToken;
        this.currentTurn = fen.split(" ")[1] === "b" ? "b" : "w";
        this._resetInfo();
        this.status = "thinking";
        this.engineStatus = statusLabel("thinking");
        this.error = "";
        engine.configure(uciOptions(preferences));
        this._emit();

        engine
            .restartAnalysis(fen, goOptions(preferences), {
                onInfo: (snapshot) => {
                    if (token !== this.searchToken || this.engine !== engine) {
                        return;
                    }
                    this._applySnapshot(snapshot, this.currentTurn);
                    this._emit();
                },
            })
            .then((result) => {
                if (
                    token !== this.searchToken ||
                    this.engine !== engine ||
                    !result ||
                    result.stopped
                ) {
                    return;
                }
                this._applySnapshot(result, this.currentTurn);
                this.status = "ready";
                this.engineStatus = statusLabel("ready");
                this._emit();
            })
            .catch((error) => {
                if (token !== this.searchToken || this.engine !== engine) {
                    return;
                }
                this.status = "error";
                this.engineStatus = statusLabel("error");
                this.error = error?.message ?? String(error);
                this._emit();
            });
    }

    _applySnapshot(snapshot, turn) {
        const lines = (snapshot.lines ?? [])
            .map((line) => normalizeLine(line, turn))
            .sort((a, b) => a.multipv - b.multipv);
        const primary = lines[0] ?? null;
        const score = primary?.score ?? null;
        const bestMoveUci =
            snapshot.bestMoveUci ?? primary?.bestMoveUci ?? null;
        const bestMove =
            snapshot.bestMoveSan ??
            primary?.bestMove ??
            (snapshot.bestMoveUci ? snapshot.bestMoveUci : "--");
        const pv =
            snapshot.pvSan?.length > 0
                ? [...snapshot.pvSan]
                : [...(primary?.pv ?? [])];
        const pvUci =
            snapshot.pvUci?.length > 0
                ? [...snapshot.pvUci]
                : [...(primary?.pvUci ?? [])];
        this.engineInfo = {
            depth: snapshot.depth ?? primary?.depth ?? 0,
            seldepth: snapshot.seldepth ?? primary?.seldepth ?? 0,
            evaluation: formatScore(score),
            score,
            bestMove,
            bestMoveUci,
            pv,
            pvUci,
            lines,
            nodes: snapshot.nodes ?? primary?.nodes ?? 0,
            nps: snapshot.nps ?? primary?.nps ?? 0,
            time: snapshot.time ?? primary?.time ?? 0,
        };
    }

    _handlePreferencesChange() {
        const previous = this.engineOptions;
        const next = getEnginePreferences();
        this.engineOptions = next;
        if (!this.enabled || !this.engine) return;
        this.engine.configure(uciOptions(next));
        const searchChanged =
            previous.mode !== next.mode ||
            previous.depth !== next.depth ||
            previous.moveTimeMs !== next.moveTimeMs ||
            previous.multiPv !== next.multiPv ||
            previous.skillLevel !== next.skillLevel ||
            previous.hashMb !== next.hashMb;
        if (searchChanged) {
            const fen = (this.getFen ? this.getFen() : null) || this.currentFen;
            if (fen) this.updateStockfish(fen);
        } else {
            this._emit();
        }
    }

    getView() {
        const info = this.engineInfo;
        const lines = info.lines.map((line) => ({
            ...line,
            score: line.score ? { ...line.score } : null,
            rawScore: line.rawScore ? { ...line.rawScore } : null,
            pv: [...line.pv],
            pvUci: [...line.pvUci],
        }));
        return {
            enabled: this.enabled,
            status: this.engineStatus,
            statusKey: this.status,
            error: this.error,
            depth: info.depth,
            seldepth: info.seldepth,
            evaluation: info.evaluation,
            score: info.score ? { ...info.score } : null,
            bestMove: info.bestMove,
            bestMoveUci: info.bestMoveUci,
            pv: [...info.pv],
            pvUci: [...info.pvUci],
            lines,
            nodes: info.nodes,
            nps: info.nps,
            time: info.time,
            options: { ...this.engineOptions },
        };
    }
}

import {
    pvToSan,
    uciToSan,
} from "./analysis";

export const ENGINE_WORKER_URL = "/stockfish/stockfish-19-lite-single.js";

const EMPTY_RESULT = {
    fen: "",
    depth: 0,
    seldepth: 0,
    nodes: 0,
    nps: 0,
    time: 0,
    score: null,
    pvUci: [],
    pvSan: [],
    bestMoveUci: null,
    bestMoveSan: null,
    lines: [],
    stopped: true,
};

function parseInfoLine(line) {
    const tokens = line.trim().split(/\s+/);
    if (tokens[0] !== "info" || tokens[1] === "string") return null;
    const info = { multipv: 1 };
    for (let i = 1; i < tokens.length; i++) {
        const token = tokens[i];
        switch (token) {
            case "depth":
                info.depth = Number(tokens[++i]);
                break;
            case "seldepth":
                info.seldepth = Number(tokens[++i]);
                break;
            case "multipv":
                info.multipv = Math.max(
                    1,
                    Number(tokens[++i]) || 1,
                );
                break;
            case "nodes":
                info.nodes = Number(tokens[++i]);
                break;
            case "nps":
                info.nps = Number(tokens[++i]);
                break;
            case "time":
                info.time = Number(tokens[++i]);
                break;
            case "score": {
                const type = tokens[++i];
                const value = Number(tokens[++i]);
                if (
                    (type === "cp" || type === "mate") &&
                    Number.isFinite(value)
                ) {
                    info.score = { type, value };
                }
                if (
                    tokens[i + 1] === "lowerbound" ||
                    tokens[i + 1] === "upperbound"
                ) {
                    info.bound = tokens[++i];
                }
                break;
            }
            case "pv": {
                info.pvUci = tokens
                    .slice(i + 1)
                    .filter((move) =>
                        /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(move),
                    );
                i = tokens.length;
                break;
            }
            default:
                break;
        }
    }
    return info;
}

function buildGoCommand(options = {}) {
    if (Number.isFinite(options.depth) && options.depth > 0) {
        return `go depth ${Math.round(options.depth)}`;
    }
    if (Number.isFinite(options.movetime) && options.movetime > 0) {
        return `go movetime ${Math.round(options.movetime)}`;
    }
    if (Number.isFinite(options.nodes) && options.nodes > 0) {
        return `go nodes ${Math.round(options.nodes)}`;
    }
    return `go depth ${options.fallbackDepth ?? 16}`;
}

/**
 * Small UCI client for the bundled Stockfish WASM worker.
 *
 * Supports a long-lived live-analysis search (`restartAnalysis`) and
 * sequential awaited searches (`analyze`) for game review.
 */
export default class StockfishEngine {
    constructor(options = {}) {
        this.options = { ...(options.engineOptions ?? {}) };
        this.worker = null;
        this.status = "offline";
        this.ready = false;
        this.error = null;
        this._startPromise = null;
        this._started = false;
        this._uciSeen = false;
        this._sentOptions = new Map();
        this._search = null;
        this._restartVersion = 0;
        this._disposed = false;
    }

    start() {
        if (this._started) return Promise.resolve(this);
        if (this._startPromise) return this._startPromise;
        if (this._disposed) {
            return Promise.reject(new Error("Stockfish engine was disposed"));
        }
        this.status = "loading";
        this._startPromise = new Promise((resolve, reject) => {
            this._resolveStart = resolve;
            this._rejectStart = reject;
        });
        try {
            this.worker = new Worker(ENGINE_WORKER_URL);
            this.worker.onmessage = (event) => {
                this._handleMessage(event.data);
            };
            this.worker.onerror = (event) => {
                const message =
                    event?.message ||
                    "Could not load Stockfish. Check the engine assets.";
                this._fail(message);
            };
            this._send("uci");
        } catch (error) {
            this._fail(error?.message ?? String(error));
        }
        return this._startPromise;
    }

    configure(engineOptions = {}) {
        this.options = { ...this.options, ...engineOptions };
        if (this._uciSeen && !this._search) {
            this._applyOptions();
        }
    }

    async analyze(fen, goOptions = {}, callbacks = {}) {
        await this.start();
        if (this._search) {
            await this.stopSearch();
        }
        if (this._disposed) return { ...EMPTY_RESULT, fen, stopped: true };
        return this._beginSearch(fen, goOptions, callbacks);
    }

    restartAnalysis(fen, goOptions = {}, callbacks = {}) {
        const requestId = ++this._restartVersion;
        const previous = this._search ? this._search.promise : null;
        if (this._search) {
            this._search.stopped = true;
            this._send("stop");
        }
        return (async () => {
            await this.start();
            if (requestId !== this._restartVersion || this._disposed) {
                return null;
            }
            if (previous) {
                try {
                    await previous;
                } catch {
                    // The old search was intentionally interrupted.
                }
            }
            if (requestId !== this._restartVersion || this._disposed) {
                return null;
            }
            if (this._search) {
                await this.stopSearch();
                if (requestId !== this._restartVersion || this._disposed) {
                    return null;
                }
            }
            return this._beginSearch(fen, goOptions, callbacks);
        })();
    }

    stopSearch() {
        const search = this._search;
        if (!search) return Promise.resolve(null);
        if (!search.stopped) {
            search.stopped = true;
            this._send("stop");
        }
        return search.promise;
    }

    dispose() {
        this._disposed = true;
        this._restartVersion++;
        const search = this._search;
        this._search = null;
        if (search) {
            clearTimeout(search.infoTimer);
            search.resolve({ ...EMPTY_RESULT, fen: search.fen, stopped: true });
        }
        if (this._resolveStart) {
            const reject = this._rejectStart;
            this._resolveStart = null;
            this._rejectStart = null;
            reject?.(new Error("Stockfish engine was disposed"));
        }
        if (this.worker) {
            try {
                this.worker.onmessage = null;
                this.worker.onerror = null;
                this.worker.terminate();
            } catch {
                // Ignore termination errors.
            }
        }
        this.worker = null;
        this.ready = false;
        this._started = false;
        this._startPromise = null;
        this._uciSeen = false;
        this.status = "offline";
    }

    _send(command) {
        if (this.worker) this.worker.postMessage(command);
    }

    _setStatus(status, error = null) {
        this.status = status;
        this.error = error;
    }

    _fail(message) {
        const error = new Error(message);
        this._setStatus("error", message);
        if (!this._started && this._rejectStart) {
            const reject = this._rejectStart;
            this._rejectStart = null;
            this._resolveStart = null;
            reject(error);
        }
        const search = this._search;
        this._search = null;
        if (search?.reject) {
            clearTimeout(search.infoTimer);
            search.reject(error);
        }
    }

    _applyOptions(force = false) {
        for (const [name, value] of Object.entries(this.options)) {
            if (value === undefined || value === null) continue;
            const serialized = String(value);
            if (!force && this._sentOptions.get(name) === serialized) {
                continue;
            }
            this._sentOptions.set(name, serialized);
            this._send(`setoption name ${name} value ${serialized}`);
        }
    }

    _handleMessage(raw) {
        if (raw === null || raw === undefined) return;
        const text = String(raw);
        const lines = text.includes("\n") ? text.split(/\r?\n/) : [text];
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            if (line === "uciok") {
                this._uciSeen = true;
                this._applyOptions(true);
                this._send("isready");
                continue;
            }
            if (line === "readyok") {
                if (!this._started) {
                    this._started = true;
                    this.ready = true;
                    this._setStatus("ready");
                    this._send("ucinewgame");
                    const resolve = this._resolveStart;
                    this._resolveStart = null;
                    this._rejectStart = null;
                    resolve?.(this);
                }
                continue;
            }
            if (line.startsWith("info ")) {
                this._handleInfo(line);
                continue;
            }
            if (line.startsWith("bestmove")) {
                this._handleBestMove(line);
            }
        }
    }

    _handleInfo(line) {
        const search = this._search;
        if (!search) return;
        const info = parseInfoLine(line);
        if (!info) return;
        const multipv = info.multipv ?? 1;
        const previous = search.lines.get(multipv) ?? { multipv };
        const next = { ...previous };
        for (const key of [
            "depth",
            "seldepth",
            "nodes",
            "nps",
            "time",
        ]) {
            if (Number.isFinite(info[key])) next[key] = info[key];
        }
        if (info.score && !info.bound) {
            next.score = info.score;
        }
        if (info.pvUci?.length) {
            next.pvUci = info.pvUci;
        }
        search.lines.set(multipv, next);
        if (Number.isFinite(info.depth)) search.lastDepth = info.depth;
        if (Number.isFinite(info.nodes)) search.lastNodes = info.nodes;
        if (Number.isFinite(info.nps)) search.lastNps = info.nps;
        if (Number.isFinite(info.time)) search.lastTime = info.time;

        const snapshot = this._buildSnapshot(search);
        search.latestSnapshot = snapshot;
        if (search.callbacks.onInfo) {
            const now = performance.now();
            if (
                !search.infoTimer &&
                now - search.lastInfoAt >= 70
            ) {
                search.lastInfoAt = now;
                search.callbacks.onInfo(snapshot);
            } else if (!search.infoTimer) {
                const delay = Math.max(16, 70 - (now - search.lastInfoAt));
                search.infoTimer = setTimeout(() => {
                    search.infoTimer = null;
                    if (this._search === search && search.latestSnapshot) {
                        search.lastInfoAt = performance.now();
                        search.callbacks.onInfo?.(search.latestSnapshot);
                    }
                }, delay);
            }
        }
    }

    _buildSnapshot(search) {
        const lines = [...search.lines.values()]
            .sort((a, b) => (a.multipv ?? 1) - (b.multipv ?? 1))
            .map((line) => {
                const pvUci = [...(line.pvUci ?? [])];
                return {
                    multipv: line.multipv ?? 1,
                    depth: line.depth ?? 0,
                    seldepth: line.seldepth ?? 0,
                    nodes: line.nodes ?? 0,
                    nps: line.nps ?? 0,
                    time: line.time ?? 0,
                    score: line.score ? { ...line.score } : null,
                    pvUci,
                    pvSan: search.convertSan
                        ? pvToSan(search.fen, pvUci)
                        : [],
                };
            });
        const top = lines[0] ?? null;
        return {
            fen: search.fen,
            depth: top?.depth ?? search.lastDepth ?? 0,
            seldepth: top?.seldepth ?? 0,
            nodes: top?.nodes ?? search.lastNodes ?? 0,
            nps: top?.nps ?? search.lastNps ?? 0,
            time: top?.time ?? search.lastTime ?? 0,
            score: top?.score ?? null,
            pvUci: top?.pvUci ?? [],
            pvSan: top?.pvSan ?? [],
            bestMoveUci: search.bestMoveUci ?? top?.pvUci?.[0] ?? null,
            lines,
        };
    }

    _handleBestMove(line) {
        const match = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line);
        const search = this._search;
        if (!search) return;
        this._search = null;
        clearTimeout(search.infoTimer);
        const bestMoveUci =
            match?.[1] && match[1] !== "(none)" ? match[1] : null;
        search.bestMoveUci = bestMoveUci;
        this._setStatus("ready");
        const snapshot = this._buildSnapshot(search);
        const pvSan = snapshot.pvSan.length
            ? snapshot.pvSan
            : pvToSan(search.fen, snapshot.pvUci);
        const result = {
            ...snapshot,
            bestMoveUci,
            bestMoveSan: bestMoveUci
                ? uciToSan(search.fen, bestMoveUci)
                : null,
            pvSan,
            stopped: search.stopped,
        };
        search.resolve(result);
    }

    _beginSearch(fen, goOptions, callbacks) {
        let resolve;
        let reject;
        const promise = new Promise((res, rej) => {
            resolve = res;
            reject = rej;
        });
        const search = {
            fen,
            goOptions,
            callbacks,
            convertSan: callbacks.convertSan !== false,
            lines: new Map(),
            bestMoveUci: null,
            stopped: false,
            resolve,
            reject,
            promise,
            lastInfoAt: 0,
            infoTimer: null,
            latestSnapshot: null,
            lastDepth: 0,
            lastNodes: 0,
            lastNps: 0,
            lastTime: 0,
        };
        this._search = search;
        this._setStatus("thinking");
        this._applyOptions();
        this._send(`position fen ${fen}`);
        this._send(buildGoCommand(goOptions));
        return promise;
    }
}

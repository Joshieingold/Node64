import { backend } from "../Services/backend";
import { Commands } from "../Commands";
import { computePlayerStats } from "../../Documents/Utils/PlayerStats";
import { DocumentController } from "./DocumentController";

export class AnalysisController extends DocumentController {
    constructor(options) {
        super({
            ...options,
            type: "analysis",
            title: options.title ?? "Untitled Analysis",
        });
        this.extraStatsFiles = new Map();
    }

    _normalizePath(path) {
        return String(path ?? "").replace(/\\/g, "/");
    }

    _fileName(path) {
        const normalized = this._normalizePath(path);
        return normalized.slice(normalized.lastIndexOf("/") + 1) || normalized;
    }

    async _loadStatsFile(path) {
        const key = this._normalizePath(path);
        const entry = this.extraStatsFiles.get(key);
        if (!entry) return;
        entry.loading = true;
        entry.error = null;
        this.emit();
        try {
            const games = await backend.loadDatabase(key);
            entry.games = (games ?? []).map((game, index) => ({
                headers: game.headers ?? {},
                movetext: game.movetext ?? "",
                sourceGameIndex: index,
            }));
            entry.loading = false;
            entry.error = null;
        } catch (err) {
            entry.games = [];
            entry.loading = false;
            entry.error = err?.message ?? String(err);
        }
        this.emit();
    }

    async _addStatsFiles(paths) {
        const primaryPath = this._normalizePath(this.document.fileData?.path);
        const added = [];
        for (const rawPath of paths ?? []) {
            const path = this._normalizePath(rawPath);
            if (!path || path === primaryPath) continue;
            if (this.extraStatsFiles.has(path)) continue;
            this.extraStatsFiles.set(path, {
                path,
                name: this._fileName(path),
                games: [],
                loading: true,
                error: null,
            });
            added.push(path);
        }
        if (added.length === 0) return;
        this.emit();
        await Promise.all(added.map((path) => this._loadStatsFile(path)));
    }

    _openStatsGame({ sourcePath, sourceGameIndex }) {
        const index = Number(sourceGameIndex) || 0;
        const primaryPath = this._normalizePath(this.document.fileData?.path);
        const path = this._normalizePath(sourcePath);
        if (!path || path === primaryPath) {
            super.dispatch(Commands.GAME_SELECT, { index });
            return;
        }
        this.onIntent(Commands.OPEN_GAME_AT, {
            path,
            index,
            source: this,
        });
    }

    async dispatch(type, payload = {}) {
        switch (type) {
            case Commands.STATS_ADD_FILES:
                await this._addStatsFiles(payload.paths ?? []);
                return;
            case Commands.STATS_REMOVE_FILE:
                this.extraStatsFiles.delete(this._normalizePath(payload.path));
                this.emit();
                return;
            case Commands.STATS_RELOAD:
                await Promise.all(
                    [...this.extraStatsFiles.keys()].map((path) =>
                        this._loadStatsFile(path),
                    ),
                );
                return;
            case Commands.STATS_OPEN_GAME:
                this._openStatsGame(payload);
                return;
            default:
                super.dispatch(type, payload);
        }
    }

    getView() {
        const base = super.getView();
        const doc = this.document;
        const primaryPath = this._normalizePath(doc.fileData?.path);
        const primaryName =
            doc.fileData?.fileName || base.title || "Current PGN";
        const currentGames = doc.getGameRecordsForStats
            ? doc.getGameRecordsForStats()
            : [];
        const records = currentGames.map((game) => ({
            ...game,
            sourcePath: primaryPath,
            sourceName: primaryName,
        }));
        const sources = [
            {
                path: primaryPath,
                name: primaryName,
                isPrimary: true,
                gameCount: currentGames.length,
                loading: false,
                error: null,
            },
        ];

        for (const entry of this.extraStatsFiles.values()) {
            if (entry.path === primaryPath) continue;
            sources.push({
                path: entry.path,
                name: entry.name,
                isPrimary: false,
                gameCount: entry.games.length,
                loading: entry.loading,
                error: entry.error,
            });
            for (const game of entry.games) {
                records.push({
                    ...game,
                    sourcePath: entry.path,
                    sourceName: entry.name,
                });
            }
        }

        return {
            ...base,
            stats: {
                ...computePlayerStats(records),
                sources,
            },
        };
    }
}

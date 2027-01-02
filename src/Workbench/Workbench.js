import { Chess } from "chess.js";
import {
    backend,
    baseName,
    kindFromFileName,
    parentDirectory,
} from "./Services/backend";
import AnalysisDocument from "../Documents/AnalysisDocument";
import RepertoireTrainer from "../Documents/RepertoireTrainer";
import SquareDrillTrainer from "../Documents/SquareDrillTrainer";
import PlayVsEngineTrainer from "../Documents/PlayVsEngineTrainer";
import BlindfoldStoryTrainer from "../Documents/BlindfoldStoryTrainer";
import PuzzleTrainer from "../Documents/PuzzleTrainer";
import {
    FAILED_PUZZLE_SET_ID,
    addUserPuzzle,
    getActiveSetId,
    getPuzzleSetList,
    getPuzzleSetPuzzles,
    getPuzzleStats,
    saveLichessPuzzles,
    setActiveSetId as setStoredPuzzleSetId,
} from "../Documents/PuzzleStore";
import {
    fetchLichessNextPuzzle,
    fetchLichessPuzzleBatch,
    lichessAngleLabel,
} from "./Services/lichessPuzzles";
import { AnalysisController } from "./Controllers/AnalysisController";
import { RepertoireController } from "./Controllers/RepertoireController";
import { TrainingController } from "./Controllers/TrainingController";
import { ReviewController } from "./Controllers/ReviewController";
import { findNode } from "./Controllers/DocumentController";
import { Commands } from "./Commands";
import { copyText, readText } from "./clipboard";
import { formatPgnText } from "../Documents/Utils/PgnFormat";
import { getTrainingPreferences } from "./trainingPreferences";
import {
    EXTERNAL_GAME_SOURCES,
    fetchExternalGameList,
    fetchGamePgn,
    normalizeExternalUsername,
    normalizeGameLimit,
    suggestedImportFileName,
} from "./Services/gameImport";
import { summarizeReviewMoves } from "../Engine/analysis";
import {
    getDatabasePreferences,
    updateDatabasePreferences,
} from "./databasePreferences";

const MAX_LOG_ENTRIES = 100;
const START_POSITION_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function extractLineMoves(movetext) {
    const cleaned = String(movetext ?? "")
        .replace(/\{[^}]*\}/g, " ")
        .replace(/;[^\n]*/g, " ")
        .replace(/\([^()]*\)/g, " ")
        .replace(/\$\d+/g, " ");
    const moves = [];
    for (const raw of cleaned.split(/\s+/)) {
        if (!raw) continue;
        const token = raw.replace(/^\d+\.+/, "").replace(/[!?]+$/, "");
        if (!token || /^\.+$/.test(token)) continue;
        if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
        moves.push(token);
    }
    return moves;
}

/**
 * Application state and command dispatcher. Knows about documents and Rust
 * services; React components only consume its immutable snapshots and call
 * its commands.
 */
export class Workbench {
    constructor() {
        this.tabs = [];
        this.activeTabId = null;
        let sidebarWidth = 250;
        try {
            const saved = Number(
                typeof localStorage !== "undefined"
                    ? localStorage.getItem("node64.sidebarWidth")
                    : null,
            );
            if (Number.isFinite(saved) && saved >= 180) {
                sidebarWidth = Math.min(600, Math.max(180, saved));
            }
        } catch {
            // Ignore storage failures.
        }
        this.sidebar = { visible: true, view: "explorer", width: sidebarWidth };
        this.panel = { visible: false, view: "output" };
        this.annotationEditor = null;
        this._annotationPrevPanel = null;
        this._viewCache = null;
        this.suggestionCache = new Map();
        this.status = { message: "Ready", isError: false };
        this.workspaceRoot = "";
        this.explorerRevision = 0;
        this.quickOpen = false;
        this.settingsOpen = false;
        this.databasesDir = "";
        this.databases = [];
        this.selectedDatabase = "";
        this.databaseRevision = 0;
        this.databaseManagerOpen = false;
        this.externalImportOpen = false;
        this.databaseImporting = false;
        this.puzzleCreateOpen = false;
        this.puzzleCreateSourceTabId = null;
        this.logs = [];
        this.listeners = new Set();
        this.controllerUnsubscribes = new Map();
        this.snapshot = this._buildSnapshot();
    }

    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getSnapshot = () => this.snapshot;

    _notify() {
        this.snapshot = this._buildSnapshot();
        for (const listener of this.listeners) listener();
    }

    _buildSnapshot() {
        const active = this._activeController();
        let view = null;
        if (active) {
            if (this._viewCache?.controller === active) {
                view = this._viewCache.view;
            } else {
                view = active.getView();
                this._viewCache = { controller: active, view };
            }
        }
        return {
            tabs: this.tabs.map((c) => ({
                id: c.id,
                type: c.type,
                title: c.title,
                path: c.path,
                dirty: c.type === "training" ? false : c.dirty,
            })),
            activeTabId: this.activeTabId,
            sidebar: { ...this.sidebar },
            panel: { ...this.panel, entries: [...this.logs] },
            annotationEditor: this.annotationEditor
                ? { ...this.annotationEditor }
                : null,
            status: { ...this.status },
            workspaceRoot: this.workspaceRoot,
            explorerRevision: this.explorerRevision,
            quickOpen: this.quickOpen,
            settingsOpen: this.settingsOpen,
            databasesDir: this.databasesDir,
            databases: this.databases.map((database) => ({ ...database })),
            selectedDatabase: this.selectedDatabase,
            databaseRevision: this.databaseRevision,
            databaseManagerOpen: this.databaseManagerOpen,
            externalImportOpen: this.externalImportOpen,
            databaseImporting: this.databaseImporting,
            puzzleCreateOpen: this.puzzleCreateOpen,
            puzzleCreate: this._puzzleCreateSnapshot(),
            view,
        };
    }

    _activeController() {
        return this.tabs.find((tab) => tab.id === this.activeTabId) ?? null;
    }

    _puzzleCreateSnapshot() {
        const sources = this.tabs
            .filter((tab) => tab.type === "analysis" && tab.document)
            .map((tab) => {
                let fen = "";
                try {
                    fen = tab.document._getCurrentFen?.() ?? "";
                } catch {
                    fen = "";
                }
                let sideToMove = "";
                try {
                    sideToMove =
                        tab.document.chessData?.game?.turn?.() ?? "";
                } catch {
                    sideToMove = "";
                }
                return {
                    id: tab.id,
                    title: tab.title,
                    fen,
                    sideToMove,
                };
            })
            .filter((source) => source.fen);
        return {
            open: this.puzzleCreateOpen,
            sourceTabId: this.puzzleCreateSourceTabId,
            sources,
            sets: getPuzzleSetList().filter((set) => set.kind !== "failed"),
            stats: getPuzzleStats(),
        };
    }

    _puzzleTrainerController() {
        const active = this._activeController();
        if (active?.type === "training" && active.document?.mode === "puzzle") {
            return active;
        }
        for (let index = this.tabs.length - 1; index >= 0; index--) {
            const tab = this.tabs[index];
            if (tab.type === "training" && tab.document?.mode === "puzzle") {
                return tab;
            }
        }
        return null;
    }

    _findByPath(path) {
        return this.tabs.find((tab) => tab.path && tab.path === path) ?? null;
    }

    _addTab(controller) {
        const unsubscribe = controller.subscribe(() => {
            this._viewCache = null;
            this._notify();
        });
        this.controllerUnsubscribes.set(controller.id, unsubscribe);
        this.tabs.push(controller);
        this.activeTabId = controller.id;
        this._viewCache = null;
        this._notify();
        return controller;
    }

    log(message) {
        const time = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
        });
        this.logs = [...this.logs, `[${time}] ${message}`].slice(-MAX_LOG_ENTRIES);
        this._notify();
    }

    setStatus(message, isError = false) {
        this.status = { message, isError };
        this._notify();
    }

    async _handleError(action, error) {
        const message = `${action}: ${error?.message ?? error}`;
        this.setStatus(message, true);
        this.log(message);
    }

    async initialize() {
        try {
            this.workspaceRoot = await backend.getWorkspaceRoot();
            this.databasesDir = await backend.getDatabasesDir();
            await this.refreshDatabases({ restoreDefault: true });
            this.setStatus(`Workspace: ${this.workspaceRoot}`);
        } catch (err) {
            await this._handleError("Cannot initialize workspace", err);
        }
    }

    // -- Chess databases --------------------------------------------------

    async refreshDatabases({ restoreDefault = false } = {}) {
        if (!this.databasesDir) return [];
        try {
            const list = await backend.n64ListDatabases(this.databasesDir);
            this.databases = list ?? [];
            if (restoreDefault) {
                const preferred =
                    getDatabasePreferences().defaultDatabase || "";
                this.selectedDatabase = "";
                if (
                    preferred &&
                    this.databases.some((db) => db.name === preferred)
                ) {
                    try {
                        await backend.n64OpenDatabase(
                            this.databasesDir,
                            preferred,
                        );
                        this.selectedDatabase = preferred;
                    } catch (err) {
                        await this._handleError(
                            "Cannot open default database",
                            err,
                        );
                    }
                }
            } else if (
                this.selectedDatabase &&
                !this.databases.some(
                    (db) => db.name === this.selectedDatabase,
                )
            ) {
                this.selectedDatabase = "";
                try {
                    await backend.n64CloseDatabase();
                } catch {
                    // Ignore close failures when the database disappeared.
                }
            }
            this.suggestionCache.clear();
            this.databaseRevision++;
            this._notify();
            return this.databases;
        } catch (err) {
            await this._handleError("Cannot list databases", err);
            return [];
        }
    }

    async setDefaultDatabase(name) {
        const requested = String(name ?? "").trim();
        const target = this.databases.some((db) => db.name === requested)
            ? requested
            : "";
        if (target === this.selectedDatabase) {
            updateDatabasePreferences({ defaultDatabase: target });
            this._notify();
            return true;
        }
        try {
            if (target) {
                await backend.n64OpenDatabase(this.databasesDir, target);
            } else {
                await backend.n64CloseDatabase();
            }
        } catch (err) {
            await this._handleError("Cannot open database", err);
            return false;
        }
        this.selectedDatabase = target;
        this.suggestionCache.clear();
        updateDatabasePreferences({ defaultDatabase: target });
        this.databaseRevision++;
        this.log(
            target
                ? `Selected database ${target}`
                : "Cleared selected database",
        );
        this._notify();
        return true;
    }

    setDatabaseManagerOpen(open) {
        this.databaseManagerOpen = !!open;
        if (open && this.settingsOpen) this.settingsOpen = false;
        if (open && this.externalImportOpen) this.externalImportOpen = false;
        this._notify();
    }

    setExternalImportOpen(open) {
        this.externalImportOpen = !!open;
        if (open && this.settingsOpen) this.settingsOpen = false;
        if (open && this.databaseManagerOpen) this.databaseManagerOpen = false;
        this._notify();
    }

    async createDatabase(name) {
        const trimmed = String(name ?? "").trim();
        if (!trimmed) return false;
        try {
            await backend.n64CreateDatabase(this.databasesDir, trimmed);
            await this.refreshDatabases();
            const selected = await this.setDefaultDatabase(trimmed);
            if (selected) {
                this.log(`Created database ${trimmed}`);
                this.setStatus(`Created database ${trimmed}`);
            }
            return selected;
        } catch (err) {
            await this._handleError("Cannot create database", err);
            return false;
        }
    }

    async renameDatabase(oldName, newName) {
        const trimmed = String(newName ?? "").trim();
        if (!oldName || !trimmed || trimmed === oldName) return false;
        try {
            await backend.n64RenameDatabase(
                this.databasesDir,
                oldName,
                trimmed,
            );
            if (this.selectedDatabase === oldName) {
                this.selectedDatabase = trimmed;
            }
            if (
                getDatabasePreferences().defaultDatabase === oldName
            ) {
                updateDatabasePreferences({ defaultDatabase: trimmed });
            }
            await this.refreshDatabases();
            this.log(`Renamed database ${oldName} → ${trimmed}`);
            this.setStatus(`Renamed database to ${trimmed}`);
            return true;
        } catch (err) {
            await this._handleError("Cannot rename database", err);
            return false;
        }
    }

    async deleteDatabase(name) {
        if (!name) return false;
        try {
            await backend.n64DeleteDatabase(this.databasesDir, name);
            if (this.selectedDatabase === name) {
                this.selectedDatabase = "";
            }
            if (getDatabasePreferences().defaultDatabase === name) {
                updateDatabasePreferences({ defaultDatabase: "" });
            }
            await this.refreshDatabases();
            this.log(`Deleted database ${name}`);
            this.setStatus(`Deleted database ${name}`);
            return true;
        } catch (err) {
            await this._handleError("Cannot delete database", err);
            return false;
        }
    }

    async importFilesToDatabase(paths, databaseName = null) {
        const uniquePaths = [
            ...new Set((paths ?? []).filter(Boolean)),
        ];
        if (uniquePaths.length === 0) return null;
        if (databaseName && databaseName !== this.selectedDatabase) {
            const selected = await this.setDefaultDatabase(databaseName);
            if (!selected) return null;
        }
        if (!this.selectedDatabase) {
            this.setStatus("Create or select a database first", true);
            return null;
        }
        this.databaseImporting = true;
        this._notify();
        let imported = 0;
        let skippedDuplicates = 0;
        let failed = 0;
        const errors = [];
        for (const path of uniquePaths) {
            try {
                const summary = await backend.n64ImportPgnFile(path);
                imported += summary?.imported ?? 0;
                skippedDuplicates += summary?.skippedDuplicates ?? 0;
                failed += summary?.failed ?? 0;
                if (summary?.errors?.length) {
                    errors.push(...summary.errors);
                }
            } catch (err) {
                failed++;
                errors.push(
                    `${baseName(path) || path}: ${err?.message ?? err}`,
                );
            }
        }
        this.databaseImporting = false;
        await this.refreshDatabases();
        const parts = [
            `Imported ${imported} game${imported === 1 ? "" : "s"}`,
        ];
        if (skippedDuplicates > 0) {
            parts.push(`${skippedDuplicates} duplicate skipped`);
        }
        if (failed > 0) parts.push(`${failed} failed`);
        const message = `${this.selectedDatabase}: ${parts.join(", ")}`;
        this.log(message);
        for (const error of errors.slice(0, 5)) {
            this.log(`Import error: ${error}`);
        }
        this.setStatus(message, failed > 0 && imported === 0);
        return { imported, skippedDuplicates, failed, errors };
    }

    async importFilesToDatabaseWithDialog(databaseName = null) {
        const target = databaseName || this.selectedDatabase;
        if (!target) {
            this.setStatus("Create or select a database first", true);
            this.setDatabaseManagerOpen(true);
            return null;
        }
        try {
            const { open } = await import("@tauri-apps/plugin-dialog");
            const selection = await open({
                multiple: true,
                filters: [
                    {
                        name: "PGN files",
                        extensions: ["pgn", "dbpgn", "rpgn"],
                    },
                ],
            });
            if (!selection) return null;
            const paths = Array.isArray(selection) ? selection : [selection];
            if (paths.length === 0) return null;
            return await this.importFilesToDatabase(paths, target);
        } catch (err) {
            await this._handleError("Cannot choose PGN files", err);
            return null;
        }
    }

    async importPgnTextToDatabase(
        pgnText,
        databaseName = null,
        source = "external-import",
    ) {
        if (!String(pgnText ?? "").trim()) {
            throw new Error("There are no PGN games to import.");
        }
        if (databaseName && databaseName !== this.selectedDatabase) {
            const selected = await this.setDefaultDatabase(databaseName);
            if (!selected) {
                throw new Error(`Could not open database "${databaseName}".`);
            }
        }
        if (!this.selectedDatabase) {
            throw new Error("Choose or create a database first.");
        }
        this.databaseImporting = true;
        this._notify();
        let summary;
        try {
            summary = await backend.n64ImportPgnText(
                pgnText,
                source || "external-import",
            );
        } finally {
            this.databaseImporting = false;
            this._notify();
        }
        await this.refreshDatabases();
        const imported = summary?.imported ?? 0;
        const skipped = summary?.skippedDuplicates ?? 0;
        const failed = summary?.failed ?? 0;
        const parts = [`Imported ${imported} game${imported === 1 ? "" : "s"}`];
        if (skipped > 0) parts.push(`${skipped} duplicate skipped`);
        if (failed > 0) parts.push(`${failed} failed`);
        const message = `${this.selectedDatabase}: ${parts.join(", ")}`;
        this.log(message);
        for (const error of (summary?.errors ?? []).slice(0, 5)) {
            this.log(`Import error: ${error}`);
        }
        this.setStatus(message, failed > 0 && imported === 0);
        if (failed > 0 && imported === 0) {
            throw new Error(message);
        }
        return { ...summary, databaseName: this.selectedDatabase, message };
    }

    async savePgnTextToFile(pgnText, suggestedName = "imported-games.pgn") {
        const contents = String(pgnText ?? "").trim();
        if (!contents) throw new Error("There are no PGN games to save.");
        try {
            const { save } = await import("@tauri-apps/plugin-dialog");
            const defaultPath = this.workspaceRoot
                ? `${this.workspaceRoot}/${suggestedName}`
                : suggestedName;
            const selected = await save({
                defaultPath,
                filters: [{ name: "PGN files", extensions: ["pgn"] }],
            });
            if (!selected) return { cancelled: true };
            const path = /\.pgn$/i.test(selected)
                ? selected
                : `${selected}.pgn`;
            await backend.writeTextFile(path, `${contents}\n`);
            this.refreshExplorer();
            const message = `Saved ${baseName(path)}`;
            this.log(message);
            this.setStatus(message);
            return { cancelled: false, path, message };
        } catch (err) {
            throw new Error(
                `Cannot save PGN: ${err?.message ?? err}`,
            );
        }
    }

    _openExternalAnalysisRecord(chosen, { site = "", username = "" } = {}) {
        const headers = chosen.headers ?? {};
        const doc = new AnalysisDocument(() => {});
        doc.loadPgnRecord({
            headers,
            movetext: chosen.movetext ?? "",
        });
        const white = String(headers.whiteName ?? "").trim() || "?";
        const black = String(headers.blackName ?? "").trim() || "?";
        const siteLabel =
            EXTERNAL_GAME_SOURCES[site]?.label ?? String(site ?? "").trim();
        const user = normalizeExternalUsername(username);
        const sourceLabel = [siteLabel, user].filter(Boolean).join(" ");
        const title = sourceLabel
            ? `${white} vs ${black} (${sourceLabel})`
            : `${white} vs ${black}`;
        const controller = new AnalysisController({
            id: crypto.randomUUID(),
            title,
            document: doc,
            onIntent: this._onIntent,
        });
        return { controller: this._addTab(controller), title };
    }

    openRandomAnalysisFromRecords(records, { site = "", username = "" } = {}) {
        const valid = (records ?? []).filter(
            (record) =>
                String(record?.movetext ?? "").trim().length > 0 &&
                String(record.movetext).trim() !== "*",
        );
        if (valid.length === 0) {
            throw new Error("There are no complete games to open.");
        }
        const chosen = valid[Math.floor(Math.random() * valid.length)];
        const opened = this._openExternalAnalysisRecord(chosen, {
            site,
            username,
        });
        const message = `Opened random game: ${opened.title}`;
        this.log(message);
        this.setStatus(message);
        return { ...opened, total: valid.length };
    }

    async _externalRecords(game) {
        const pgn = await fetchGamePgn(game);
        if (!String(pgn ?? "").trim()) {
            throw new Error("This game has no PGN available.");
        }
        const records = (await backend.parsePgnText(pgn)) ?? [];
        if (records.length === 0) {
            throw new Error("Could not parse the selected game.");
        }
        return records;
    }

    _recordForStory(record, game = null) {
        const headers = record?.headers ?? {};
        return {
            white: headers.whiteName ?? game?.white ?? "",
            black: headers.blackName ?? game?.black ?? "",
            event: headers.event ?? game?.event ?? "",
            date: headers.date ?? game?.date ?? "",
            startFen: headers.fen ?? "",
            movetext: record?.movetext ?? "",
            pgn: "",
        };
    }

    async listExternalGames({
        site = "lichess",
        username = "",
        filters = {},
        limit = 100,
    } = {}) {
        try {
            const normalizedSite = String(site).toLowerCase();
            if (!EXTERNAL_GAME_SOURCES[normalizedSite]) {
                throw new Error("Choose Chess.com or Lichess.");
            }
            const user = normalizeExternalUsername(username);
            if (!user) throw new Error("Enter a username.");
            const max = normalizeGameLimit(limit, normalizedSite);
            if (!max) {
                const config = EXTERNAL_GAME_SOURCES[normalizedSite];
                throw new Error(
                    `Enter a whole number of games from ${config.minLimit} to ${config.maxLimit}.`,
                );
            }
            this.setStatus(
                `Finding ${EXTERNAL_GAME_SOURCES[normalizedSite].label} games for ${user}…`,
            );
            const games = await fetchExternalGameList({
                site: normalizedSite,
                username: user,
                filters,
                limit: max,
            });
            const message = `Found ${games.length} game${
                games.length === 1 ? "" : "s"
            } for ${user} on ${EXTERNAL_GAME_SOURCES[normalizedSite].label}`;
            this.setStatus(message);
            this.log(message);
            return games;
        } catch (err) {
            const message = err?.message ?? String(err);
            this.setStatus(message, true);
            this.log(message);
            throw new Error(message);
        }
    }

    async openExternalGame(game, { site = null, username = "" } = {}) {
        try {
            if (!game) throw new Error("No game selected.");
            const records = await this._externalRecords(game);
            const opened = this._openExternalAnalysisRecord(records[0], {
                site: site ?? game.site,
                username,
            });
            const message = `Opened ${opened.title}`;
            this.log(message);
            this.setStatus(message);
            return opened.controller;
        } catch (err) {
            await this._handleError("Cannot open external game", err);
            return null;
        }
    }

    async playExternalGameLine(game) {
        try {
            if (!game) throw new Error("No game selected.");
            const records = await this._externalRecords(game);
            const lineMoves = extractLineMoves(records[0]?.movetext ?? "");
            if (lineMoves.length === 0) {
                throw new Error("This game has no moves to play.");
            }
            const players =
                [game.white, game.black].filter(Boolean).join(" vs ") ||
                "External game";
            return this.startPlayVsEngine({
                fen: START_POSITION_FEN,
                userColor: "w",
                lineMoves,
                lineLabel: `${lineMoves.length} moves`,
                title: players,
            });
        } catch (err) {
            await this._handleError("Cannot play external game line", err);
            return null;
        }
    }

    async startExternalBlindfoldStory(game) {
        try {
            if (!game) throw new Error("No game selected.");
            const records = await this._externalRecords(game);
            const record = this._recordForStory(records[0], game);
            return this._addBlindfoldStoryRecord(record);
        } catch (err) {
            await this._handleError("Cannot start blindfold story", err);
            return null;
        }
    }

    async importExternalSelection(games, {
        site = "lichess",
        username = "",
        destination = "database",
        databaseName = null,
        newDatabaseName = null,
        filters = {},
    } = {}) {
        try {
            const selected = (games ?? []).filter(Boolean);
            if (selected.length === 0) {
                throw new Error("Select at least one game to import.");
            }
            const normalizedSite = String(site).toLowerCase();
            const chunks = [];
            for (const game of selected) {
                const pgn = await fetchGamePgn(game);
                if (pgn) chunks.push(pgn);
            }
            const pgnText = chunks.join("\n\n").trim();
            if (!pgnText) throw new Error("No playable games were selected.");
            return await this.importExternalGames({
                site: normalizedSite,
                username,
                filters,
                destination,
                databaseName,
                newDatabaseName,
                pgnText,
                selectedCount: selected.length,
            });
        } catch (err) {
            const message = err?.message ?? String(err);
            this.setStatus(message, true);
            this.log(message);
            throw new Error(message);
        }
    }

    async importExternalGames({
        site = "lichess",
        username = "",
        limit = 20,
        filters = {},
        destination = "database",
        databaseName = null,
        newDatabaseName = null,
        pgnText = null,
        selectedCount = null,
    } = {}) {
        try {
            const normalizedSite = String(site).toLowerCase();
            if (!EXTERNAL_GAME_SOURCES[normalizedSite]) {
                throw new Error("Choose Chess.com or Lichess.");
            }
            const rawUser = normalizeExternalUsername(username);
            const user = rawUser || "player";
            if (!rawUser && !pgnText) throw new Error("Enter a username.");
            let resolvedPgn = pgnText;
            if (!resolvedPgn) {
                const max = normalizeGameLimit(limit, normalizedSite);
                if (!max) {
                    const config = EXTERNAL_GAME_SOURCES[normalizedSite];
                    throw new Error(
                        `Enter a whole number of games from ${config.minLimit} to ${config.maxLimit}.`,
                    );
                }
                this.setStatus(
                    `Fetching up to ${max} games from ${EXTERNAL_GAME_SOURCES[normalizedSite].label}…`,
                );
                const games = await fetchExternalGameList({
                    site: normalizedSite,
                    username: user,
                    filters,
                    limit: max,
                });
                const chunks = [];
                for (const game of games) {
                    const gamePgn = await fetchGamePgn(game);
                    if (gamePgn) chunks.push(gamePgn);
                }
                resolvedPgn = chunks.join("\n\n").trim();
            }
            const finalPgnText = resolvedPgn;
            const pgnTextForImport = finalPgnText;
            const records = (await backend.parsePgnText(pgnTextForImport)) ?? [];
            const validCount = records.filter(
                (record) =>
                    String(record?.movetext ?? "").trim().length > 0,
            ).length;
            if (validCount === 0) {
                throw new Error(
                    `No playable games were found for ${user} on ${EXTERNAL_GAME_SOURCES[normalizedSite].label}.`,
                );
            }
            const source = `${normalizedSite}:${user}`;

            if (destination === "database") {
                let targetName = databaseName;
                if (targetName === "__new__" || !targetName) {
                    const newName = String(newDatabaseName ?? "").trim();
                    if (!newName) {
                        throw new Error("Enter a name for the new database.");
                    }
                    if (this.databases.some((db) => db.name === newName)) {
                        throw new Error(
                            `A database named "${newName}" already exists. Choose it from the list instead.`,
                        );
                    }
                    const created = await this.createDatabase(newName);
                    if (!created) {
                        throw new Error(`Could not create database "${newName}".`);
                    }
                    targetName = newName;
                }
                const imported = await this.importPgnTextToDatabase(
                    pgnTextForImport,
                    targetName,
                    source,
                );
                return {
                    ...imported,
                    count: validCount,
                    message: `${imported.message} · ${validCount} game${validCount === 1 ? "" : "s"}`,
                };
            }

            if (destination === "pgn") {
                const suggestion = suggestedImportFileName({
                    site: normalizedSite,
                    username: user,
                    count: validCount,
                });
                const saved = await this.savePgnTextToFile(
                    pgnTextForImport,
                    suggestion,
                );
                if (saved.cancelled) return { cancelled: true };
                return {
                    ...saved,
                    count: validCount,
                    message: `Saved ${validCount} game${
                        validCount === 1 ? "" : "s"
                    } to ${baseName(saved.path)}`,
                };
            }

            if (destination === "analysis") {
                const opened = this.openRandomAnalysisFromRecords(records, {
                    site: normalizedSite,
                    username: user,
                });
                return {
                    ...opened,
                    count: validCount,
                    message: `Opened a random game from ${validCount} fetched game${
                        validCount === 1 ? "" : "s"
                    }`,
                };
            }

            throw new Error("Choose where to put the imported games.");
        } catch (err) {
            const message = err?.message ?? String(err);
            this.setStatus(message, true);
            this.log(message);
            throw new Error(message);
        }
    }

    async fieldSuggestions(field, query = "", limit = 20) {
        if (!this.selectedDatabase) return [];
        const key = `${this.selectedDatabase}\u0000${field}\u0000${String(
            query,
        ).trim()}\u0000${limit}`;
        const cached = this.suggestionCache.get(key);
        if (cached) return cached;
        try {
            const results =
                (await backend.n64FieldSuggestions(field, query, limit)) ?? [];
            if (this.suggestionCache.size >= 300) {
                this.suggestionCache.clear();
            }
            this.suggestionCache.set(key, results);
            return results;
        } catch {
            return [];
        }
    }

    async openDatabaseGame(gameId) {
        try {
            const game = await backend.n64GetGame(gameId);
            const headers = {
                whiteName: game.white ?? "",
                blackName: game.black ?? "",
                whiteElo:
                    game.whiteElo != null ? String(game.whiteElo) : "",
                blackElo:
                    game.blackElo != null ? String(game.blackElo) : "",
                date: game.date ?? "",
                event: game.event ?? "",
                site: game.site ?? "",
                round: game.round ?? "",
                result: game.result ?? "",
                eco: game.eco ?? "",
                opening: game.openingName ?? "",
            };
            const doc = new AnalysisDocument(() => {});
            doc.loadPgnRecord({
                headers,
                movetext: game.movetext ?? "",
            });
            doc.databaseGame = {
                id: game.id,
                databaseName: this.selectedDatabase,
                analysisDepth: game.analysisDepth ?? null,
            };
            const title = `${game.white || "?"} vs ${game.black || "?"}`;
            const controller = new AnalysisController({
                id: crypto.randomUUID(),
                title,
                document: doc,
                onIntent: this._onIntent,
            });
            this.log(`Opened database game: ${title}`);
            return this._addTab(controller);
        } catch (err) {
            await this._handleError("Cannot open database game", err);
            return null;
        }
    }

    // -- Tabs -------------------------------------------------------------

    activateTab(id) {
        if (this.activeTabId === id) return;
        if (this.annotationEditor) {
            this.annotationEditor = null;
            if (this._annotationPrevPanel) {
                this.panel = this._annotationPrevPanel;
            }
            this._annotationPrevPanel = null;
        }
        this.activeTabId = id;
        this._viewCache = null;
        this._notify();
    }

    closeTab(id) {
        const index = this.tabs.findIndex((tab) => tab.id === id);
        if (index === -1) return;
        const [removed] = this.tabs.splice(index, 1);
        const unsubscribe = this.controllerUnsubscribes.get(removed.id);
        if (unsubscribe) {
            unsubscribe();
            this.controllerUnsubscribes.delete(removed.id);
        }
        removed.dispose();
        if (this.annotationEditor?.controllerId === removed.id) {
            this.annotationEditor = null;
            if (this._annotationPrevPanel) {
                this.panel = this._annotationPrevPanel;
            }
            this._annotationPrevPanel = null;
        }
        if (this.activeTabId === id) {
            const next = this.tabs[Math.min(index, this.tabs.length - 1)];
            this.activeTabId = next ? next.id : null;
        }
        this._viewCache = null;
        this._notify();
    }

    // -- Annotations ------------------------------------------------------

    openAnnotationEditor(payload = {}) {
        const active = this._activeController();
        const doc = active?.document;
        if (
            !active ||
            !doc ||
            typeof doc.root === "undefined" ||
            payload.nodeId == null
        ) {
            return false;
        }
        if (!this.annotationEditor) {
            this._annotationPrevPanel = { ...this.panel };
        }
        this.annotationEditor = {
            nodeId: payload.nodeId,
            san: String(payload.san ?? ""),
            annotation: String(payload.annotation ?? ""),
            classification: payload.classification ?? "",
            controllerId: active.id,
        };
        this.panel = { ...this.panel, visible: true, view: "annotation" };
        this._notify();
        return true;
    }

    saveAnnotationEditor({ nodeId, annotation, classification } = {}) {
        const editor = this.annotationEditor;
        if (!editor) return false;
        const controller =
            this.tabs.find((tab) => tab.id === editor.controllerId) ??
            this._activeController();
        if (controller) {
            controller.dispatch(Commands.NOTATION_SET_ANNOTATION, {
                nodeId: nodeId ?? editor.nodeId,
                annotation: String(annotation ?? "").trim(),
                classification: classification || null,
            });
        }
        this.closeAnnotationEditor();
        return !!controller;
    }

    closeAnnotationEditor() {
        if (!this.annotationEditor) return;
        this.annotationEditor = null;
        this.panel = this._annotationPrevPanel ?? {
            ...this.panel,
            view: "output",
        };
        this._annotationPrevPanel = null;
        this._notify();
    }

    newAnalysisTab() {
        const doc = new AnalysisDocument(() => {});
        const controller = new AnalysisController({
            id: crypto.randomUUID(),
            title: "Untitled Analysis",
            document: doc,
            onIntent: this._onIntent,
        });
        return this._addTab(controller);
    }

    newRepertoireTab() {
        const doc = new AnalysisDocument(() => {});
        doc.fileData.fileType = "Repertoire";
        doc.Orientation = "w";
        const controller = new RepertoireController({
            id: crypto.randomUUID(),
            title: "Untitled Repertoire",
            document: doc,
            onIntent: this._onIntent,
        });
        return this._addTab(controller);
    }

    openReview({ source } = {}) {
        const parent = source ?? this._activeController();
        if (
            !parent ||
            parent.type === "training" ||
            !parent.document?.pgnData
        ) {
            return null;
        }
        const sourceDoc = parent.document;
        const headers = sourceDoc.pgnData.toHeaders?.() ?? {};
        const movetext = sourceDoc.createPgnString?.() ?? "";
        const doc = new AnalysisDocument(() => {});
        doc.loadPgnRecord({ headers, movetext });
        doc.Orientation = sourceDoc.Orientation ?? "w";
        if (sourceDoc.databaseGame) {
            doc.databaseGame = { ...sourceDoc.databaseGame };
        }
        const baseLabel = String(parent.title || "Game")
            .replace(/\.(pgn|rpgn|dbpgn)$/i, "")
            .trim();
        doc.fileData.fileName = `${baseLabel || "Game"} Review`;
        const controller = new ReviewController({
            id: crypto.randomUUID(),
            title: `Review: ${baseLabel || "Game"}`,
            document: doc,
            onIntent: this._onIntent,
        });
        this.log(`Opened game review: ${baseLabel || "Game"}`);
        this._addTab(controller);
        if (
            doc.reviewData?.status !== "complete" ||
            (doc.reviewData.moves?.length ?? 0) === 0
        ) {
            controller.dispatch(Commands.ENGINE_REVIEW_START);
        }
        return controller;
    }

    async openFile(path) {
        const existing = this._findByPath(path);
        if (existing) {
            this.activateTab(existing.id);
            return existing;
        }
        const fileName = baseName(path);
        const kind = kindFromFileName(path);
        const doc = new AnalysisDocument(() => {});
        try {
            if (kind === "repertoire" || path.toLowerCase().endsWith(".dbpgn")) {
                await doc.loadPgnDatabase(path);
            } else {
                await doc.loadPgn(path);
            }
        } catch (err) {
            await this._handleError(`Cannot open ${fileName}`, err);
            return null;
        }
        const Controller = kind === "repertoire" ? RepertoireController : AnalysisController;
        const controller = new Controller({
            id: crypto.randomUUID(),
            title: doc.fileData.fileName || fileName,
            document: doc,
            onIntent: this._onIntent,
        });
        this.log(`Opened ${path}`);
        return this._addTab(controller);
    }

    async saveTab(id, options = {}) {
        const controller = this.tabs.find((tab) => tab.id === id);
        if (
            !controller ||
            controller.type === "training" ||
            typeof controller.save !== "function"
        ) {
            return null;
        }
        try {
            const saved = await controller.save(options);
            this.setStatus(`Saved ${saved}`);
            this.log(`Saved ${saved}`);
            this.refreshExplorer();
            return saved;
        } catch (err) {
            await this._handleError("Cannot save file", err);
            return null;
        }
    }

    saveActive(options = {}) {
        return this.saveTab(this.activeTabId, options);
    }

    async saveAnalysisToDatabase(controllerId = this.activeTabId) {
        const controller =
            this.tabs.find((tab) => tab.id === controllerId) ??
            this._activeController();
        const doc = controller?.document;
        const databaseGame = doc?.databaseGame;
        if (!databaseGame?.id) {
            this.setStatus(
                "Open a game from a database to save analysis to it",
                true,
            );
            return null;
        }
        const databaseName = databaseGame.databaseName;
        if (databaseName && this.selectedDatabase !== databaseName) {
            const opened = await this.setDefaultDatabase(databaseName);
            if (!opened) return null;
        }
        try {
            const current = await backend.n64GetGame(databaseGame.id);
            const hasReview = (doc.reviewData?.moves?.length ?? 0) > 0;
            const summary = hasReview
                ? summarizeReviewMoves(doc.reviewData.moves)
                : null;
            const engineDepth = Number(
                controller.getView?.().engine?.depth ?? 0,
            );
            const depth = hasReview
                ? Math.max(0, Math.round(Number(doc.reviewData.depth) || 0))
                : Number.isFinite(engineDepth)
                  ? Math.max(0, Math.round(engineDepth))
                  : 0;
            const existingDepth = current?.analysisDepth;
            if (
                existingDepth !== null &&
                existingDepth !== undefined &&
                depth <= existingDepth
            ) {
                const message = `Not saved: database analysis is already depth ${existingDepth}; new analysis depth ${depth} is not deeper.`;
                this.setStatus(message, true);
                this.log(message);
                return null;
            }
            const headers = doc.pgnData?.toHeaders?.() ?? {};
            const movetext = doc.createPgnString?.() || "*";
            const pgn = formatPgnText(headers, movetext);
            const counts = (bucket) => ({
                brilliant: bucket?.counts?.brilliant ?? 0,
                best: bucket?.counts?.best ?? 0,
                excellent: bucket?.counts?.excellent ?? 0,
                good: bucket?.counts?.good ?? 0,
                inaccuracy: bucket?.counts?.inaccuracy ?? 0,
                miss: bucket?.counts?.miss ?? 0,
                mistake: bucket?.counts?.mistake ?? 0,
                blunder: bucket?.counts?.blunder ?? 0,
            });
            const updated = await backend.n64SaveGameAnalysis({
                gameId: databaseGame.id,
                pgn,
                depth,
                whiteAccuracy:
                    summary?.white?.moves > 0
                        ? summary.white.accuracy
                        : null,
                blackAccuracy:
                    summary?.black?.moves > 0
                        ? summary.black.accuracy
                        : null,
                whiteCounts: counts(summary?.white),
                blackCounts: counts(summary?.black),
            });
            databaseGame.analysisDepth =
                updated?.analysisDepth ?? depth;
            this.databaseRevision++;
            const message = `Saved analysis to database game (depth ${depth})`;
            this.log(message);
            this.setStatus(message);
            controller.emit();
            return updated ?? { id: databaseGame.id, analysisDepth: depth };
        } catch (err) {
            await this._handleError("Cannot save analysis to database", err);
            return null;
        }
    }

    // -- Clipboard / PGN context -----------------------------------------

    activePgnText() {
        const controller = this._activeController();
        const doc = controller?.document;
        if (!doc || typeof doc.createPgnString !== "function") return "";
        if (doc.pgnGames?.length) {
            doc.syncActiveGame?.();
            const active = doc.pgnGames[doc.activeGameIndex];
            if (active) {
                return formatPgnText(active.headers, active.movetext);
            }
        }
        const headers = doc.pgnData?.toHeaders?.() ?? {};
        const movetext = doc.createPgnString() || "*";
        return formatPgnText(headers, movetext);
    }

    async copyActivePgn() {
        const controller = this._activeController();
        if (!controller?.document?.createPgnString) {
            this.setStatus("No PGN is available in this tab", true);
            return false;
        }
        try {
            const text = this.activePgnText();
            await copyText(text);
            this.setStatus("Copied PGN to clipboard");
            this.log(`Copied PGN from ${controller.title}`);
            return true;
        } catch (err) {
            await this._handleError("Cannot copy PGN", err);
            return false;
        }
    }

    async copyActiveFen() {
        const controller = this._activeController();
        const fen = controller?.getView?.().fen;
        if (!fen) {
            this.setStatus("No position is available in this tab", true);
            return false;
        }
        try {
            await copyText(fen);
            this.setStatus("Copied FEN to clipboard");
            this.log(`Copied FEN from ${controller.title}`);
            return true;
        } catch (err) {
            await this._handleError("Cannot copy FEN", err);
            return false;
        }
    }

    async pastePgnToActive() {
        const controller = this._activeController();
        const doc = controller?.document;
        if (
            !controller ||
            controller.type === "training" ||
            typeof doc?.appendPgnRecords !== "function"
        ) {
            this.setStatus("Open an analysis tab to paste a PGN", true);
            return false;
        }
        try {
            const text = await readText();
            if (!text || !text.trim()) {
                this.setStatus("Clipboard is empty", true);
                return false;
            }
            const records = await backend.parsePgnText(text);
            const valid = (records ?? []).filter((record) => {
                const hasMoves =
                    String(record?.movetext ?? "").trim().length > 0 &&
                    String(record.movetext).trim() !== "*";
                const headers = record?.headers ?? {};
                const hasHeaders = [
                    "whiteName",
                    "blackName",
                    "event",
                    "date",
                ].some(
                    (field) =>
                        String(headers[field] ?? "").trim().length > 0 &&
                        String(headers[field]).trim() !== "?",
                );
                return hasMoves || hasHeaders;
            });
            if (valid.length === 0) {
                this.setStatus(
                    "Clipboard does not contain valid PGN data",
                    true,
                );
                return false;
            }
            const added = doc.appendPgnRecords(valid);
            controller.emit();
            const message = `Added ${added} pasted game${added === 1 ? "" : "s"} to ${controller.title}`;
            this.setStatus(message);
            this.log(message);
            return true;
        } catch (err) {
            await this._handleError("Cannot paste PGN", err);
            return false;
        }
    }

    dispatch = (type, payload = {}) => {
        const controller = this._activeController();
        if (controller) controller.dispatch(type, payload);
    };

    _onIntent = (type, payload) => {
        if (type === Commands.REQUEST_TRAINING) {
            this.startTraining(payload);
        }
        if (type === Commands.REQUEST_PLAY_LINE) {
            this.startPlayLineFromNode(payload);
        }
        if (type === Commands.REQUEST_CREATE_PUZZLE) {
            const source =
                payload?.sourceController ?? this._activeController();
            this.openPuzzleCreateModal(source?.id ?? null);
        }
        if (type === Commands.OPEN_GAME_AT) {
            this._openFileAtGame(payload);
        }
        if (type === Commands.TRAIN_OPEN_BRANCH) {
            this.openTrainingBranch(payload);
        }
    };

    async _openFileAtGame({ path, index, source }) {
        if (!path) return null;
        let controller =
            source && source.path === path ? source : this._findByPath(path);
        if (!controller) controller = await this.openFile(path);
        if (!controller) return null;
        controller.dispatch(Commands.GAME_SELECT, { index });
        if (this.activeTabId !== controller.id) {
            this.activateTab(controller.id);
        }
        return controller;
    }

    startTraining({ source, userColor = "w", startNodeId = null } = {}) {
        const parent = source ?? this._activeController();
        if (!parent || parent.type === "training") return null;
        const color = ["w", "b", "both"].includes(userColor) ? userColor : "w";
        const startNode = startNodeId
            ? findNode(parent.document.root, startNodeId)
            : parent.document.root;
        const trainingPrefs = getTrainingPreferences();
        const trainer = new RepertoireTrainer(parent.document.root, {
            userColor: color,
            startNode: startNode ?? parent.document.root,
            sourceTitle: parent.title,
            shuffle: trainingPrefs.shuffleLines,
            autoAdvance: trainingPrefs.autoAdvance,
            transpositions: trainingPrefs.transpositions,
        });
        trainer.startSession();
        const controller = new TrainingController({
            id: crypto.randomUUID(),
            title: `Train: ${parent.title}`,
            document: trainer,
            onIntent: this._onIntent,
        });
        const colorLabel =
            color === "both" ? "Both sides" : color === "w" ? "White" : "Black";
        this.log(`Started training ${parent.title} (${colorLabel})`);
        return this._addTab(controller);
    }

    startPlayLineFromNode({
        source = null,
        nodeId = null,
        userColor = null,
        title = null,
    } = {}) {
        const parent = source ?? this._activeController();
        if (!parent || parent.type === "training" || !parent.document) {
            return null;
        }
        const doc = parent.document;
        const node =
            nodeId != null
                ? findNode(doc.root, nodeId)
                : doc.currentNode ?? null;
        const path = node && doc.getPathFromRoot ? doc.getPathFromRoot(node) : [];
        const lineMoves = path
            .map((entry) => entry.move?.san)
            .filter(Boolean);
        if (lineMoves.length === 0) {
            return this.startPlayVsEngine({
                source: parent,
                userColor: userColor ?? "w",
                title,
            });
        }
        return this.startPlayVsEngine({
            source: parent,
            fen: START_POSITION_FEN,
            userColor: ["w", "b"].includes(userColor) ? userColor : "w",
            lineMoves,
            lineLabel: lineMoves.join(" "),
            title: title ?? parent.title,
        });
    }

    async playDatabaseLine(gameId, { userColor = "w" } = {}) {
        try {
            const game = await backend.n64GetGame(gameId);
            if (!game) return null;
            const lineMoves = extractLineMoves(game.movetext);
            const players = `${game.white || "?"} vs ${game.black || "?"}`;
            const opening = [game.eco, game.openingName]
                .filter(Boolean)
                .join(" ");
            const title = opening ? `${players} (${opening})` : players;
            return this.startPlayVsEngine({
                fen: START_POSITION_FEN,
                userColor: ["w", "b"].includes(userColor) ? userColor : "w",
                lineMoves,
                lineLabel: opening || `${lineMoves.length} moves`,
                title,
            });
        } catch (err) {
            await this._handleError("Cannot start line training", err);
            return null;
        }
    }

    async getTrainingBookMove({
        fen,
        databaseName,
        player,
        maxPlies = 30,
    } = {}) {
        const target = databaseName || this.selectedDatabase;
        if (!target) return null;
        if (this.selectedDatabase !== target) {
            const opened = await this.setDefaultDatabase(target);
            if (!opened) return null;
        }
        try {
            return await backend.n64BookMove(
                fen,
                player || null,
                maxPlies ?? 30,
            );
        } catch {
            return null;
        }
    }

    async startDatabasePlay({
        mode = "database",
        player = null,
        databaseName = null,
        userColor = "w",
    } = {}) {
        const target = databaseName || this.selectedDatabase;
        if (!target) {
            this.setStatus("Select a database first", true);
            return null;
        }
        const cleanPlayer = String(player ?? "").trim();
        const kind = mode === "player" ? "player" : "database";
        if (kind === "player" && !cleanPlayer) {
            this.setStatus("Enter a player name first", true);
            return null;
        }
        if (this.selectedDatabase !== target) {
            const opened = await this.setDefaultDatabase(target);
            if (!opened) return null;
        }
        const sourceTitle =
            kind === "player"
                ? `${cleanPlayer} (${target})`
                : `${target} database`;
        return this.startPlayVsEngine({
            fen: START_POSITION_FEN,
            userColor: ["w", "b"].includes(userColor) ? userColor : "w",
            title: sourceTitle,
            tabTitle:
                kind === "player"
                    ? `Play ${cleanPlayer}`
                    : `Play ${target}`,
            book: {
                kind,
                databaseName: target,
                player: cleanPlayer,
                maxPlies: 30,
            },
            bookProvider: (context) => this.getTrainingBookMove(context),
        });
    }

    startPlayVsEngine({
        source = null,
        fen = null,
        userColor = null,
        lineMoves = [],
        lineLabel = "",
        title = null,
        tabTitle = null,
        book = null,
        bookProvider = null,
    } = {}) {
        const parent = source ?? this._activeController();
        let startFen = fen;
        let sourceTitle = title ?? parent?.title ?? "Position";
        if (!startFen) {
            const doc = parent?.document;
            if (!parent || parent.type === "training" || !doc?.game) {
                this.setStatus(
                    "Open a document or position to play vs Stockfish",
                    true,
                );
                return null;
            }
            startFen = doc._getCurrentFen?.() ?? doc.game.fen();
        }
        if (!startFen) {
            this.setStatus(
                "Open a document or position to play vs Stockfish",
                true,
            );
            return null;
        }
        if (!userColor) {
            userColor = startFen.split(/\s+/)[1] === "b" ? "b" : "w";
        }
        const trainer = new PlayVsEngineTrainer({
            fen: startFen,
            userColor: ["w", "b"].includes(userColor) ? userColor : null,
            sourceTitle,
            lineMoves,
            lineLabel,
            book,
            bookProvider,
        });
        trainer.startSession();
        const controller = new TrainingController({
            id: crypto.randomUUID(),
            title:
                tabTitle ??
                (lineMoves?.length
                    ? `Play Line: ${sourceTitle}`
                    : `Play vs Stockfish: ${sourceTitle}`),
            document: trainer,
        });
        this.log(`Started ${controller.title}`);
        return this._addTab(controller);
    }

    async startBlindfoldStory({
        gameId = null,
        random = false,
        databaseName = null,
        difficulty = "normal",
    } = {}) {
        try {
            const target = databaseName || this.selectedDatabase;
            const wantsSpecific =
                gameId !== null && gameId !== undefined && gameId !== "";
            if (!wantsSpecific && !random) {
                this.setStatus(
                    "Choose a database game or start a random blindfold story",
                    true,
                );
                return null;
            }
            if ((random || target) && target && this.selectedDatabase !== target) {
                const opened = await this.setDefaultDatabase(target);
                if (!opened) return null;
            }
            let record = null;
            if (wantsSpecific) {
                record = await backend.n64GetGame(gameId);
            } else {
                if (!this.selectedDatabase) {
                    this.setStatus("Select a database first", true);
                    return null;
                }
                const first = await backend.n64SearchGames({
                    limit: 1,
                    offset: 0,
                });
                const total = Number(first?.totalCount ?? 0);
                if (total <= 0) {
                    const message = `${this.selectedDatabase}: no games available for a blindfold story`;
                    this.setStatus(message, true);
                    this.log(message);
                    return null;
                }
                const offset = Math.floor(Math.random() * total);
                const page = await backend.n64SearchGames({
                    limit: 1,
                    offset,
                });
                const summary = page?.games?.[0] ?? first?.games?.[0];
                if (!summary?.id) {
                    this.setStatus("No database game found", true);
                    return null;
                }
                record = await backend.n64GetGame(summary.id);
            }
            if (!record) {
                this.setStatus("No database game found", true);
                return null;
            }
            return this._addBlindfoldStoryRecord(record, difficulty);
        } catch (err) {
            await this._handleError("Cannot start blindfold story", err);
            return null;
        }
    }

    _addBlindfoldStoryRecord(record, difficulty = "normal") {
        const title = this._gameLabel(record);
        const trainer = new BlindfoldStoryTrainer({
            record,
            sourceTitle: title,
            difficulty,
        });
        trainer.startSession();
        const controller = new TrainingController({
            id: crypto.randomUUID(),
            title: `Blindfold Story: ${title}`,
            document: trainer,
        });
        this.log(`Started blindfold story: ${title}`);
        return this._addTab(controller);
    }

    _gameLabel(record) {
        const white = String(record?.white ?? "").trim() || "Unknown";
        const black = String(record?.black ?? "").trim() || "Unknown";
        return `${white} vs ${black}`;
    }

    openTrainingBranch({ trainer, answerNode } = {}) {
        if (!trainer?.repertoireRoot) return null;
        const nodeId = answerNode?.id ?? trainer.trainStartNode?.id ?? null;
        const source = this.tabs.find(
            (tab) =>
                tab !== this._activeController() &&
                tab.document?.root === trainer.repertoireRoot,
        );
        if (source) {
            this.activateTab(source.id);
            if (nodeId != null) {
                source.dispatch(Commands.NOTATION_SELECT, { nodeId });
                source.dispatch(Commands.GRAPH_SELECT_NODE, { nodeId });
            }
            this.setStatus("Opened current branch in repertoire board");
            return source;
        }
        // The source tab was closed: open a fresh analysis tab with the line
        // leading to the current branch position.
        const doc = new AnalysisDocument(() => {});
        if (nodeId != null) {
            const node = findNode(trainer.repertoireRoot, nodeId);
            const path = [];
            let current = node;
            while (current && current.move) {
                path.unshift(current.move.san);
                current = current.parent;
            }
            if (path.length > 0) {
                try {
                    doc.loadPgnRecord({
                        headers: { whiteName: "White", blackName: "Black" },
                        movetext: `${path.join(" ")} *`,
                    });
                } catch {
                    // Ignore malformed branch moves.
                }
            }
        }
        const controller = new AnalysisController({
            id: crypto.randomUUID(),
            title: "Repertoire Branch",
            document: doc,
            onIntent: this._onIntent,
        });
        this.log("Opened training branch in analysis board");
        return this._addTab(controller);
    }

    startPuzzle({ setId = null } = {}) {
        const sets = getPuzzleSetList();
        const requested = setId ?? getActiveSetId();
        const set =
            sets.find((entry) => entry.id === requested) ??
            sets.find((entry) => entry.id === "builtin") ??
            sets[0];
        if (set) setStoredPuzzleSetId(set.id);
        const puzzles = set ? getPuzzleSetPuzzles(set.id) : [];
        const trainer = new PuzzleTrainer({
            puzzles,
            setId: set?.id ?? "builtin",
            sourceTitle: set ? `Puzzles · ${set.name}` : "Tactics Puzzles",
            autoAdvance: getTrainingPreferences().autoAdvance,
        });
        let startIndex = 0;
        if (set?.id === FAILED_PUZZLE_SET_ID && puzzles.length > 0) {
            startIndex = 0;
        }
        trainer.replacePuzzles(puzzles, {
            setId: set?.id ?? "builtin",
            sourceTitle: set ? `Puzzles · ${set.name}` : "Tactics Puzzles",
            index: startIndex,
        });
        const controller = new TrainingController({
            id: crypto.randomUUID(),
            title: "Puzzle Trainer",
            document: trainer,
            onIntent: this._onIntent,
        });
        this.log(`Started puzzle trainer (${set?.name ?? "Built-in"})`);
        return this._addTab(controller);
    }

    reviewFailedPuzzles() {
        const trainer = this._puzzleTrainerController();
        if (trainer) {
            return this.setPuzzleSet(FAILED_PUZZLE_SET_ID, trainer);
        }
        return this.startPuzzle({ setId: FAILED_PUZZLE_SET_ID });
    }

    setPuzzleSet(setId, controller = null) {
        const sets = getPuzzleSetList();
        const set = sets.find((entry) => entry.id === setId);
        if (!set) {
            this.setStatus("That puzzle set no longer exists", true);
            return false;
        }
        const trainerController = controller ?? this._puzzleTrainerController();
        if (!trainerController?.document || trainerController.document.mode !== "puzzle") {
            this.setStatus("Open a Puzzle Trainer to switch sets", true);
            return false;
        }
        setStoredPuzzleSetId(set.id);
        trainerController.document.replacePuzzles(
            getPuzzleSetPuzzles(set.id),
            {
                setId: set.id,
                sourceTitle: `Puzzles · ${set.name}`,
            },
        );
        trainerController.emit();
        const message = `Loaded puzzle set: ${set.name} (${set.count})`;
        this.log(message);
        this.setStatus(message);
        return true;
    }

    _reloadPuzzleTrainerSet(setId, { selectPuzzleId = null, controller = null } = {}) {
        const trainerController = controller ?? this._puzzleTrainerController();
        if (!trainerController?.document || trainerController.document.mode !== "puzzle") {
            return null;
        }
        const set = getPuzzleSetList().find((entry) => entry.id === setId);
        const puzzles = getPuzzleSetPuzzles(setId);
        let index = 0;
        if (selectPuzzleId) {
            const found = puzzles.findIndex(
                (puzzle) => puzzle.id === selectPuzzleId,
            );
            if (found >= 0) index = found;
        }
        const trainer = trainerController.document;
        trainer.replacePuzzles(puzzles, {
            setId,
            sourceTitle: set ? `Puzzles · ${set.name}` : "Tactics Puzzles",
            index,
        });
        // If shuffle is enabled, place the requested puzzle at the current index.
        if (selectPuzzleId && trainer.currentPuzzle?.id !== selectPuzzleId) {
            const foundIndex = trainer.puzzles.findIndex(
                (puzzle) => puzzle.id === selectPuzzleId,
            );
            if (foundIndex >= 0) trainer._loadPuzzle(foundIndex);
        }
        trainerController.emit();
        return trainerController;
    }

    async fetchNextLichessPuzzle({
        angle = "mix",
        difficulty = "",
        color = "",
        controller = null,
    } = {}) {
        try {
            this.setStatus("Fetching the next Lichess puzzle…");
            const puzzle = await fetchLichessNextPuzzle({
                angle,
                difficulty,
                color,
            });
            const saved = saveLichessPuzzles([puzzle], { angle });
            const trainerController =
                controller ?? this._puzzleTrainerController();
            if (trainerController) {
                this._reloadPuzzleTrainerSet(saved.setId, {
                    selectPuzzleId: puzzle.id,
                    controller: trainerController,
                });
            } else {
                this.startPuzzle({ setId: saved.setId });
            }
            const message = `Loaded Lichess puzzle · ${lichessAngleLabel(
                angle,
            )}`;
            this.log(message);
            this.setStatus(message);
            return puzzle;
        } catch (err) {
            const message = err?.message ?? String(err);
            this.setStatus(message, true);
            this.log(message);
            return null;
        }
    }

    async downloadLichessPuzzleBatch({
        angle = "mix",
        limit = null,
        controller = null,
    } = {}) {
        try {
            this.setStatus(
                `Downloading Lichess ${lichessAngleLabel(angle)} puzzles…`,
            );
            const puzzles = await fetchLichessPuzzleBatch({ angle, limit });
            const saved = saveLichessPuzzles(puzzles, { angle });
            const trainerController =
                controller ?? this._puzzleTrainerController();
            if (trainerController) {
                this._reloadPuzzleTrainerSet(saved.setId, {
                    controller: trainerController,
                });
            } else {
                this.startPuzzle({ setId: saved.setId });
            }
            const message = `Downloaded ${saved.added} new Lichess puzzle${
                saved.added === 1 ? "" : "s"
            } into ${saved.setName} (${saved.total} total)`;
            this.log(message);
            this.setStatus(message);
            return saved;
        } catch (err) {
            const message = err?.message ?? String(err);
            this.setStatus(message, true);
            this.log(message);
            return null;
        }
    }

    setPuzzleCreateOpen(open, { sourceTabId = null } = {}) {
        this.puzzleCreateOpen = !!open;
        if (open) {
            this.puzzleCreateSourceTabId =
                sourceTabId ??
                this.puzzleCreateSourceTabId ??
                (this._activeController()?.type === "analysis"
                    ? this._activeController().id
                    : null);
        }
        this._notify();
    }

    openPuzzleCreateModal(sourceTabId = null) {
        this.setPuzzleCreateOpen(true, {
            sourceTabId:
                sourceTabId ??
                (this._activeController()?.type === "analysis"
                    ? this._activeController().id
                    : null),
        });
        if (!sourceTabId && this._puzzleCreateSnapshot().sources.length === 0) {
            this.setStatus(
                "Open an analysis position to create a puzzle from it",
                true,
            );
        }
        return true;
    }

    async createPuzzleFromPosition({
        fen = "",
        sourceTabId = null,
        solutionInput = "",
        title = "",
        themes = "",
        setName = "My Puzzles",
        openInTrainer = true,
    } = {}) {
        try {
            let resolvedFen = String(fen ?? "").trim();
            if (!resolvedFen) {
                const source = sourceTabId
                    ? this.tabs.find((tab) => tab.id === sourceTabId)
                    : this._activeController()?.type === "analysis"
                      ? this._activeController()
                      : null;
                resolvedFen = source?.document?._getCurrentFen?.() ?? "";
            }
            if (!resolvedFen) {
                throw new Error(
                    "Open an analysis position or choose a FEN source first.",
                );
            }
            const { puzzle, set } = addUserPuzzle(
                {
                    fen: resolvedFen,
                    solutionInput,
                    title,
                    themes,
                    source: "User",
                },
                { setName },
            );
            let trainerController = this._puzzleTrainerController();
            if (trainerController) {
                this._reloadPuzzleTrainerSet(set.id, {
                    selectPuzzleId: puzzle.id,
                    controller: trainerController,
                });
            } else if (openInTrainer) {
                trainerController = this.startPuzzle({ setId: set.id });
                const trainer = trainerController?.document;
                if (trainer) {
                    const found = trainer.puzzles.findIndex(
                        (entry) => entry.id === puzzle.id,
                    );
                    if (found >= 0) trainer._loadPuzzle(found);
                    trainerController.emit();
                }
            }
            setStoredPuzzleSetId(set.id);
            const message = `Saved puzzle to ${set.name}`;
            this.log(message);
            this.setStatus(message);
            this._notify();
            return { puzzle, set };
        } catch (err) {
            this.setStatus(err?.message ?? String(err), true);
            this.log(`Create puzzle error: ${err?.message ?? String(err)}`);
            return null;
        }
    }

    openPuzzleInAnalysis({ trainer = null, puzzle = null } = {}) {
        const trainerDocument =
            trainer?.getCurrentPuzzleLine && !trainer.document
                ? trainer
                : trainer?.document ??
                  this._puzzleTrainerController()?.document ??
                  null;
        const line =
            puzzle && !puzzle.solutionMoves
                ? {
                      fen: puzzle.fen,
                      title: puzzle.title ?? "Puzzle",
                      moves: (puzzle.solution ?? []).map((uci) => uci),
                      themeLabel: puzzle.themeLabel ?? "",
                  }
                : trainerDocument?.getCurrentPuzzleLine?.();
        if (!line?.fen) {
            this.setStatus("No puzzle position is available", true);
            return null;
        }
        const doc = new AnalysisDocument(() => {});
        let movetext = "";
        if (line.moves.length > 0) {
            try {
                const probe = new Chess(line.fen);
                const sans = [];
                for (const move of line.moves) {
                    const played = probe.move(move);
                    if (!played) break;
                    sans.push(played.san);
                }
                movetext = sans.length > 0 ? `${sans.join(" ")} *` : "*";
            } catch {
                movetext = "*";
            }
        }
        doc.loadFenRecord({
            fen: line.fen,
            headers: {
                whiteName: "Puzzle",
                blackName: line.title || "Position",
                event: line.themeLabel
                    ? `Puzzle · ${line.themeLabel}`
                    : "Puzzle",
            },
            movetext,
        });
        const controller = new AnalysisController({
            id: crypto.randomUUID(),
            title: `Puzzle: ${line.title || "Position"}`,
            document: doc,
            onIntent: this._onIntent,
        });
        const message = `Opened puzzle line in analysis board`;
        this.log(message);
        this.setStatus(message);
        return this._addTab(controller);
    }

    startSquareDrill({ duration = 60 } = {}) {
        const trainer = new SquareDrillTrainer({ duration });
        const controller = new TrainingController({
            id: crypto.randomUUID(),
            title: "Square Drill",
            document: trainer,
        });
        this.log("Started timed square-clicking drill");
        return this._addTab(controller);
    }

    async startTrainingFromDialog() {
        try {
            const { open } = await import("@tauri-apps/plugin-dialog");
            const selection = await open({
                multiple: false,
                filters: [
                    {
                        name: "Chess Documents",
                        extensions: ["pgn", "rpgn", "dbpgn"],
                    },
                ],
            });
            if (!selection) return null;
            const parent = await this.openFile(selection);
            if (!parent) return null;
            return this.startTraining({ source: parent, userColor: "w" });
        } catch (err) {
            await this._handleError("Cannot start training", err);
            return null;
        }
    }

    // -- Layout -----------------------------------------------------------

    toggleSidebar() {
        this.sidebar = {
            ...this.sidebar,
            visible: !this.sidebar.visible,
        };
        this._notify();
    }

    setSidebarWidth(width) {
        const next = Math.min(600, Math.max(180, Math.round(Number(width) || 250)));
        if (this.sidebar.width === next) return;
        this.sidebar = { ...this.sidebar, width: next };
        try {
            if (typeof localStorage !== "undefined") {
                localStorage.setItem("node64.sidebarWidth", String(next));
            }
        } catch {
            // Ignore storage failures.
        }
        this._notify();
    }

    setSidebarView(view) {
        if (this.sidebar.visible && this.sidebar.view === view) {
            this.toggleSidebar();
            return;
        }
        this.sidebar = { ...this.sidebar, visible: true, view };
        this._notify();
    }

    togglePanel() {
        if (this.panel.visible && this.annotationEditor) {
            this.annotationEditor = null;
            this._annotationPrevPanel = null;
            this.panel = { ...this.panel, view: "output" };
        }
        this.panel = { ...this.panel, visible: !this.panel.visible };
        this._notify();
    }

    setPanelView(view) {
        if (this.annotationEditor && view !== "annotation") {
            this.annotationEditor = null;
            this._annotationPrevPanel = null;
        }
        if (this.panel.visible && this.panel.view === view) {
            this.panel = { ...this.panel, visible: false };
        } else {
            this.panel = { ...this.panel, view, visible: true };
        }
        this._notify();
    }

    setQuickOpen(open) {
        this.quickOpen = open;
        this._notify();
    }

    setSettingsOpen(open) {
        if (this.settingsOpen === open) return;
        this.settingsOpen = open;
        this._notify();
    }

    refreshExplorer() {
        this.explorerRevision++;
        this._notify();
    }

    // -- Filesystem -------------------------------------------------------

    async createFile(destination, name, fileType) {
        try {
            const created = await backend.createFile(destination, name, fileType);
            this.log(`Created ${created}`);
            this.refreshExplorer();
            return created;
        } catch (err) {
            await this._handleError("Cannot create file", err);
            return null;
        }
    }

    async createDirectory(destination, name) {
        try {
            const created = await backend.createDirectory(destination, name);
            this.log(`Created folder ${created}`);
            this.refreshExplorer();
            return created;
        } catch (err) {
            await this._handleError("Cannot create folder", err);
            return null;
        }
    }

    async deletePath(path) {
        try {
            await backend.deletePath(path);
            this.log(`Deleted ${path}`);
            this.refreshExplorer();
            return true;
        } catch (err) {
            await this._handleError("Cannot delete", err);
            return false;
        }
    }

    _updateOpenTabPaths(oldPath, newPath) {
        const normalizedOld = String(oldPath ?? "").replace(/\\/g, "/");
        const normalizedNew = String(newPath ?? "").replace(/\\/g, "/");
        for (const tab of this.tabs) {
            const tabPath = String(tab.path ?? "").replace(/\\/g, "/");
            if (!tabPath) continue;
            let updated = null;
            if (tabPath === normalizedOld) {
                updated = normalizedNew;
            } else if (tabPath.startsWith(`${normalizedOld}/`)) {
                updated = `${normalizedNew}${tabPath.slice(normalizedOld.length)}`;
            }
            if (!updated) continue;
            tab.document.fileData?.setPath?.(updated);
            tab.title = tab.document.fileData?.fileName || tab.title;
            tab.emit();
        }
    }

    async renamePath(oldPath, newPath) {
        try {
            const renamed = await backend.renamePath(oldPath, newPath);
            this._updateOpenTabPaths(oldPath, renamed);
            this.log(`Moved ${oldPath} → ${renamed}`);
            this.refreshExplorer();
            return renamed;
        } catch (err) {
            await this._handleError("Cannot move/rename", err);
            return null;
        }
    }

    _closeTabsForPaths(paths) {
        const targets = new Set(
            (paths ?? []).map((path) => String(path).replace(/\\/g, "/")),
        );
        for (const tab of [...this.tabs]) {
            const tabPath = String(tab.path ?? "").replace(/\\/g, "/");
            if (tabPath && targets.has(tabPath)) this.closeTab(tab.id);
        }
    }

    async combinePgnFiles(paths, { deleteSources = false } = {}) {
        const uniquePaths = [
            ...new Set((paths ?? []).filter(Boolean)),
        ];
        if (uniquePaths.length < 2) {
            this.setStatus(
                "Select at least two PGN files to combine",
                true,
            );
            return null;
        }
        try {
            const destination = parentDirectory(uniquePaths[0]);
            const name = `${baseName(uniquePaths[0])}-combined`;
            const target = await backend.combinePgnFiles(
                uniquePaths,
                destination,
                name,
                deleteSources,
            );
            if (deleteSources) this._closeTabsForPaths(uniquePaths);
            const message = deleteSources
                ? `Combined ${uniquePaths.length} PGNs into ${baseName(target)} and removed originals`
                : `Combined ${uniquePaths.length} PGNs into ${baseName(target)}`;
            this.log(message);
            this.setStatus(message);
            this.refreshExplorer();
            return target;
        } catch (err) {
            await this._handleError("Cannot combine PGN files", err);
            return null;
        }
    }

    async decouplePgnFile(path, { deleteSource = false } = {}) {
        if (!path) return null;
        try {
            const outputs = await backend.decouplePgnFile(
                path,
                null,
                deleteSource,
            );
            if (deleteSource) this._closeTabsForPaths([path]);
            const message = deleteSource
                ? `Decoupled ${baseName(path)} into ${outputs.length} files and deleted original`
                : `Decoupled ${baseName(path)} into ${outputs.length} files`;
            this.log(message);
            this.setStatus(message);
            this.refreshExplorer();
            return outputs;
        } catch (err) {
            await this._handleError("Cannot decouple PGN", err);
            return null;
        }
    }

    async openWithDialog() {
        try {
            const { open } = await import("@tauri-apps/plugin-dialog");
            const selection = await open({
                multiple: false,
                filters: [
                    {
                        name: "Chess Documents",
                        extensions: ["pgn", "rpgn", "dbpgn"],
                    },
                ],
            });
            if (selection) await this.openFile(selection);
        } catch (err) {
            await this._handleError("Cannot open file", err);
        }
    }

    async saveAsWithDialog() {
        const active = this._activeController();
        if (!active || typeof active.save !== "function") return null;
        try {
            const { save } = await import("@tauri-apps/plugin-dialog");
            const name = active.document.fileData.fileName || active.title;
            const path = await save({
                defaultPath: `${this.workspaceRoot}/${name}`,
                filters: [
                    {
                        name: "Chess Documents",
                        extensions: ["pgn", "rpgn", "dbpgn"],
                    },
                ],
            });
            if (!path) return null;
            return await this.saveTab(active.id, { path, asNew: true });
        } catch (err) {
            await this._handleError("Cannot save file", err);
            return null;
        }
    }
}

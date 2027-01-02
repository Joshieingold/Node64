import { useSyncExternalStore } from "react";
import { Chess } from "chess.js";
import { PUZZLE_LIBRARY, puzzleTitle } from "./PuzzleLibrary.js";
import { parseTypedMove } from "./Utils/TypedMove.js";

const STORAGE_KEY = "node64.puzzleLibrary.v1";
const DEFAULT_LICHESS_RATING = 1500;
const LICHESS_K_FACTOR = 32;

/** Local calendar day key used for daily puzzle completion / rating limits. */
export function localDateKey(date = new Date()) {
    const value = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(value.getTime())) return "";
    const pad = (part) => String(part).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(
        value.getDate(),
    )}`;
}

export const DEFAULT_PUZZLE_SET_ID = "builtin";
export const USER_PUZZLE_SET_ID = "user";
export const FAILED_PUZZLE_SET_ID = "failed";

function emptyState() {
    return {
        version: 1,
        activeSetId: DEFAULT_PUZZLE_SET_ID,
        sets: [
            {
                id: USER_PUZZLE_SET_ID,
                name: "My Puzzles",
                kind: "user",
                puzzles: [],
            },
        ],
        progress: {},
        lichess: {
            playerRating: DEFAULT_LICHESS_RATING,
            ratedGames: 0,
            lastDelta: 0,
            lastRatedPuzzleId: null,
        },
        updatedAt: null,
    };
}

function storage() {
    try {
        if (typeof localStorage === "undefined") return null;
        return localStorage;
    } catch {
        return null;
    }
}

function isValidFen(fen) {
    try {
        new Chess(fen);
        return true;
    } catch {
        return false;
    }
}

function normalizeStoredPuzzle(raw) {
    if (!raw || typeof raw !== "object") return null;
    const fen = String(raw.fen ?? "").trim();
    if (!fen || !isValidFen(fen)) return null;
    if (!Array.isArray(raw.solution) || raw.solution.length === 0) {
        return null;
    }
    const solution = raw.solution.map((move) => String(move).trim()).filter(Boolean);
    if (solution.length !== raw.solution.length) return null;
    const themes = Array.isArray(raw.themes)
        ? raw.themes.map((theme) => String(theme)).filter(Boolean)
        : [];
    const source = raw.source ?? "User";
    const isLichess = raw.affectsRating === true || source === "Lichess";
    const rating = Number.isFinite(Number(raw.rating)) ? Number(raw.rating) : null;
    return {
        ...raw,
        id: String(raw.id),
        fen,
        solution,
        themes,
        themeLabel: themes.join(" · "),
        title: raw.title || puzzleTitle({ themes }),
        rating,
        source,
        builtin: raw.builtin === true,
        affectsRating: isLichess && raw.builtin !== true,
        lichessId: raw.lichessId ?? null,
    };
}

function normalizeState(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== "object") return base;
    const sets = [];
    const seenSetIds = new Set();
    for (const set of Array.isArray(raw.sets) ? raw.sets : []) {
        if (!set || typeof set.id !== "string") continue;
        const id = set.id.trim();
        if (!id || seenSetIds.has(id)) continue;
        seenSetIds.add(id);
        const puzzles = [];
        const seenPuzzles = new Set();
        for (const puzzle of Array.isArray(set.puzzles) ? set.puzzles : []) {
            const normalized = normalizeStoredPuzzle(puzzle);
            if (!normalized || seenPuzzles.has(normalized.id)) continue;
            seenPuzzles.add(normalized.id);
            puzzles.push(normalized);
        }
        sets.push({
            id,
            name: String(set.name ?? id),
            kind: set.kind ?? "custom",
            puzzles,
        });
    }
    if (!sets.some((set) => set.id === USER_PUZZLE_SET_ID)) {
        sets.unshift({
            id: USER_PUZZLE_SET_ID,
            name: "My Puzzles",
            kind: "user",
            puzzles: [],
        });
    }
    const progress = {};
    if (raw.progress && typeof raw.progress === "object") {
        for (const [id, entry] of Object.entries(raw.progress)) {
            if (!entry || typeof entry !== "object") continue;
            progress[id] = {
                attempted: !!entry.attempted,
                attempts: Number(entry.attempts) || 0,
                solved: !!entry.solved,
                failed: !!entry.failed,
                solvedCount: Number(entry.solvedCount) || 0,
                failedCount: Number(entry.failedCount) || 0,
                lastResult: entry.lastResult ?? null,
                lastAt: entry.lastAt ?? null,
                solvedAt: entry.solvedAt ?? null,
                failedAt: entry.failedAt ?? null,
                lastResultDate: entry.lastResultDate ?? null,
            };
        }
    }
    const lichessRaw = raw.lichess && typeof raw.lichess === "object" ? raw.lichess : {};
    const lichess = {
        playerRating:
            Number.isFinite(Number(lichessRaw.playerRating)) &&
            Number(lichessRaw.playerRating) > 0
                ? Number(lichessRaw.playerRating)
                : DEFAULT_LICHESS_RATING,
        ratedGames: Number(lichessRaw.ratedGames) || 0,
        lastDelta: Number(lichessRaw.lastDelta) || 0,
        lastRatedPuzzleId: lichessRaw.lastRatedPuzzleId ?? null,
    };
    const validSetIds = new Set([
        DEFAULT_PUZZLE_SET_ID,
        FAILED_PUZZLE_SET_ID,
        ...sets.map((set) => set.id),
    ]);
    return {
        version: 1,
        activeSetId: validSetIds.has(raw.activeSetId)
            ? raw.activeSetId
            : DEFAULT_PUZZLE_SET_ID,
        sets,
        progress,
        lichess,
        updatedAt: raw.updatedAt ?? null,
    };
}

function loadState() {
    const store = storage();
    if (!store) return emptyState();
    try {
        const text = store.getItem(STORAGE_KEY);
        if (!text) return emptyState();
        return normalizeState(JSON.parse(text));
    } catch {
        return emptyState();
    }
}

let state = loadState();
const listeners = new Set();

function persist(next) {
    state = {
        ...next,
        updatedAt: new Date().toISOString(),
    };
    const store = storage();
    if (store) {
        try {
            store.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            // Storage may be unavailable or full; keep the in-memory state.
        }
    }
    for (const listener of listeners) listener();
    return state;
}

export function subscribePuzzleLibrary(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function getPuzzleLibrarySnapshot() {
    return state;
}

export function usePuzzleLibraryStore() {
    return useSyncExternalStore(
        subscribePuzzleLibrary,
        getPuzzleLibrarySnapshot,
        getPuzzleLibrarySnapshot,
    );
}

export function builtinPuzzles() {
    return PUZZLE_LIBRARY.map((puzzle) => ({
        ...puzzle,
        themes: [...(puzzle.themes ?? [])],
        solution: [...(puzzle.solution ?? [])],
        source: "Built-in",
        builtin: true,
        affectsRating: false,
    }));
}

export function getPuzzleSetList(snapshot = state) {
    const sets = [
        {
            id: DEFAULT_PUZZLE_SET_ID,
            name: "Built-in",
            kind: "builtin",
            count: PUZZLE_LIBRARY.length,
            puzzleCount: PUZZLE_LIBRARY.length,
        },
        ...snapshot.sets.map((set) => ({
            id: set.id,
            name: set.name,
            kind: set.kind,
            count: set.puzzles.length,
            puzzleCount: set.puzzles.length,
        })),
    ];
    const failed = getFailedPuzzles(snapshot).length;
    sets.push({
        id: FAILED_PUZZLE_SET_ID,
        name: "Failed puzzles",
        kind: "failed",
        count: failed,
        puzzleCount: failed,
    });
    return sets;
}

export function getPuzzleSetPuzzles(setId, snapshot = state) {
    if (setId === DEFAULT_PUZZLE_SET_ID) return builtinPuzzles();
    if (setId === FAILED_PUZZLE_SET_ID) {
        return getFailedPuzzles(snapshot);
    }
    const set = snapshot.sets.find((entry) => entry.id === setId);
    if (!set) return [];
    return set.puzzles.map((puzzle) => ({
        ...puzzle,
        themes: [...(puzzle.themes ?? [])],
        solution: [...(puzzle.solution ?? [])],
        source: puzzle.source ?? "User",
        affectsRating: puzzle.affectsRating === true,
    }));
}

export function getAllStoredPuzzles(snapshot = state) {
    const map = new Map();
    for (const puzzle of builtinPuzzles()) map.set(puzzle.id, puzzle);
    for (const set of snapshot.sets) {
        for (const puzzle of set.puzzles) {
            // Prefer a library/user set puzzle over the built-in placeholder
            // when ids collide, and remember its source.
            map.set(puzzle.id, {
                ...puzzle,
                setId: set.id,
                setName: set.name,
            });
        }
    }
    return [...map.values()];
}

export function getPuzzleById(puzzleId, snapshot = state) {
    return getAllStoredPuzzles(snapshot).find((puzzle) => puzzle.id === puzzleId) ?? null;
}

export function getPuzzleProgress(puzzleId, snapshot = state) {
    return snapshot.progress[puzzleId] ?? null;
}

/**
 * Whether the puzzle already has a recorded result on the given local day.
 * Puzzles done today are moved to the end of a session and do not change the
 * local Lichess rating again until the next day.
 */
export function isPuzzleDoneToday(
    puzzleId,
    date = new Date(),
    snapshot = state,
) {
    const entry = snapshot.progress[String(puzzleId)];
    if (!entry?.lastResultDate) return false;
    return entry.lastResultDate === localDateKey(date);
}

export function getFailedPuzzles(snapshot = state) {
    const all = new Map();
    for (const puzzle of builtinPuzzles()) all.set(puzzle.id, puzzle);
    for (const set of snapshot.sets) {
        for (const puzzle of set.puzzles) {
            all.set(puzzle.id, {
                ...puzzle,
                setId: set.id,
                setName: set.name,
            });
        }
    }
    const failed = [];
    for (const [id, entry] of Object.entries(snapshot.progress)) {
        if (!entry?.failed) continue;
        const puzzle = all.get(id);
        if (puzzle) failed.push(puzzle);
    }
    return failed.sort((a, b) => {
        const aTime = Date.parse(snapshot.progress[a.id]?.failedAt ?? 0) || 0;
        const bTime = Date.parse(snapshot.progress[b.id]?.failedAt ?? 0) || 0;
        return bTime - aTime;
    });
}

export function getPuzzleStats(snapshot = state) {
    const entries = Object.values(snapshot.progress);
    const attempted = entries.filter((entry) => entry.attempted).length;
    const solved = entries.filter((entry) => entry.solved).length;
    const failed = entries.filter((entry) => entry.failed).length;
    const solvedCount = entries.reduce((sum, entry) => sum + entry.solvedCount, 0);
    const failedCount = entries.reduce((sum, entry) => sum + entry.failedCount, 0);
    const attempts = entries.reduce((sum, entry) => sum + entry.attempts, 0);
    const finished = solvedCount + failedCount;
    return {
        attempted,
        solved,
        failed,
        solvedCount,
        failedCount,
        attempts,
        totalPuzzles: getAllStoredPuzzles(snapshot).length,
        accuracy: finished > 0 ? Math.round((solvedCount / finished) * 100) : 0,
        playerRating: snapshot.lichess.playerRating,
        ratedGames: snapshot.lichess.ratedGames,
        lastDelta: snapshot.lichess.lastDelta,
    };
}

export function getActiveSetId(snapshot = state) {
    return snapshot.activeSetId || DEFAULT_PUZZLE_SET_ID;
}

export function setActiveSetId(setId) {
    const valid = getPuzzleSetList().some((set) => set.id === setId);
    const next = valid ? setId : DEFAULT_PUZZLE_SET_ID;
    if (state.activeSetId === next) return state;
    return persist({ ...state, activeSetId: next });
}

function ensureUserSet(snapshot, setName = null) {
    const requestedName = String(setName ?? "").trim() || "My Puzzles";
    const normalized = requestedName.toLowerCase();
    const existing = snapshot.sets.find(
        (set) =>
            set.name.trim().toLowerCase() === normalized ||
            (normalized === "my puzzles" && set.id === USER_PUZZLE_SET_ID),
    );
    if (existing) return existing;
    const baseId = `${USER_PUZZLE_SET_ID}:${requestedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "set"}`;
    let id = baseId;
    let suffix = 2;
    while (snapshot.sets.some((set) => set.id === id)) {
        id = `${baseId}-${suffix++}`;
    }
    return { id, name: requestedName, kind: "user", puzzles: [] };
}

export function makePuzzleId(prefix = "user") {
    return `${prefix}:${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
}

/**
 * Parse a whitespace/comma separated list of SAN or UCI moves from a FEN.
 * Returns { solution: [uci...], moves: [...] } or { error }.
 */
export function parsePuzzleSolution(fen, input) {
    const raw = String(input ?? "").trim();
    if (!raw) return { error: "Enter at least one solution move." };
    const tokens = raw
        .replace(/[(),]/g, " ")
        .replace(/\{[^}]*\}/g, " ")
        .split(/\s+/)
        .map((token) => token.replace(/^\d+\.+/, "").trim())
        .filter(Boolean)
        .filter((token) => !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
    if (tokens.length === 0) {
        return { error: "Enter at least one solution move." };
    }
    const game = new Chess(fen);
    const solution = [];
    const moves = [];
    for (const token of tokens) {
        const result = parseTypedMove(game.fen(), token);
        if (result.error) {
            return {
                error: `Move ${moves.length + 1} (“${token}”) is not legal: ${result.error}`,
            };
        }
        const played = game.move({
            from: result.move.from,
            to: result.move.to,
            promotion: result.move.promotion,
        });
        if (!played) {
            return { error: `Move ${moves.length + 1} could not be played.` };
        }
        solution.push(`${played.from}${played.to}${played.promotion ?? ""}`);
        moves.push({
            san: played.san,
            from: played.from,
            to: played.to,
            promotion: played.promotion ?? undefined,
            color: played.color,
        });
    }
    return { solution, moves };
}

export function validateUserPuzzle(raw) {
    if (!raw || typeof raw !== "object") return { error: "Invalid puzzle data." };
    const fen = String(raw.fen ?? "").trim();
    if (!fen || !isValidFen(fen)) {
        return { error: "The current position is not a valid chess position." };
    }
    const parsed = parsePuzzleSolution(fen, raw.solutionInput ?? (Array.isArray(raw.solution) ? raw.solution.join(" ") : raw.solution));
    if (parsed.error) return parsed;
    return { puzzle: { ...raw, fen, solution: parsed.solution } };
}

export function addUserPuzzle(raw, { setName = "My Puzzles", setId = null } = {}) {
    const validated = validateUserPuzzle(raw);
    if (validated.error) throw new Error(validated.error);
    let snapshot = state;
    let targetSet = setId
        ? snapshot.sets.find((set) => set.id === setId)
        : null;
    if (!targetSet) {
        targetSet = ensureUserSet(snapshot, setName);
        if (!snapshot.sets.some((set) => set.id === targetSet.id)) {
            snapshot = { ...snapshot, sets: [...snapshot.sets, targetSet] };
        }
    }
    const source = raw.source === "Lichess" ? "Lichess" : "User";
    const themes = Array.isArray(raw.themes)
        ? raw.themes.map((theme) => String(theme).trim()).filter(Boolean)
        : String(raw.themes ?? "")
              .split(/[,\s]+/)
              .map((theme) => theme.trim())
              .filter(Boolean);
    const puzzle = normalizeStoredPuzzle({
        ...raw,
        ...validated.puzzle,
        id: raw.id ? String(raw.id) : makePuzzleId("user"),
        title: String(raw.title ?? "").trim() || puzzleTitle({ themes }),
        themes,
        source,
        affectsRating: false,
        builtin: false,
        createdAt: new Date().toISOString(),
    });
    if (!puzzle) throw new Error("Could not create the puzzle.");
    const nextSets = snapshot.sets.map((set) => {
        if (set.id !== targetSet.id) return set;
        const exists = set.puzzles.some((entry) => entry.id === puzzle.id);
        return {
            ...set,
            puzzles: exists
                ? set.puzzles.map((entry) =>
                      entry.id === puzzle.id ? puzzle : entry,
                  )
                : [...set.puzzles, puzzle],
        };
    });
    persist({
        ...snapshot,
        sets: nextSets,
        activeSetId: targetSet.id,
    });
    return {
        puzzle,
        set: nextSets.find((set) => set.id === targetSet.id),
    };
}

function angleLabel(angle) {
    const spaced = String(angle ?? "mix")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[-_]+/g, " ")
        .replace(/([a-zA-Z])(\d)/g, "$1 $2")
        .replace(/\s+/g, " ")
        .trim();
    return spaced
        .split(" ")
        .map((word, index) => {
            if (index > 0 && /^(in|on|of|to|for|and)$/i.test(word)) {
                return word.toLowerCase();
            }
            return index === 0
                ? word.charAt(0).toUpperCase() + word.slice(1)
                : word;
        })
        .join(" ");
}

export function saveLichessPuzzles(
    puzzles,
    { angle = "mix", setName = null } = {},
) {
    const incoming = (puzzles ?? [])
        .map(normalizeStoredPuzzle)
        .filter(Boolean)
        .map((puzzle) => ({
            ...puzzle,
            source: "Lichess",
            affectsRating: true,
            builtin: false,
        }));
    if (incoming.length === 0) {
        throw new Error("No valid Lichess puzzles were downloaded.");
    }
    const label = angleLabel(angle);
    const targetName = String(setName ?? "").trim() || `Lichess · ${label}`;
    const baseId = `lichess:${String(angle ?? "mix")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}`;
    let nextSet = state.sets.find(
        (set) =>
            set.id === baseId ||
            (!setName &&
                set.name.trim().toLowerCase() === targetName.toLowerCase()),
    );
    const sets = [...state.sets];
    if (!nextSet) {
        let id = baseId;
        let suffix = 2;
        while (sets.some((set) => set.id === id)) {
            id = `${baseId}-${suffix++}`;
        }
        nextSet = { id, name: targetName, kind: "lichess", puzzles: [] };
        sets.push(nextSet);
    }
    const existing = new Map(nextSet.puzzles.map((puzzle) => [puzzle.id, puzzle]));
    let added = 0;
    for (const puzzle of incoming) {
        if (!existing.has(puzzle.id)) added++;
        existing.set(puzzle.id, puzzle);
    }
    const updated = {
        ...nextSet,
        puzzles: [...existing.values()],
    };
    const nextSets = sets.map((set) => (set.id === updated.id ? updated : set));
    persist({
        ...state,
        sets: nextSets,
        activeSetId: updated.id,
    });
    return {
        setId: updated.id,
        setName: updated.name,
        added,
        total: updated.puzzles.length,
        puzzles: incoming,
    };
}

export function recordPuzzleAttempt(puzzle) {
    if (!puzzle?.id) return state;
    const id = String(puzzle.id);
    const previous = state.progress[id] ?? {
        attempted: false,
        attempts: 0,
        solved: false,
        failed: false,
        solvedCount: 0,
        failedCount: 0,
        lastResult: null,
        lastAt: null,
        solvedAt: null,
        failedAt: null,
        lastResultDate: null,
    };
    const now = new Date().toISOString();
    return persist({
        ...state,
        progress: {
            ...state.progress,
            [id]: {
                ...previous,
                attempted: true,
                attempts: previous.attempts + 1,
                lastAt: now,
            },
        },
    });
}

export function recordPuzzleResult(puzzle, result) {
    if (!puzzle?.id) return state;
    if (result !== "solved" && result !== "failed") return state;
    const id = String(puzzle.id);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const today = localDateKey(nowDate);
    const previous = state.progress[id] ?? {
        attempted: false,
        attempts: 0,
        solved: false,
        failed: false,
        solvedCount: 0,
        failedCount: 0,
        lastResult: null,
        lastAt: null,
        solvedAt: null,
        failedAt: null,
        lastResultDate: null,
    };
    const isSolved = result === "solved";
    const alreadyDoneToday = previous.lastResultDate === today;
    const entry = {
        ...previous,
        attempted: true,
        solved: isSolved,
        failed: !isSolved,
        solvedCount: previous.solvedCount + (isSolved ? 1 : 0),
        failedCount: previous.failedCount + (isSolved ? 0 : 1),
        lastResult: result,
        lastAt: now,
        lastResultDate: today,
        solvedAt: isSolved ? now : previous.solvedAt,
        failedAt: isSolved ? previous.failedAt : now,
    };
    let lichess = state.lichess;
    const affectsRating =
        puzzle.affectsRating === true &&
        puzzle.builtin !== true &&
        puzzle.source === "Lichess" &&
        !alreadyDoneToday;
    if (affectsRating) {
        const currentRating = Number(lichess.playerRating) || DEFAULT_LICHESS_RATING;
        const puzzleRating =
            Number.isFinite(Number(puzzle.rating)) && Number(puzzle.rating) > 0
                ? Number(puzzle.rating)
                : DEFAULT_LICHESS_RATING;
        const expected =
            1 / (1 + Math.pow(10, (puzzleRating - currentRating) / 400));
        const score = isSolved ? 1 : 0;
        const nextRating = Math.max(
            100,
            Math.round(currentRating + LICHESS_K_FACTOR * (score - expected)),
        );
        lichess = {
            ...lichess,
            playerRating: nextRating,
            ratedGames: (lichess.ratedGames ?? 0) + 1,
            lastDelta: nextRating - currentRating,
            lastRatedPuzzleId: id,
        };
    }
    return persist({
        ...state,
        progress: {
            ...state.progress,
            [id]: entry,
        },
        lichess,
    });
}

export function deletePuzzleFromSet(setId, puzzleId) {
    return persist({
        ...state,
        sets: state.sets.map((set) =>
            set.id === setId
                ? {
                      ...set,
                      puzzles: set.puzzles.filter(
                          (puzzle) => puzzle.id !== puzzleId,
                      ),
                  }
                : set,
        ),
    });
}

export function resetLichessRating() {
    return persist({
        ...state,
        lichess: {
            playerRating: DEFAULT_LICHESS_RATING,
            ratedGames: 0,
            lastDelta: 0,
            lastRatedPuzzleId: null,
        },
    });
}

export function resetPuzzleStoreForTests() {
    state = emptyState();
    const store = storage();
    if (store) {
        try {
            store.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
    }
    for (const listener of listeners) listener();
}

export const PUZZLE_STORAGE_KEY = STORAGE_KEY;

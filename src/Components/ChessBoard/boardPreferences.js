import { useSyncExternalStore } from "react";

const STORAGE_KEY = "node64.boardPreferences";

export const BOARD_SIZE_MIN = 320;
export const BOARD_SIZE_MAX = 800;
export const BOARD_SIZE_STEP = 16;

export const PIECE_THEMES = [
    { id: "classic", label: "Classic" },
    { id: "ocean", label: "Ocean" },
    { id: "forest", label: "Forest" },
    { id: "crimson", label: "Crimson" },
];

export const BOARD_COLOR_PRESETS = [
    { id: "classic", label: "Classic Blue", light: "#dee3e9", dark: "#8ca2b3" },
    { id: "tournament", label: "Tournament Green", light: "#eeeed2", dark: "#769656" },
    { id: "walnut", label: "Walnut", light: "#f0d9b5", dark: "#b58863" },
    { id: "slate", label: "Slate", light: "#d7dce2", dark: "#64748b" },
    { id: "orchid", label: "Orchid", light: "#ece3f2", dark: "#8d6cab" },
    { id: "midnight", label: "Midnight", light: "#cbd5e1", dark: "#334155" },
];

export const DEFAULT_BOARD_PREFERENCES = {
    size: 34 * 16,
    pieceSet: "classic",
    lightSquare: "#dee3e9",
    darkSquare: "#8ca2b3",
    lightSquareSvg: "",
    darkSquareSvg: "",
};

function clampSize(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return DEFAULT_BOARD_PREFERENCES.size;
    return Math.min(
        BOARD_SIZE_MAX,
        Math.max(BOARD_SIZE_MIN, Math.round(number)),
    );
}

function normalizeColor(value, fallback) {
    if (typeof value !== "string") return fallback;
    const trimmed = value.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
    if (/^#[0-9a-f]{3}$/.test(trimmed)) {
        return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    return fallback;
}

function normalizeSvgDataUrl(value) {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    if (!trimmed.startsWith("data:image/svg+xml")) return "";
    if (trimmed.length > 2_500_000) return "";
    return trimmed;
}

function normalizePreferences(raw) {
    const input = raw && typeof raw === "object" ? raw : {};
    const validPieceSet = PIECE_THEMES.some(
        (theme) => theme.id === input.pieceSet,
    )
        ? input.pieceSet
        : DEFAULT_BOARD_PREFERENCES.pieceSet;
    return {
        size: clampSize(input.size ?? DEFAULT_BOARD_PREFERENCES.size),
        pieceSet: validPieceSet,
        lightSquare: normalizeColor(
            input.lightSquare,
            DEFAULT_BOARD_PREFERENCES.lightSquare,
        ),
        darkSquare: normalizeColor(
            input.darkSquare,
            DEFAULT_BOARD_PREFERENCES.darkSquare,
        ),
        lightSquareSvg: normalizeSvgDataUrl(input.lightSquareSvg),
        darkSquareSvg: normalizeSvgDataUrl(input.darkSquareSvg),
    };
}

function loadPreferences() {
    try {
        if (typeof localStorage === "undefined") {
            return { ...DEFAULT_BOARD_PREFERENCES };
        }
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return { ...DEFAULT_BOARD_PREFERENCES };
        return normalizePreferences(JSON.parse(stored));
    } catch {
        return { ...DEFAULT_BOARD_PREFERENCES };
    }
}

let current = loadPreferences();
const listeners = new Set();

function savePreferences() {
    try {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
        }
    } catch {
        // Ignore storage failures (private mode, quota, etc.).
    }
}

export function getBoardPreferences() {
    return current;
}

export function updateBoardPreferences(patch) {
    const next = normalizePreferences({ ...current, ...patch });
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    current = next;
    savePreferences();
    for (const listener of listeners) listener();
    return current;
}

export function resetBoardPreferences() {
    current = { ...DEFAULT_BOARD_PREFERENCES };
    savePreferences();
    for (const listener of listeners) listener();
    return current;
}

export function subscribeBoardPreferences(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useBoardPreferences() {
    const preferences = useSyncExternalStore(
        subscribeBoardPreferences,
        getBoardPreferences,
        getBoardPreferences,
    );
    return {
        preferences,
        updatePreferences: updateBoardPreferences,
        resetPreferences: resetBoardPreferences,
    };
}

export function getPieceSrc(piece, pieceSet = "classic") {
    const folder = PIECE_THEMES.some((theme) => theme.id === pieceSet)
        ? pieceSet
        : "classic";
    if (folder === "classic") {
        return `/pieces/${piece.color}${piece.type}.svg`;
    }
    return `/pieces/${folder}/${piece.color}${piece.type}.svg`;
}

export function findBoardColorPreset(lightSquare, darkSquare) {
    return (
        BOARD_COLOR_PRESETS.find(
            (preset) =>
                preset.light.toLowerCase() === lightSquare.toLowerCase() &&
                preset.dark.toLowerCase() === darkSquare.toLowerCase(),
        ) ?? null
    );
}

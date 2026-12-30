import { useSyncExternalStore } from "react";

const STORAGE_KEY = "node64.enginePreferences";

export const ENGINE_DEPTH_MIN = 6;
export const ENGINE_DEPTH_MAX = 30;
export const ENGINE_MOVE_TIME_MIN = 200;
export const ENGINE_MOVE_TIME_MAX = 15000;
export const ENGINE_MULTIPV_MIN = 1;
export const ENGINE_MULTIPV_MAX = 5;
export const ENGINE_SKILL_MIN = 0;
export const ENGINE_SKILL_MAX = 20;
export const ENGINE_HASH_OPTIONS = [16, 32, 64, 128, 256, 512];
export const ENGINE_REVIEW_DEPTH_OPTIONS = [12, 16, 20, 24];

export const DEFAULT_ENGINE_PREFERENCES = {
    mode: "depth",
    depth: 16,
    moveTimeMs: 1500,
    multiPv: 1,
    hashMb: 64,
    skillLevel: 20,
    reviewDepth: 16,
    showEvalBar: true,
    showBestMoveArrow: true,
};

function clampInteger(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizePreferences(raw) {
    const input = raw && typeof raw === "object" ? raw : {};
    const bool = (key) =>
        typeof input[key] === "boolean"
            ? input[key]
            : DEFAULT_ENGINE_PREFERENCES[key];
    const hash = clampInteger(
        input.hashMb,
        16,
        512,
        DEFAULT_ENGINE_PREFERENCES.hashMb,
    );
    return {
        mode: input.mode === "time" ? "time" : "depth",
        depth: clampInteger(
            input.depth,
            ENGINE_DEPTH_MIN,
            ENGINE_DEPTH_MAX,
            DEFAULT_ENGINE_PREFERENCES.depth,
        ),
        moveTimeMs: clampInteger(
            input.moveTimeMs,
            ENGINE_MOVE_TIME_MIN,
            ENGINE_MOVE_TIME_MAX,
            DEFAULT_ENGINE_PREFERENCES.moveTimeMs,
        ),
        multiPv: clampInteger(
            input.multiPv,
            ENGINE_MULTIPV_MIN,
            ENGINE_MULTIPV_MAX,
            DEFAULT_ENGINE_PREFERENCES.multiPv,
        ),
        hashMb: ENGINE_HASH_OPTIONS.reduce((closest, option) =>
            Math.abs(option - hash) < Math.abs(closest - hash)
                ? option
                : closest,
        ),
        skillLevel: clampInteger(
            input.skillLevel,
            ENGINE_SKILL_MIN,
            ENGINE_SKILL_MAX,
            DEFAULT_ENGINE_PREFERENCES.skillLevel,
        ),
        reviewDepth: ENGINE_REVIEW_DEPTH_OPTIONS.reduce((closest, option) => {
            const target = clampInteger(
                input.reviewDepth,
                8,
                30,
                DEFAULT_ENGINE_PREFERENCES.reviewDepth,
            );
            return Math.abs(option - target) < Math.abs(closest - target)
                ? option
                : closest;
        }),
        showEvalBar: bool("showEvalBar"),
        showBestMoveArrow: bool("showBestMoveArrow"),
    };
}

function loadPreferences() {
    try {
        if (typeof localStorage === "undefined") {
            return { ...DEFAULT_ENGINE_PREFERENCES };
        }
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return { ...DEFAULT_ENGINE_PREFERENCES };
        return normalizePreferences(JSON.parse(stored));
    } catch {
        return { ...DEFAULT_ENGINE_PREFERENCES };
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
        // Ignore storage failures.
    }
}

export function getEnginePreferences() {
    return current;
}

export function updateEnginePreferences(patch) {
    const next = normalizePreferences({ ...current, ...patch });
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    current = next;
    savePreferences();
    for (const listener of listeners) listener();
    return current;
}

export function resetEnginePreferences() {
    current = { ...DEFAULT_ENGINE_PREFERENCES };
    savePreferences();
    for (const listener of listeners) listener();
    return current;
}

export function subscribeEnginePreferences(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useEnginePreferences() {
    const preferences = useSyncExternalStore(
        subscribeEnginePreferences,
        getEnginePreferences,
        getEnginePreferences,
    );
    return {
        preferences,
        updatePreferences: updateEnginePreferences,
        resetPreferences: resetEnginePreferences,
    };
}

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "node64.trainingPreferences";

export const DEFAULT_TRAINING_PREFERENCES = {
    autoAdvance: true,
    shuffleLines: true,
    transpositions: false,
    hintArrow: true,
    blindfold: false,
    ttsMoves: false,
    typingMoves: false,
};

function normalizePreferences(raw) {
    const input = raw && typeof raw === "object" ? raw : {};
    const bool = (key) =>
        typeof input[key] === "boolean"
            ? input[key]
            : DEFAULT_TRAINING_PREFERENCES[key];
    return {
        autoAdvance: bool("autoAdvance"),
        shuffleLines: bool("shuffleLines"),
        transpositions: bool("transpositions"),
        hintArrow: bool("hintArrow"),
        blindfold: bool("blindfold"),
        ttsMoves: bool("ttsMoves"),
        typingMoves: bool("typingMoves"),
    };
}

function loadPreferences() {
    try {
        if (typeof localStorage === "undefined") {
            return { ...DEFAULT_TRAINING_PREFERENCES };
        }
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return { ...DEFAULT_TRAINING_PREFERENCES };
        return normalizePreferences(JSON.parse(stored));
    } catch {
        return { ...DEFAULT_TRAINING_PREFERENCES };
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

export function getTrainingPreferences() {
    return current;
}

export function updateTrainingPreferences(patch) {
    const next = normalizePreferences({ ...current, ...patch });
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    current = next;
    savePreferences();
    for (const listener of listeners) listener();
    return current;
}

export function subscribeTrainingPreferences(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useTrainingPreferences() {
    const preferences = useSyncExternalStore(
        subscribeTrainingPreferences,
        getTrainingPreferences,
        getTrainingPreferences,
    );
    return { preferences, updatePreferences: updateTrainingPreferences };
}

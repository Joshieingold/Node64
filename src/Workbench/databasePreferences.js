import { useSyncExternalStore } from "react";

const STORAGE_KEY = "node64.databasePreferences";

export const DEFAULT_DATABASE_PREFERENCES = {
    defaultDatabase: "",
};

function normalizePreferences(raw) {
    const input = raw && typeof raw === "object" ? raw : {};
    const defaultDatabase =
        typeof input.defaultDatabase === "string"
            ? input.defaultDatabase.trim()
            : "";
    return { defaultDatabase };
}

function loadPreferences() {
    try {
        if (typeof localStorage === "undefined") {
            return { ...DEFAULT_DATABASE_PREFERENCES };
        }
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return { ...DEFAULT_DATABASE_PREFERENCES };
        return normalizePreferences(JSON.parse(stored));
    } catch {
        return { ...DEFAULT_DATABASE_PREFERENCES };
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

export function getDatabasePreferences() {
    return current;
}

export function updateDatabasePreferences(patch) {
    const next = normalizePreferences({ ...current, ...patch });
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    current = next;
    savePreferences();
    for (const listener of listeners) listener();
    return current;
}

export function subscribeDatabasePreferences(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useDatabasePreferences() {
    const preferences = useSyncExternalStore(
        subscribeDatabasePreferences,
        getDatabasePreferences,
        getDatabasePreferences,
    );
    return { preferences, updatePreferences: updateDatabasePreferences };
}

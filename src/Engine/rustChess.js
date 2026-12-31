import { backend } from "../Workbench/Services/backend";

function hasTauriBridge() {
    return (
        typeof window !== "undefined" &&
        typeof window.__TAURI_INTERNALS__ !== "undefined"
    );
}

/**
 * Ask Rust to generate legal moves for a position. Returns null when running
 * outside Tauri (or if the command fails), so callers can fall back to the
 * in-memory rules engine.
 */
export async function requestRustLegalMoves(fen) {
    if (!fen || !hasTauriBridge()) return null;
    try {
        return await backend.n64LegalMoves(fen);
    } catch {
        return null;
    }
}

/**
 * Ask Rust to classify a reviewed move, including the recursive sacrifice
 * search. Returns null when unavailable so the JS classifier can be used.
 */
export async function classifyMoveWithRust({
    fenBefore,
    playedUci,
    before,
    afterMover,
    bestUci,
}) {
    if (!fenBefore || !playedUci || !before || !afterMover) return null;
    if (!hasTauriBridge()) return null;
    try {
        return await backend.n64ClassifyMove({
            fenBefore,
            playedUci,
            before,
            afterMover,
            bestUci: bestUci ?? null,
        });
    } catch {
        return null;
    }
}

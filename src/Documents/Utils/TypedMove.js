import { Chess } from "chess.js";

/**
 * Parse a user-entered chess move (SAN or UCI/coordinate notation) against a
 * position. Returns `{ move }` on success and `{ error }` on failure so both
 * analysis documents and trainers can share identical input handling.
 */
export function parseTypedMove(fen, input) {
    const raw = String(input ?? "").trim();
    if (!raw) {
        return { error: "Enter a move, for example Nf3 or g1f3" };
    }
    const cleaned = raw
        .replace(/^\s*\d+\.+\s*/, "")
        .replace(/[?!]+$/g, "")
        .trim();
    if (!cleaned) return { error: `Invalid move: ${raw}` };

    let probe;
    try {
        probe = new Chess(fen);
    } catch {
        return { error: "Cannot parse a move from this position" };
    }
    const tryMove = (candidate) => {
        try {
            return probe.move(candidate);
        } catch {
            return null;
        }
    };

    const castling = cleaned.match(/^(o-o(?:-o)?)([+#]?)$/i);
    const normalized = castling
        ? castling[1].toUpperCase() + castling[2]
        : cleaned;

    let parsed = tryMove(normalized);
    if (!parsed) {
        const coordinate = cleaned.match(
            /^([a-h][1-8])[-x]?([a-h][1-8])([qrbnQRBN])?$/,
        );
        if (coordinate) {
            parsed = tryMove({
                from: coordinate[1],
                to: coordinate[2],
                promotion: coordinate[3]?.toLowerCase(),
            });
        }
    }
    if (!parsed && /^[a-z]/i.test(cleaned)) {
        parsed = tryMove(cleaned[0].toUpperCase() + cleaned.slice(1));
    }
    if (!parsed) return { error: `Illegal move: ${raw}` };
    return { move: parsed };
}

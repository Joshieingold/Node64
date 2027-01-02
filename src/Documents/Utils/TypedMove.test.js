import { describe, expect, it } from "vitest";
import { parseTypedMove } from "./TypedMove";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("parseTypedMove", () => {
    it("parses SAN moves", () => {
        const result = parseTypedMove(START, "Nf3");
        expect(result.error).toBeUndefined();
        expect(result.move.from).toBe("g1");
        expect(result.move.to).toBe("f3");
        expect(result.move.san).toBe("Nf3");
    });

    it("parses coordinate/UCI moves and strips move numbers", () => {
        const result = parseTypedMove(START, "1. e2e4!");
        expect(result.error).toBeUndefined();
        expect(result.move.from).toBe("e2");
        expect(result.move.to).toBe("e4");
    });

    it("parses castling in both SAN and O-O notation", () => {
        const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
        expect(parseTypedMove(fen, "O-O").move.to).toBe("g1");
        expect(parseTypedMove(fen, "0-0-0").move.to).toBe("c1");
    });

    it("handles promotions", () => {
        const fen = "8/P7/8/8/8/8/8/K6k w - - 0 1";
        const san = parseTypedMove(fen, "a8=Q");
        expect(san.error).toBeUndefined();
        expect(san.move.promotion).toBe("q");
        const uci = parseTypedMove(fen, "a7a8n");
        expect(uci.error).toBeUndefined();
        expect(uci.move.promotion).toBe("n");
    });

    it("reports helpful errors for empty and illegal input", () => {
        expect(parseTypedMove(START, "").error).toMatch(/Enter a move/);
        expect(parseTypedMove(START, "e2e5").error).toMatch(/Illegal move/);
        expect(parseTypedMove("not-a-fen", "e4").error).toMatch(
            /Cannot parse a move/,
        );
    });
});

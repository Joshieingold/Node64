import { describe, expect, it, vi } from "vitest";
import { Chess } from "chess.js";
import {
    fetchLichessNextPuzzle,
    fetchLichessPuzzleBatch,
    lichessPuzzleBatchUrl,
    lichessPuzzleNextUrl,
    normalizeLichessPuzzle,
    parseLichessPuzzleBatch,
} from "./lichessPuzzles";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function payload(id, overrides = {}) {
    return {
        puzzle: {
            id,
            rating: 1450,
            themes: ["mateIn1", "short"],
            solution: ["e2e4"],
            ...overrides,
        },
        game: { id: `game-${id}`, pgn: "1. e4 *" },
        fen: START_FEN,
    };
}

function response(body, { ok = true, status = 200 } = {}) {
    return {
        ok,
        status,
        text: async () => body,
    };
}

describe("lichessPuzzles", () => {
    it("builds next and batch URLs", () => {
        expect(lichessPuzzleNextUrl({ angle: "mateIn2", difficulty: "hard" })).toBe(
            "https://lichess.org/api/puzzle/next?angle=mateIn2&difficulty=hard",
        );
        expect(lichessPuzzleBatchUrl("mateIn1")).toBe(
            "https://lichess.org/api/puzzle/batch/mateIn1",
        );
    });

    it("normalizes a puzzle and derives the FEN from the game PGN", () => {
        const game = new Chess();
        game.move("e4");
        game.move("e5");
        game.move("Nf3");
        game.move("Nc6");
        const puzzle = normalizeLichessPuzzle({
            puzzle: {
                id: "pgn-fen",
                initialPly: 4,
                solution: ["f1c4"],
                rating: "1520",
                themes: ["opening"],
            },
            game: { id: "g1", pgn: "1. e4 e5 2. Nf3 Nc6 *" },
        });
        expect(puzzle.id).toBe("lichess:pgn-fen");
        expect(puzzle.fen).toBe(game.fen());
        expect(puzzle.solution).toEqual(["f1c4"]);
        expect(puzzle.rating).toBe(1520);
        expect(puzzle.affectsRating).toBe(true);
        expect(puzzle.source).toBe("Lichess");
    });

    it("parses both NDJSON and JSON array batch payloads and dedupes", () => {
        const ndjson = `${JSON.stringify(payload("a"))}\nnot-json\n${JSON.stringify(payload("b"))}\n${JSON.stringify(payload("a"))}`;
        const fromLines = parseLichessPuzzleBatch(ndjson);
        expect(fromLines.map((puzzle) => puzzle.id)).toEqual([
            "lichess:a",
            "lichess:b",
        ]);
        const fromArray = parseLichessPuzzleBatch(
            JSON.stringify([payload("c"), payload("d")]),
        );
        expect(fromArray).toHaveLength(2);
    });

    it("fetches a single next puzzle from the next endpoint", async () => {
        const fetchImpl = vi.fn(async () => response(JSON.stringify(payload("next"))));
        const puzzle = await fetchLichessNextPuzzle({
            angle: "fork",
            difficulty: "hard",
            fetchImpl,
        });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl.mock.calls[0][0]).toContain("/api/puzzle/next?");
        expect(fetchImpl.mock.calls[0][0]).toContain("angle=fork");
        expect(puzzle.angle).toBe("fork");
        expect(puzzle.lichessId).toBe("next");
    });

    it("downloads a batch with one request and applies the local limit", async () => {
        const body = [
            JSON.stringify(payload("a")),
            JSON.stringify(payload("b")),
            JSON.stringify(payload("c")),
        ].join("\n");
        const fetchImpl = vi.fn(async () => response(body));
        const puzzles = await fetchLichessPuzzleBatch({
            angle: "pin",
            limit: 2,
            fetchImpl,
        });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl.mock.calls[0][0]).toBe(
            "https://lichess.org/api/puzzle/batch/pin",
        );
        expect(puzzles).toHaveLength(2);
        expect(puzzles.every((puzzle) => puzzle.angle === "pin")).toBe(true);
    });

    it("reports friendly errors for failed responses", async () => {
        await expect(
            fetchLichessNextPuzzle({
                fetchImpl: async () => response("", { ok: false, status: 404 }),
            }),
        ).rejects.toThrow(/could not find that puzzle angle/);
        await expect(
            fetchLichessPuzzleBatch({
                angle: "mate",
                fetchImpl: async () => response("", { ok: false, status: 429 }),
            }),
        ).rejects.toThrow(/slow down/);
    });
});

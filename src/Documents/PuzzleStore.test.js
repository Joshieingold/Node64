import { beforeEach, describe, expect, it } from "vitest";
import {
    FAILED_PUZZLE_SET_ID,
    PUZZLE_STORAGE_KEY,
    addUserPuzzle,
    builtinPuzzles,
    deletePuzzleFromSet,
    getFailedPuzzles,
    getPuzzleLibrarySnapshot,
    getPuzzleSetList,
    getPuzzleSetPuzzles,
    getPuzzleStats,
    recordPuzzleAttempt,
    recordPuzzleResult,
    resetPuzzleStoreForTests,
    saveLichessPuzzles,
    setActiveSetId,
} from "./PuzzleStore";

const MATE_FEN = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";

function lichessPuzzle(id = "abc", rating = 1500) {
    return {
        id: `lichess:${id}`,
        lichessId: id,
        fen: MATE_FEN,
        solution: ["d1d8"],
        themes: ["mateIn1"],
        rating,
        source: "Lichess",
        affectsRating: true,
        builtin: false,
    };
}

beforeEach(() => {
    resetPuzzleStoreForTests();
});

describe("PuzzleStore", () => {
    it("provides built-in and user sets and persists changes", () => {
        const sets = getPuzzleSetList();
        expect(sets.find((set) => set.id === "builtin")?.count).toBe(
            builtinPuzzles().length,
        );
        expect(sets.find((set) => set.id === "user")?.name).toBe("My Puzzles");
        expect(sets.find((set) => set.id === FAILED_PUZZLE_SET_ID)).toBeTruthy();
        expect(builtinPuzzles().every((puzzle) => puzzle.builtin)).toBe(true);
        expect(builtinPuzzles().every((puzzle) => !puzzle.affectsRating)).toBe(
            true,
        );
    });

    it("adds a user puzzle from FEN and SAN and never rates it", () => {
        const { puzzle, set } = addUserPuzzle({
            fen: MATE_FEN,
            solutionInput: "Rd8#",
            themes: "mateIn1 backRankMate",
            title: "Back rank",
        });
        expect(puzzle.source).toBe("User");
        expect(puzzle.affectsRating).toBe(false);
        expect(puzzle.solution).toEqual(["d1d8"]);
        expect(set.puzzles).toHaveLength(1);
        expect(getPuzzleSetPuzzles(set.id)).toHaveLength(1);
        expect(getPuzzleLibrarySnapshot().activeSetId).toBe(set.id);

        recordPuzzleResult(getPuzzleSetPuzzles(set.id)[0], "solved");
        expect(getPuzzleStats().playerRating).toBe(1500);
        expect(getPuzzleStats().ratedGames).toBe(0);
        expect(localStorage.getItem(PUZZLE_STORAGE_KEY)).toContain(
            "Back rank",
        );
    });

    it("rejects invalid user puzzle solutions", () => {
        expect(() =>
            addUserPuzzle({ fen: MATE_FEN, solutionInput: "e2e4" }),
        ).toThrow(/not legal/);
        expect(() =>
            addUserPuzzle({ fen: "not a fen", solutionInput: "Rd8" }),
        ).toThrow(/valid chess position/);
    });

    it("saves Lichess batches offline, deduplicates, and groups by angle", () => {
        const result = saveLichessPuzzles(
            [lichessPuzzle("a"), lichessPuzzle("b")],
            { angle: "mateIn1" },
        );
        expect(result.setId).toBe("lichess:matein1");
        expect(result.setName).toBe("Lichess · Mate in 1");
        expect(result.added).toBe(2);
        const again = saveLichessPuzzles([lichessPuzzle("b"), lichessPuzzle("c")], {
            angle: "mateIn1",
        });
        expect(again.added).toBe(1);
        expect(again.total).toBe(3);
        expect(getPuzzleSetPuzzles(result.setId)).toHaveLength(3);
        expect(getPuzzleSetList().some((set) => set.id === result.setId)).toBe(
            true,
        );
    });

    it("tracks attempts, solved/failed state, failed set, and Lichess Elo", () => {
        const saved = saveLichessPuzzles([lichessPuzzle("rated", 1500)], {
            angle: "mix",
        });
        const puzzle = getPuzzleSetPuzzles(saved.setId)[0];

        recordPuzzleAttempt(puzzle);
        recordPuzzleResult(puzzle, "failed");
        let stats = getPuzzleStats();
        expect(stats.attempted).toBe(1);
        expect(stats.failed).toBe(1);
        expect(stats.failedCount).toBe(1);
        expect(stats.accuracy).toBe(0);
        expect(getFailedPuzzles().map((entry) => entry.id)).toContain(
            puzzle.id,
        );
        expect(stats.playerRating).toBeLessThan(1500);
        expect(stats.ratedGames).toBe(1);

        const failedRating = stats.playerRating;
        recordPuzzleResult(puzzle, "solved");
        stats = getPuzzleStats();
        expect(stats.solved).toBe(1);
        expect(stats.failed).toBe(0);
        expect(getFailedPuzzles()).toHaveLength(0);
        expect(stats.ratedGames).toBe(2);
        expect(stats.playerRating).toBeGreaterThan(failedRating);
    });

    it("does not change Lichess rating for built-in puzzles", () => {
        const builtin = builtinPuzzles()[0];
        recordPuzzleResult(builtin, "solved");
        expect(getPuzzleStats().ratedGames).toBe(0);
        expect(getPuzzleStats().playerRating).toBe(1500);
    });

    it("selects valid active sets and deletes user puzzles", () => {
        expect(setActiveSetId("does-not-exist").activeSetId).toBe("builtin");
        const { puzzle, set } = addUserPuzzle({
            fen: MATE_FEN,
            solutionInput: "Rd8",
        });
        expect(setActiveSetId(set.id).activeSetId).toBe(set.id);
        deletePuzzleFromSet(set.id, puzzle.id);
        expect(getPuzzleSetPuzzles(set.id)).toHaveLength(0);
    });
});

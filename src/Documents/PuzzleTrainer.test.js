import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PuzzleTrainer from "./PuzzleTrainer";
import {
    addUserPuzzle,
    getFailedPuzzles,
    getPuzzleSetPuzzles,
    getPuzzleStats,
    resetPuzzleStoreForTests,
    saveLichessPuzzles,
} from "./PuzzleStore";

const MATE_FEN = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
const TWO_MOVE_PUZZLE = {
    id: "two-move",
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    solution: ["d1d8"],
    themes: ["mateIn1"],
    rating: 1500,
    source: "Lichess",
    affectsRating: true,
    builtin: false,
};

beforeEach(() => {
    resetPuzzleStoreForTests();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("PuzzleTrainer", () => {
    it("records a failed attempt on a wrong move and clears wrong state", () => {
        vi.useFakeTimers();
        const saved = saveLichessPuzzles(
            [{ ...TWO_MOVE_PUZZLE, id: "lichess:two-move", lichessId: "two-move" }],
            { angle: "mix" },
        );
        const trainer = new PuzzleTrainer({
            puzzles: getPuzzleSetPuzzles(saved.setId),
            shuffle: false,
            autoAdvance: false,
            setId: saved.setId,
        });
        trainer.movePiece("d1", "d2");
        expect(trainer.status).toBe("wrong-move");
        expect(trainer.stats.mistakes).toBe(1);
        expect(getFailedPuzzles().map((p) => p.id)).toContain(
            "lichess:two-move",
        );
        expect(getPuzzleStats().failed).toBe(1);
        vi.advanceTimersByTime(900);
        expect(trainer.status).toBe("awaiting-user");
        expect(trainer.typedMoveError).toBeNull();
        trainer.dispose();
    });

    it("solves a Lichess puzzle and updates the local rating only when enabled", () => {
        const saved = saveLichessPuzzles(
            [
                {
                    ...TWO_MOVE_PUZZLE,
                    id: "lichess:rated1",
                    lichessId: "rated1",
                    rating: 1500,
                },
            ],
            { angle: "mix" },
        );
        const puzzle = getPuzzleSetPuzzles(saved.setId)[0];
        const trainer = new PuzzleTrainer({
            puzzles: [puzzle],
            shuffle: false,
            autoAdvance: false,
            setId: saved.setId,
        });
        trainer.movePiece("d1", "d8");
        expect(trainer.status).toBe("solved");
        expect(trainer.stats.solved).toBe(1);
        expect(getFailedPuzzles()).toHaveLength(0);
        expect(getPuzzleStats().playerRating).toBe(1516);
        expect(getPuzzleStats().ratedGames).toBe(1);
        trainer.dispose();
    });

    it("does not rate solved built-in or user puzzles", () => {
        const { puzzle } = addUserPuzzle({
            fen: MATE_FEN,
            solutionInput: "Rd8#",
        });
        const trainer = new PuzzleTrainer({
            puzzles: [getPuzzleSetPuzzles("user")[0]],
            shuffle: false,
            autoAdvance: false,
            setId: "user",
        });
        trainer.movePiece("d1", "d8");
        expect(trainer.status).toBe("solved");
        expect(getPuzzleStats().playerRating).toBe(1500);
        expect(getPuzzleStats().ratedGames).toBe(0);
        expect(puzzle.affectsRating).toBe(false);
        trainer.dispose();
    });

    it("auto-advances after solving when enabled and stays when disabled", () => {
        vi.useFakeTimers();
        const second = {
            ...TWO_MOVE_PUZZLE,
            id: "second",
            rating: 1400,
        };
        const trainer = new PuzzleTrainer({
            puzzles: [{ ...TWO_MOVE_PUZZLE, id: "first" }, second],
            shuffle: false,
            autoAdvance: true,
        });
        trainer.movePiece("d1", "d8");
        expect(trainer.status).toBe("solved");
        vi.advanceTimersByTime(900);
        expect(trainer.currentPuzzle.id).toBe("second");
        expect(trainer.status).toBe("awaiting-user");

        trainer.setAutoAdvance(false);
        trainer.movePiece("d1", "d8");
        vi.advanceTimersByTime(2000);
        expect(trainer.currentPuzzle.id).toBe("second");
        expect(trainer.status).toBe("solved");
        trainer.dispose();
    });

    it("records failure when showing the solution and exposes the analysis line", () => {
        const saved = saveLichessPuzzles(
            [{ ...TWO_MOVE_PUZZLE, id: "lichess:line", lichessId: "line" }],
            { angle: "mix" },
        );
        const trainer = new PuzzleTrainer({
            puzzles: getPuzzleSetPuzzles(saved.setId),
            shuffle: false,
            autoAdvance: false,
            setId: saved.setId,
        });
        trainer.showSolution();
        expect(trainer.status).toBe("solution");
        expect(getFailedPuzzles().map((p) => p.id)).toContain(
            "lichess:line",
        );
        const line = trainer.getCurrentPuzzleLine();
        expect(line.fen).toBe(MATE_FEN);
        expect(line.moves).toEqual(["Rd8#"]);
    });

    it("shuffles puzzle order using the injected random source", () => {
        const puzzles = [
            { ...TWO_MOVE_PUZZLE, id: "a" },
            { ...TWO_MOVE_PUZZLE, id: "b" },
            { ...TWO_MOVE_PUZZLE, id: "c" },
        ];
        const trainer = new PuzzleTrainer({
            puzzles,
            shuffle: true,
            random: () => 0,
        });
        expect(trainer.puzzles.map((p) => p.id)).toEqual(["b", "c", "a"]);
        trainer.dispose();
    });

    it("plays full multi-move lines including the automatic opponent reply", () => {
        vi.useFakeTimers();
        const trainer = new PuzzleTrainer({
            puzzles: [
                {
                    id: "multi",
                    fen: "6rk/pp3Rpp/2p5/2n1p1Q1/2B1P2P/2q3P1/2P2KP1/8 w - - 0 1",
                    solution: ["g5g7", "g8g7", "f7f8", "g7g8", "f8g8"],
                    themes: ["mateIn3"],
                },
            ],
            shuffle: false,
            autoAdvance: false,
        });
        trainer.movePiece("g5", "g7");
        expect(trainer.status).toBe("opponent-replying");
        vi.advanceTimersByTime(500);
        expect(trainer.status).toBe("awaiting-user");
        expect(trainer.chessData.animation).toBeTruthy();
        trainer.movePiece("f7", "f8");
        expect(trainer.status).toBe("opponent-replying");
        vi.advanceTimersByTime(500);
        expect(trainer.status).toBe("awaiting-user");
        trainer.movePiece("f8", "g8");
        expect(trainer.status).toBe("solved");
        trainer.dispose();
    });

    it("supports typed moves and keeps inline errors for illegal input", () => {
        const trainer = new PuzzleTrainer({
            puzzles: [TWO_MOVE_PUZZLE],
            shuffle: false,
            autoAdvance: false,
        });
        expect(trainer.submitTypedMove("zzzz")).toBe(false);
        expect(trainer.typedMoveError).toMatch(/Illegal move/);
        expect(trainer.submitTypedMove("Rd8#")).toBe(true);
        expect(trainer.status).toBe("solved");
        trainer.dispose();
    });
});

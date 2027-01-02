import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TrainingPage from "./TrainingPage";
import PuzzleTrainer from "../../Documents/PuzzleTrainer";
import BlindfoldStoryTrainer from "../../Documents/BlindfoldStoryTrainer";
import { TrainingController } from "../../Workbench/Controllers/TrainingController";
import { Commands } from "../../Workbench/Commands";
import {
    getFailedPuzzles,
    resetPuzzleStoreForTests,
    saveLichessPuzzles,
} from "../../Documents/PuzzleStore";
import { updateTrainingPreferences } from "../../Workbench/trainingPreferences";

const MATE_PUZZLE = {
    id: "lich:1",
    lichessId: "1",
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    solution: ["d1d8"],
    themes: ["mateIn1"],
    rating: 1500,
    source: "Lichess",
    affectsRating: true,
    builtin: false,
};

function puzzleController({ puzzles = [MATE_PUZZLE] } = {}) {
    const trainer = new PuzzleTrainer({
        puzzles,
        shuffle: false,
        autoAdvance: false,
        setId: "test-set",
    });
    const controller = new TrainingController({
        id: "puzzle-controller",
        title: "Puzzle Trainer",
        document: trainer,
    });
    return { trainer, controller };
}

function storyController() {
    const trainer = new BlindfoldStoryTrainer({
        record: {
            white: "Alice",
            black: "Bob",
            event: "Test",
            movetext: "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *",
        },
        difficulty: "normal",
        showMoveText: true,
        voiceMoves: false,
    });
    const controller = new TrainingController({
        id: "story-controller",
        title: "Blindfold Story",
        document: trainer,
    });
    return { trainer, controller };
}

beforeEach(() => {
    resetPuzzleStoreForTests();
    updateTrainingPreferences({
        autoAdvance: false,
        shuffleLines: false,
        transpositions: false,
        hintArrow: true,
        blindfold: false,
        ttsMoves: false,
        typingMoves: false,
    });
});

describe("PuzzlePage", () => {
    it("shows sets, library stats, persisted progress, and Lichess controls in one banner", () => {
        const saved = saveLichessPuzzles([MATE_PUZZLE], { angle: "mateIn1" });
        const puzzle = saved.puzzles[0];
        const trainer = new PuzzleTrainer({
            puzzles: [puzzle],
            shuffle: false,
            autoAdvance: false,
            setId: saved.setId,
        });
        trainer.movePiece("d1", "d2");
        const controller = new TrainingController({
            id: "p",
            title: "Puzzle Trainer",
            document: trainer,
        });
        const workbench = {
            setPuzzleSet: vi.fn(),
            openPuzzleCreateModal: vi.fn(),
            openPuzzleInAnalysis: vi.fn(),
            fetchNextLichessPuzzle: vi.fn(async () => ({})),
            downloadLichessPuzzleBatch: vi.fn(async () => ({})),
            setSettingsOpen: vi.fn(),
        };
        const dispatch = vi.fn();
        const { container } = render(
            <TrainingPage
                view={controller.getView()}
                workbench={workbench}
                dispatch={dispatch}
            />,
        );
        expect(container.querySelectorAll(".training-banner")).toHaveLength(1);
        expect(screen.getByRole("combobox", { name: "Set" })).toHaveValue(
            saved.setId,
        );
        expect(screen.getByText(/Puzzle 1 of 1/)).toBeInTheDocument();
        expect(screen.getByText(/Lichess · Mate in 1 \(1\)/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Review failed \(1\)/ })).not.toBeDisabled();
        expect(screen.getByText("Local Lichess rating")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Download batch" }));
        expect(workbench.downloadLichessPuzzleBatch).toHaveBeenCalledWith({
            angle: "mix",
        });

        fireEvent.click(screen.getByRole("button", { name: "Create from analysis…" }));
        expect(workbench.openPuzzleCreateModal).toHaveBeenCalled();
        fireEvent.click(
            screen.getByRole("button", { name: "Open line in analysis board" }),
        );
        expect(workbench.openPuzzleInAnalysis).toHaveBeenCalled();

        fireEvent.click(screen.getByLabelText(/Auto-advance after solve/));
        expect(dispatch).toHaveBeenCalledWith(
            Commands.TRAIN_PUZZLE_SET_AUTO_ADVANCE,
            { enabled: true },
        );
    });

    it("lets the user pick a Lichess theme and request the next puzzle", () => {
        const { controller } = puzzleController();
        const workbench = {
            fetchNextLichessPuzzle: vi.fn(async () => ({})),
            downloadLichessPuzzleBatch: vi.fn(async () => ({})),
            setPuzzleSet: vi.fn(),
            openPuzzleCreateModal: vi.fn(),
            openPuzzleInAnalysis: vi.fn(),
        };
        render(
            <TrainingPage
                view={controller.getView()}
                workbench={workbench}
                dispatch={() => {}}
            />,
        );
        fireEvent.change(screen.getByLabelText(/Theme/), {
            target: { value: "fork" },
        });
        const buttons = screen.getAllByRole("button", { name: "Next puzzle" });
        fireEvent.click(buttons[0]);
        expect(workbench.fetchNextLichessPuzzle).toHaveBeenCalledWith({
            angle: "fork",
        });
        expect(getFailedPuzzles()).toHaveLength(0);
    });

    it("renders the typed move input in the fixed footer slot", () => {
        const { controller } = puzzleController();
        render(
            <TrainingPage
                view={controller.getView()}
                workbench={{}}
                dispatch={() => {}}
            />,
        );
        const footer = document.querySelector(".training-footer-slot");
        expect(footer).toContainElement(screen.getByLabelText("Type a move"));
    });
});

describe("BlindfoldStoryPage", () => {
    it("uses one fixed banner label and a footer quiz slot instead of center message boxes", () => {
        const { controller } = storyController();
        const { container } = render(
            <TrainingPage
                view={controller.getView()}
                workbench={{}}
                dispatch={() => {}}
            />,
        );
        expect(container.querySelectorAll(".training-banner")).toHaveLength(1);
        expect(screen.getByText(/Paused|Listening/)).toBeInTheDocument();
        expect(container.querySelector(".story-footer")).toBeInTheDocument();
        expect(container.querySelector(".training-board-container")).toBeTruthy();
        expect(screen.queryByText(/Pick squares on the board/)).not.toBeInTheDocument();
    });
});

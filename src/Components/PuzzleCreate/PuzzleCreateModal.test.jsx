import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PuzzleCreateModal from "./PuzzleCreateModal";

const FEN = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";

function makeWorkbench() {
    return {
        createPuzzleFromPosition: vi.fn(async () => ({ id: "puzzle-1" })),
    };
}

function baseProps(overrides = {}) {
    return {
        open: true,
        onClose: vi.fn(),
        workbench: makeWorkbench(),
        puzzleCreate: {
            sources: [
                { id: "tab-1", title: "Game 1", fen: FEN, sideToMove: "w" },
                { id: "tab-2", title: "Game 2", fen: FEN, sideToMove: "b" },
            ],
            sets: [
                { id: "user", name: "My Puzzles" },
                { id: "study", name: "Mates" },
            ],
            sourceTabId: "tab-2",
        },
        ...overrides,
    };
}

describe("PuzzleCreateModal", () => {
    it("preselects the source tab, shows the FEN, and saves the puzzle to a set", async () => {
        const props = baseProps();
        render(<PuzzleCreateModal {...props} />);
        expect(screen.getByLabelText("Analysis position")).toHaveValue("tab-2");
        expect(screen.getByText(FEN)).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Solution moves/), {
            target: { value: "Rd8#" },
        });
        fireEvent.change(screen.getByLabelText(/Title/), {
            target: { value: "Back rank" },
        });
        fireEvent.change(screen.getByLabelText(/Themes/), {
            target: { value: "mateIn1" },
        });
        fireEvent.change(screen.getByLabelText("Save to set"), {
            target: { value: "Mates" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Save puzzle" }));

        await waitFor(() =>
            expect(props.workbench.createPuzzleFromPosition).toHaveBeenCalledWith({
                fen: FEN,
                solutionInput: "Rd8#",
                title: "Back rank",
                themes: "mateIn1",
                setName: "Mates",
            }),
        );
        expect(props.onClose).toHaveBeenCalled();
    });

    it("validates missing solution input and failed saves inline", async () => {
        const props = baseProps();
        props.workbench.createPuzzleFromPosition = vi
            .fn()
            .mockResolvedValueOnce(null);
        render(<PuzzleCreateModal {...props} />);
        fireEvent.click(screen.getByRole("button", { name: "Save puzzle" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            /Enter at least one solution move/,
        );
        expect(props.workbench.createPuzzleFromPosition).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Solution moves/), {
            target: { value: "e2e5" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Save puzzle" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            /Could not save the puzzle/,
        );
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it("explains when no analysis position is available", () => {
        render(
            <PuzzleCreateModal
                {...baseProps({
                    puzzleCreate: { sources: [], sets: [], sourceTabId: null },
                })}
            />,
        );
        expect(
            screen.getByText(
                /Open an analysis tab with a position to create a puzzle/,
            ),
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Save puzzle" })).toBeDisabled();
    });
});

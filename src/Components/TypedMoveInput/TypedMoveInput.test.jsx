import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TypedMoveInput from "./TypedMoveInput";
import { updateTrainingPreferences } from "../../Workbench/trainingPreferences";

beforeEach(() => {
    updateTrainingPreferences({ typingMoves: false });
});

describe("TypedMoveInput", () => {
    it("is disabled by default and has no Play button", () => {
        render(<TypedMoveInput onSubmit={() => {}} />);
        const input = screen.getByLabelText("Type a move");
        expect(input).toBeDisabled();
        expect(
            screen.getByPlaceholderText(/Typed moves off/),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: /play/i }),
        ).not.toBeInTheDocument();
    });

    it("submits on Enter when enabled and clears the field", () => {
        updateTrainingPreferences({ typingMoves: true });
        const onSubmit = vi.fn();
        render(<TypedMoveInput onSubmit={onSubmit} />);
        const input = screen.getByLabelText("Type a move");
        expect(input).not.toBeDisabled();
        fireEvent.change(input, { target: { value: "Nf3" } });
        fireEvent.submit(input.form);
        expect(onSubmit).toHaveBeenCalledWith("Nf3");
        expect(input.value).toBe("");
    });

    it("focuses when the active view receives the T hotkey event", () => {
        updateTrainingPreferences({ typingMoves: true });
        render(<TypedMoveInput onSubmit={() => {}} focusKey="view-1" />);
        const input = screen.getByLabelText("Type a move");
        window.dispatchEvent(
            new CustomEvent("node64:focus-move-input", { detail: "view-1" }),
        );
        expect(document.activeElement).toBe(input);
        window.dispatchEvent(
            new CustomEvent("node64:focus-move-input", { detail: "other" }),
        );
        expect(document.activeElement).toBe(input);
    });

    it("shows inline errors with an alert role", () => {
        updateTrainingPreferences({ typingMoves: true });
        render(<TypedMoveInput onSubmit={() => {}} error="Illegal move: Qh5" />);
        expect(screen.getByRole("alert")).toHaveTextContent(
            "Illegal move: Qh5",
        );
    });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AnalysisDocument from "../../Documents/AnalysisDocument";
import { AnalysisController } from "../../Workbench/Controllers/AnalysisController";
import ReviewPage from "./ReviewPage";

function makeView({ engineEnabled = false } = {}) {
    const doc = new AnalysisDocument(() => {});
    doc.loadPgnRecord({
        headers: { whiteName: "Alice", blackName: "Bob" },
        movetext: "1. e4 e5 2. Nf3 Nc6 *",
    });
    const controller = new AnalysisController({
        id: "review",
        title: "Game Review",
        document: doc,
    });
    // Park on 1...e5 so the active reviewed move is the black blunder.
    let node = doc.root.children[0];
    node = node.children[0];
    doc.goToNode(node);
    const view = controller.getView();
    const mainline = doc.getMainlineMoves();
    const activeNodeId = mainline[1].nodeId;
    view.review = {
        status: "complete",
        error: "",
        depth: 16,
        currentDepth: 0,
        progress: { current: 4, total: 4 },
        summary: null,
        moves: [
            {
                nodeId: mainline[0].nodeId,
                ply: 1,
                color: "w",
                san: "e4",
                uci: "e2e4",
                classification: "best",
                evalWhite: { type: "cp", value: 30 },
                evalWhiteText: "+0.30",
                isBest: true,
                pvSan: [],
            },
            {
                nodeId: activeNodeId,
                ply: 2,
                color: "b",
                san: "e5",
                uci: "e7e5",
                classification: "blunder",
                evalWhite: { type: "cp", value: -300 },
                evalWhiteText: "-3.00",
                isBest: false,
                bestMoveSan: "Nc6",
                pvSan: [],
            },
        ],
    };
    const engineView = view.engine ?? {};
    view.engine = {
        ...engineView,
        enabled: engineEnabled,
        score: engineEnabled ? { type: "cp", value: 250 } : null,
    };
    return { view, activeNodeId };
}

describe("ReviewPage eval bar", () => {
    it("uses the review evaluation when live Stockfish is disabled", () => {
        const { view } = makeView({ engineEnabled: false });
        render(
            <ReviewPage view={view} workbench={{}} dispatch={vi.fn()} />,
        );
        const bar = screen.getByLabelText(/Evaluation/);
        expect(bar).toHaveAttribute(
            "title",
            expect.stringContaining("Game review evaluation"),
        );
        expect(bar).toHaveAttribute("title", expect.stringContaining("-3.00"));
        expect(bar).not.toHaveClass("hidden");
    });

    it("prefers live Stockfish evaluation when the engine is enabled", () => {
        const { view } = makeView({ engineEnabled: true });
        render(
            <ReviewPage view={view} workbench={{}} dispatch={vi.fn()} />,
        );
        const bar = screen.getByLabelText(/Evaluation/);
        expect(bar).toHaveAttribute(
            "title",
            expect.stringContaining("Stockfish evaluation"),
        );
        expect(bar).toHaveAttribute("title", expect.stringContaining("+2.50"));
    });

    it("renders the active review move classification and context", () => {
        const { view } = makeView();
        render(
            <ReviewPage view={view} workbench={{}} dispatch={vi.fn()} />,
        );
        expect(screen.getByText("e5")).toBeInTheDocument();
        expect(screen.getByText(/Best: Nc6/)).toBeInTheDocument();
    });
});

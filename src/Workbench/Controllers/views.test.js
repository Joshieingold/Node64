import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
    createBoardView,
    createNotationView,
    createStoryBoardView,
} from "./views";

function fakeDoc({ moves = [], nodeOverrides = {}, reviewMoves = [] } = {}) {
    const game = new Chess();
    let lastMove = null;
    for (const san of moves) {
        lastMove = game.move(san);
    }
    const root = {
        id: "root",
        move: null,
        children: [],
        arrows: [],
        highlights: [],
    };
    let current = root;
    const nodes = [root];
    for (const san of moves) {
        const move = game.history({ verbose: true }).find((m) => m.san === san);
        const node = {
            id: `n-${nodes.length}`,
            move,
            parent: current,
            children: [],
            arrows: [],
            highlights: [],
        };
        current.children.push(node);
        current = node;
        nodes.push(node);
    }
    const leafIndex = nodes.length - 1;
    const overrides = nodeOverrides[leafIndex] ?? {};
    Object.assign(current, overrides);
    return {
        game,
        root,
        currentNode: current,
        lastMove,
        selectedSquare: null,
        legalMoves: [],
        getCheckedKingSquare: () => null,
        reviewData: { moves: reviewMoves },
    };
}

describe("view builders", () => {
    it("applies review classification and best-move arrow when there is no manual annotation", () => {
        const doc = fakeDoc({
            moves: ["e4", "e5"],
            reviewMoves: [
                {
                    nodeId: "n-2",
                    classification: "mistake",
                    isBest: false,
                    bestMoveUci: "g1f3",
                    bestMoveSan: "Nf3",
                },
            ],
        });
        const board = createBoardView(doc);
        expect(board.moveAnnotation).toMatchObject({
            from: "e7",
            to: "e5",
            classification: "mistake",
        });
        expect(board.moveAnnotation.classificationLabel).toBeTruthy();
        expect(board.arrows).toContainEqual({
            from: "g1",
            to: "f3",
            color: "G",
        });
    });

    it("lets a manual classification override the review classification", () => {
        const doc = fakeDoc({
            moves: ["e4", "e5"],
            nodeOverrides: {
                2: { userClassification: "brilliant", userAnnotation: "Nice" },
            },
            reviewMoves: [
                {
                    nodeId: "n-2",
                    classification: "mistake",
                    isBest: false,
                    bestMoveUci: "g1f3",
                },
            ],
        });
        const board = createBoardView(doc);
        expect(board.moveAnnotation.classification).toBe("brilliant");
        expect(board.arrows).toHaveLength(0);
    });

    it("carries review classifications and annotations into the notation view", () => {
        const doc = fakeDoc({
            moves: ["e4", "e5", "Nf3"],
            reviewMoves: [
                {
                    nodeId: "n-2",
                    classification: "blunder",
                    isBest: false,
                    bestMoveUci: "g1f3",
                    bestMoveSan: "Nf3",
                },
                {
                    nodeId: "n-3",
                    classification: "best",
                    isBest: true,
                },
            ],
        });
        const notation = createNotationView(doc.root, "n-3", doc.reviewData.moves);
        const black = notation.rows[0].black;
        expect(black.classification).toBe("blunder");
        expect(black.reviewClassification).toBe("blunder");
        expect(black.annotation).toMatch(/Blunder/);
        const next = notation.rows[1].white;
        expect(next.classification).toBe("best");
        expect(next.active).toBe(true);
    });

    it("keeps manual note and classification ahead of review in notation", () => {
        const doc = fakeDoc({
            moves: ["e4", "e5"],
            nodeOverrides: {
                2: { userClassification: "great", userAnnotation: "my note" },
            },
            reviewMoves: [
                { nodeId: "n-2", classification: "blunder", isBest: false },
            ],
        });
        const notation = createNotationView(doc.root, "n-2", doc.reviewData.moves);
        expect(notation.rows[0].black.annotation).toBe("my note");
        expect(notation.rows[0].black.classification).toBe("great");
    });

    it("hides pieces in blindfold story board view unless visible", () => {
        const doc = fakeDoc({ moves: ["e4"] });
        doc.getVisibleBoard = () => ({
            squares: Array(64).fill(null),
            turn: "b",
        });
        doc.getBoardHighlights = () => [];
        const board = createStoryBoardView(doc);
        expect(board.squares.every((square) => square === null)).toBe(true);
        expect(board.turn).toBe("b");
    });
});

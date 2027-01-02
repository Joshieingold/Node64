import { describe, expect, it } from "vitest";
import AnalysisDocument from "../../Documents/AnalysisDocument";
import { RepertoireController } from "./RepertoireController";
import { Commands } from "../Commands";

function makeController() {
    const doc = new AnalysisDocument(() => {});
    // Mainline: 1. Nf3 d5 2. d4 Nf6 3. c4 e6
    doc.loadPgnRecord({
        headers: {},
        movetext: "1. Nf3 d5 2. d4 Nf6 3. c4 e6 *",
    });
    const controller = new RepertoireController({
        id: "rep",
        title: "Repertoire",
        document: doc,
    });
    return { doc, controller };
}

function playFromRoot(doc, moves) {
    doc.goToStart();
    for (const san of moves) {
        const [from, to] = sanMove(doc, san);
        const played = doc.movePiece(from, to);
        if (!played) throw new Error(`could not play ${san}`);
    }
}

function sanMove(doc, san) {
    const probe = new (doc.game.constructor)(doc._getCurrentFen());
    const move = probe.move(san);
    return [move.from, move.to];
}

describe("RepertoireController transpositions", () => {
    it("continues into an existing branch when the same position is reached by a different move order", () => {
        const { doc, controller } = makeController();
        // Create a second branch: 1. d4 Nf6 2. Nf3 d5 3. c4, which
        // transposes into the mainline position after 3. c4. Then play 3...e6.
        playFromRoot(doc, ["d4", "Nf6", "Nf3", "d5", "c4"]);
        const before = doc.currentNode;
        let mainlineLeaf = doc.root.children[0];
        for (let i = 0; i < 5; i++) mainlineLeaf = mainlineLeaf.children[0];
        expect(mainlineLeaf.move.san).toBe("e6");
        expect(before.id).not.toBe(mainlineLeaf.id);
        expect(doc._getCurrentFen().split(" ").slice(0, 4).join(" ")).toBe(
            mainlineLeaf.move.before.split(" ").slice(0, 4).join(" "),
        );

        controller.dispatch(Commands.MOVE_PIECE, { from: "e7", to: "e6" });

        // Should jump to the existing mainline leaf rather than creating a
        // duplicate child.
        expect(doc.currentNode.id).toBe(mainlineLeaf.id);
        expect(before.children).toHaveLength(0);
        expect(doc._getCurrentFen()).toBe(mainlineLeaf.move.after);
    });

    it("follows transpositions for typed moves too", () => {
        const { doc, controller } = makeController();
        playFromRoot(doc, ["d4", "Nf6", "Nf3", "d5", "c4"]);
        let mainlineLeaf = doc.root.children[0];
        for (let i = 0; i < 5; i++) mainlineLeaf = mainlineLeaf.children[0];
        controller.dispatch(Commands.TYPED_MOVE, { move: "e6" });
        expect(doc.currentNode.id).toBe(mainlineLeaf.id);
        expect(controller.typedMoveError).toBeNull();
    });

    it("still creates normal new variations for non-transposing moves", () => {
        const { doc, controller } = makeController();
        doc.goToStart();
        controller.dispatch(Commands.TYPED_MOVE, { move: "c4" });
        expect(doc.root.children).toHaveLength(2);
        expect(doc.currentNode.move.san).toBe("c4");
    });
});

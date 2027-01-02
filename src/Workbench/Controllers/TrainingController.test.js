import { describe, expect, it, vi } from "vitest";
import { TrainingController } from "./TrainingController";
import { Commands } from "../Commands";

describe("TrainingController", () => {
    it("forwards TRAIN_OPEN_BRANCH with the trainer and answer node", () => {
        const answerNode = { id: "node-answer" };
        const trainer = {
            mode: "repertoire",
            status: "awaiting-user",
            stats: {},
            userColor: "w",
            answerNode,
            trainStartNode: { id: "start" },
            currentLine: [],
            chessData: {},
            subscribe: () => () => {},
            dispose: () => {},
        };
        const onIntent = vi.fn();
        const controller = new TrainingController({
            id: "training",
            title: "Train",
            document: trainer,
            onIntent,
        });
        controller.dispatch(Commands.TRAIN_OPEN_BRANCH);
        expect(onIntent).toHaveBeenCalledWith(Commands.TRAIN_OPEN_BRANCH, {
            trainer,
            answerNode,
            sourceController: controller,
        });
    });
});

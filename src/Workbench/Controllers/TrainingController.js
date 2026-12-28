import { Commands } from "../Commands";
import { createBoardView } from "./views";
import { DocumentController } from "./DocumentController";

export class TrainingController extends DocumentController {
    constructor(options) {
        super({ ...options, type: "training", title: options.title ?? "Training" });
        this.colorChoice = this.document.userColor;
    }

    getView() {
        const trainer = this.document;
        return {
            id: this.id,
            type: "training",
            title: this.title,
            path: "",
            dirty: false,
            board: createBoardView(trainer, {
                orientation: this.colorChoice,
                flipped: this.flipped,
            }),
            training: {
                status: trainer.status,
                stats: { ...trainer.stats },
                userColor: trainer.userColor,
                colorChoice: this.colorChoice,
            },
        };
    }

    dispatch(type, payload = {}) {
        switch (type) {
            case Commands.TRAIN_SET_COLOR:
                this.colorChoice = payload.color === "b" ? "b" : "w";
                this.emit();
                break;
            case Commands.TRAIN_RESTART:
                this.document.userColor = this.colorChoice;
                this.document.startSession();
                break;
            case Commands.FLIP_BOARD:
                this.flipped = !this.flipped;
                this.emit();
                break;
            case Commands.SELECT_SQUARE:
                this.document.selectSquare(payload.square);
                break;
            case Commands.SQUARE_CLICK:
                this.document.handleSquareClick(payload.square);
                break;
            case Commands.MOVE_PIECE:
                this.document.movePiece(payload.from, payload.to);
                break;
            case Commands.NAV_UNDO:
                // Undo is not part of a training session.
                break;
            default:
                break;
        }
    }
}

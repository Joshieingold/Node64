import { Commands } from "../Commands";
import { DocumentController } from "./DocumentController";

export class RepertoireController extends DocumentController {
    constructor(options) {
        super({ ...options, type: "repertoire", title: options.title ?? "Untitled Repertoire" });
        this.colorChoice = this.document.Orientation ?? "w";
    }

    dispatch(type, payload = {}) {
        if (type === Commands.FLIP_BOARD) {
            this.colorChoice = this.colorChoice === "w" ? "b" : "w";
            this.document.Orientation = this.colorChoice;
        }
        super.dispatch(type, payload);
    }

    getView() {
        const view = super.getView();
        return { ...view, colorChoice: this.colorChoice };
    }
}

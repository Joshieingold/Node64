import { DocumentController } from "./DocumentController";

/**
 * Owns the game review page. It uses the same AnalysisDocument model as an
 * analysis tab, but is a separate editor tab so review never takes over the
 * analysis workspace.
 */
export class ReviewController extends DocumentController {
    constructor(options) {
        super({
            ...options,
            type: "review",
            title: options.title ?? "Game Review",
        });
    }
}

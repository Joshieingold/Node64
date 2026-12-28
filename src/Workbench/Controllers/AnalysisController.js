import { DocumentController } from "./DocumentController";

export class AnalysisController extends DocumentController {
    constructor(options) {
        super({ ...options, type: "analysis", title: options.title ?? "Untitled Analysis" });
    }
}

/** Plain PGN header data. Serialization and parsing live in Rust (`pgn.rs`). */
export default class PgnDocument {
    constructor() {
        this.whiteName = "";
        this.whiteElo = "";
        this.whiteFideId = "";
        this.whiteNationalId = "";
        this.whiteTitle = "";
        this.blackName = "";
        this.blackElo = "";
        this.blackFideId = "";
        this.blackNationalId = "";
        this.blackTitle = "";
        this.timeControl = "";
        this.date = "";
        this.result = "";
        this.termination = "";
        this.site = "";
        this.event = "";
        this.round = "";
        this.board = "";
        this.annotator = "";
        this.gameId = "";
        this.eco = "";
        this.opening = "";
        this.variation = "";
    }

    clone() {
        const copy = new PgnDocument();
        Object.assign(copy, this);
        return copy;
    }

    setHeaders(fields = {}) {
        Object.assign(this, new PgnDocument(), fields ?? {});
    }

    toHeaders() {
        return { ...this };
    }
}

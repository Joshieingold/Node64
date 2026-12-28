export default class FileDocument {
    constructor() {
        this.path = "";
        this.fileLocation = "";
        this.fileExtension = "";
        this.fileType = "Analysis";
        this.fileName = "";
    }

    /** Derive file metadata from a full path returned by the Rust backend. */
    setPath(path) {
        this.path = path ?? "";
        this.fileName = this.path.slice(this.path.lastIndexOf("/") + 1);
        this.fileExtension = this.fileName.includes(".")
            ? this.fileName.split(".").pop()
            : "";
        this.fileType =
            this.fileExtension === "rpgn"
                ? "Repertoire"
                : this.fileExtension === "dbpgn"
                  ? "Database"
                  : "Analysis";
        this.fileLocation = this.path.slice(0, this.path.lastIndexOf("/"));
        return this;
    }

    setLoaded(record) {
        return this.setPath(record?.path);
    }
}

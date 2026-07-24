import { readTextFile } from "@tauri-apps/plugin-fs";
export default class BookDocument {
    constructor() {
        this.title = "";
        this.author = "";
        this.chunks = [];
        this.loading = false;
        this.error = null;
        this.currentPageIndex = 0;
        this._listeners = new Set();
    }

    subscribe(cb) {
        this._listeners.add(cb);
        return () => this._listeners.delete(cb);
    }

    notify() {
        this._listeners.forEach((cb) => cb());
    }

    async load(filePath) {
        this.loading = true;
        this.error = null;
        this.notify();
        try {
            const text = await readTextFile(filePath);
            const json = JSON.parse(text);
            console.log("Parsed book JSON:", json);
            console.log(
                "chunks array:",
                json.chunks,
                "length:",
                json.chunks?.length,
            );
            this.title = json.title ?? "Untitled";
            this.author = json.author ?? "";
            this.chunks = json.chunks ?? [];
            this.currentPageIndex = 0;
        } catch (err) {
            console.error("BookDocument.load failed:", err);
            this.error = err instanceof Error ? err : new Error(String(err));
        } finally {
            this.loading = false;
            this.notify();
        }
    }

    get pageNumbers() {
        return [...new Set(this.chunks.map((c) => c.pageNumber))].sort(
            (a, b) => a - b,
        );
    }

    chunksForPage(pageNumber) {
        return this.chunks.filter((c) => c.pageNumber === pageNumber);
    }

    goToPageIndex(index) {
        this.currentPageIndex = index;
        this.notify();
    }
}

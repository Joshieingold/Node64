export class BookChunk {
    constructor({
        pageNumber = 1,
        text = "",
        type = "text",
        pgn = "",
        fen = "",
    } = {}) {
        this.pageNumber = pageNumber;
        this.text = text;
        this.type = type; // 'text' | 'diagram' | 'pgn'
        this.pgn = pgn;
        this.fen = fen;
    }
}

export class ChessBook {
    constructor({ title = "Untitled", author = "", chunks = [] } = {}) {
        this.title = title;
        this.author = author;
        this.chunks = chunks.map((c) =>
            c instanceof BookChunk ? c : new BookChunk(c),
        );
    }

    get pageNumbers() {
        return [...new Set(this.chunks.map((c) => c.pageNumber))].sort(
            (a, b) => a - b,
        );
    }

    chunksForPage(pageNumber) {
        return this.chunks.filter((c) => c.pageNumber === pageNumber);
    }
}

export async function loadChessBook(pageUrl) {
    const res = await fetch(pageUrl);
    if (!res.ok)
        throw new Error(`Failed to load book at ${pageUrl}: ${res.status}`);
    const json = await res.json();
    return new ChessBook(json);
}

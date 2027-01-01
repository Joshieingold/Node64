const ARROW_COLORS = new Set(["G", "R", "B", "Y"]);

export function formatArrowsTag(arrows) {
    const spec = arrows.map((a) => `${a.color}${a.from}${a.to}`).join(",");
    return `[%cal ${spec}]`;
}

export function formatArrowsComment(arrows) {
    return `{${formatArrowsTag(arrows)}}`;
}

export function parseArrowsFromComment(commentText) {
    const match = commentText.match(/%cal\s+([^\]]+)/);
    if (!match) return [];
    return match[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((entry) => {
            const color = ARROW_COLORS.has(entry[0]) ? entry[0] : "G";
            const from = entry.slice(1, 3);
            const to = entry.slice(3, 5);
            return { from, to, color };
        });
}

export function formatHighlightsTag(highlights) {
    const spec = highlights
        .map((highlight) => `${highlight.color}${highlight.square}`)
        .join(",");
    return `[%csl ${spec}]`;
}

export function formatHighlightsComment(highlights) {
    return `{${formatHighlightsTag(highlights)}}`;
}

export function parseHighlightsFromComment(commentText) {
    const match = commentText.match(/%csl\s+([^\]]+)/);
    if (!match) return [];
    return match[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((entry) => {
            const color = ARROW_COLORS.has(entry[0]) ? entry[0] : "G";
            const square = entry.slice(1, 3);
            return { square, color };
        })
        .filter((highlight) => /^[a-h][1-8]$/.test(highlight.square));
}

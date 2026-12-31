const REQUIRED_TAGS = [
    ["Event", "event", "?"],
    ["Site", "site", "?"],
    ["Date", "date", "????.??.??"],
    ["Round", "round", "?"],
    ["White", "whiteName", "?"],
    ["Black", "blackName", "?"],
    ["Result", "result", "*"],
];

const OPTIONAL_TAGS = [
    ["WhiteElo", "whiteElo"],
    ["BlackElo", "blackElo"],
    ["WhiteTitle", "whiteTitle"],
    ["BlackTitle", "blackTitle"],
    ["WhiteFideId", "whiteFideId"],
    ["BlackFideId", "blackFideId"],
    ["WhiteNA", "whiteNationalId"],
    ["BlackNA", "blackNationalId"],
    ["TimeControl", "timeControl"],
    ["Termination", "termination"],
    ["Board", "board"],
    ["Annotator", "annotator"],
    ["GameId", "gameId"],
    ["ECO", "eco"],
    ["Opening", "opening"],
    ["Variation", "variation"],
];

function tagLine(name, value) {
    const escaped = String(value ?? "")
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"');
    return `[${name} "${escaped}"]`;
}

/** Serialize PGN headers and movetext into a complete PGN string. */
export function formatPgnText(headers = {}, movetext = "") {
    const tags = REQUIRED_TAGS.map(([tag, field, fallback]) => {
        const value = String(headers?.[field] ?? "").trim();
        return tagLine(tag, value || fallback);
    });
    for (const [tag, field] of OPTIONAL_TAGS) {
        const value = String(headers?.[field] ?? "").trim();
        if (value) tags.push(tagLine(tag, value));
    }
    const body = String(movetext ?? "").trim() || "*";
    return `${tags.join("\n")}\n\n${body}\n`;
}

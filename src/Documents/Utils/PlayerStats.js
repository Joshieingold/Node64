/**
 * Pure player / opening aggregation for one or more PGN game collections.
 * Keeping this independent of React and the filesystem makes the stats view
 * deterministic and easy to test.
 */

const UNKNOWN_NAMES = new Set(["", "?", "unknown", "n/a", "-", "none"]);

function cleanText(value) {
    if (value === null || value === undefined) return "";
    return String(value).trim();
}

function cleanPlayerName(value) {
    const name = cleanText(value);
    if (UNKNOWN_NAMES.has(name.toLowerCase())) return "";
    return name;
}

function pick(headers, ...keys) {
    for (const key of keys) {
        if (headers && headers[key] !== null && headers[key] !== undefined) {
            const value = cleanText(headers[key]);
            if (value) return value;
        }
    }
    return "";
}

function normalizeHeaders(headers = {}) {
    return {
        whiteName: pick(headers, "whiteName", "White"),
        blackName: pick(headers, "blackName", "Black"),
        whiteElo: pick(headers, "whiteElo", "WhiteElo"),
        blackElo: pick(headers, "blackElo", "BlackElo"),
        whiteTitle: pick(headers, "whiteTitle", "WhiteTitle"),
        blackTitle: pick(headers, "blackTitle", "BlackTitle"),
        result: pick(headers, "result", "Result"),
        event: pick(headers, "event", "Event"),
        date: pick(headers, "date", "Date"),
        site: pick(headers, "site", "Site"),
        round: pick(headers, "round", "Round"),
        eco: pick(headers, "eco", "ECO"),
        opening: pick(headers, "opening", "Opening"),
        variation: pick(headers, "variation", "Variation"),
    };
}

export function normalizeResult(value) {
    const raw = cleanText(value);
    if (raw === "1-0") return "1-0";
    if (raw === "0-1") return "0-1";
    if (
        raw === "1/2-1/2" ||
        raw === "½-½" ||
        raw === "0.5-0.5" ||
        raw === "1/2"
    ) {
        return "1/2-1/2";
    }
    return "*";
}

function outcomeForColor(result, color) {
    if (result === "1-0") return color === "w" ? "win" : "loss";
    if (result === "0-1") return color === "w" ? "loss" : "win";
    if (result === "1/2-1/2") return "draw";
    return null;
}

export function playerId(name) {
    return cleanPlayerName(name).toLowerCase().replace(/\s+/g, " ");
}

function deriveMovePrefix(movetext) {
    if (!movetext) return "";
    let text = String(movetext)
        .replace(/\{[^}]*\}/g, " ")
        .replace(/\$[0-9]+/g, " ");
    let stripped = "";
    let depth = 0;
    for (const char of text) {
        if (char === "(") {
            depth++;
        } else if (char === ")") {
            depth = Math.max(0, depth - 1);
        } else if (depth === 0) {
            stripped += char;
        }
    }
    const tokens = stripped
        .replace(/\d+\.+/g, " ")
        .split(/\s+/)
        .filter(
            (token) =>
                token &&
                token !== "*" &&
                !/^(1-0|0-1|1\/2-1\/2)$/.test(token) &&
                !token.startsWith(";") &&
                !token.startsWith("%"),
        )
        .slice(0, 8);
    if (tokens.length === 0) return "";
    return tokens
        .map((token, index) =>
            index % 2 === 0 ? `${index / 2 + 1}. ${token}` : token,
        )
        .join(" ");
}

function describeOpening(headers, movetext) {
    const eco = cleanText(headers.eco).toUpperCase();
    const opening = cleanText(headers.opening);
    const variation = cleanText(headers.variation);
    if (eco || opening || variation) {
        const parts = [];
        if (eco) parts.push(eco);
        if (opening) parts.push(opening);
        if (variation) parts.push(opening ? `: ${variation}` : variation);
        const label = parts.join(" ").replace(" : ", ": ");
        return {
            eco,
            opening,
            variation,
            label,
            key: [eco, opening, variation].join("|").toLowerCase(),
        };
    }
    const prefix = deriveMovePrefix(movetext);
    if (prefix) {
        return {
            eco: "",
            opening: "",
            variation: "",
            label: `Unclassified: ${prefix}`,
            key: `unclassified|${prefix.toLowerCase()}`,
        };
    }
    return {
        eco: "",
        opening: "",
        variation: "",
        label: "Unclassified",
        key: "unclassified",
    };
}

function parseElo(value) {
    const number = Number.parseInt(cleanText(value), 10);
    return Number.isFinite(number) ? number : 0;
}

function createRecordBucket() {
    return {
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        unfinished: 0,
        score: 0,
    };
}

function updateBucket(bucket, color, outcome) {
    bucket.games++;
    if (outcome === "win") {
        bucket.wins++;
        bucket.score += 1;
    } else if (outcome === "draw") {
        bucket.draws++;
        bucket.score += 0.5;
    } else if (outcome === "loss") {
        bucket.losses++;
    } else {
        bucket.unfinished++;
    }
}

function scorePercent(bucket) {
    const scored = bucket.wins + bucket.draws + bucket.losses;
    if (scored <= 0) return 0;
    return Math.round((bucket.score / scored) * 1000) / 10;
}

function finalizeBucket(bucket) {
    return {
        ...bucket,
        scorePercent: scorePercent(bucket),
    };
}

function createPlayer(name) {
    return {
        id: playerId(name),
        name,
        elo: 0,
        title: "",
        record: createRecordBucket(),
        white: createRecordBucket(),
        black: createRecordBucket(),
        openings: new Map(),
        opponents: new Map(),
        gameIds: [],
    };
}

function ensurePlayer(map, rawName) {
    const name = cleanPlayerName(rawName);
    if (!name) return null;
    const id = playerId(name);
    if (!id) return null;
    if (!map.has(id)) map.set(id, createPlayer(name));
    return map.get(id);
}

function ensureOpening(map, info) {
    if (!map.has(info.key)) {
        map.set(info.key, {
            key: info.key,
            label: info.label,
            eco: info.eco,
            opening: info.opening,
            variation: info.variation,
            ...createRecordBucket(),
            white: createRecordBucket(),
            black: createRecordBucket(),
            whiteWins: 0,
            blackWins: 0,
            draws: 0,
        });
    }
    return map.get(info.key);
}

function updateOpeningForPlayer(opening, color, outcome) {
    updateBucket(opening, color, outcome);
    updateBucket(opening[color === "w" ? "white" : "black"], color, outcome);
}

function updateGlobalOpening(opening, color, result) {
    opening.games++;
    if (result === "1-0") opening.whiteWins++;
    else if (result === "0-1") opening.blackWins++;
    else if (result === "1/2-1/2") opening.draws++;
    else opening.unfinished++;
    updateBucket(opening[color === "w" ? "white" : "black"], color, null);
}

function finalizeOpening(opening) {
    if ("white" in opening) {
        return {
            ...finalizeBucket(opening),
            white: finalizeBucket(opening.white),
            black: finalizeBucket(opening.black),
        };
    }
    return opening;
}

function compareOpenings(a, b) {
    return b.games - a.games || a.label.localeCompare(b.label);
}

export function computePlayerStats(records = []) {
    const players = new Map();
    const openings = new Map();
    const games = [];
    const events = new Set();
    const totals = {
        games: 0,
        whiteWins: 0,
        blackWins: 0,
        draws: 0,
        unfinished: 0,
    };

    records.forEach((record, index) => {
        const headers = normalizeHeaders(record.headers);
        const openingInfo = describeOpening(headers, record.movetext);
        const result = normalizeResult(headers.result);
        const whiteName = cleanPlayerName(headers.whiteName);
        const blackName = cleanPlayerName(headers.blackName);
        const whiteKey = whiteName ? playerId(whiteName) : "";
        const blackKey = blackName ? playerId(blackName) : "";
        const sourcePath = record.sourcePath ?? "";
        const sourceName = record.sourceName ?? "";
        const sourceGameIndex = record.sourceGameIndex ?? index;
        const id = `${sourcePath || sourceName || "game"}#${sourceGameIndex}`;
        const whiteOutcome = outcomeForColor(result, "w");
        const blackOutcome = outcomeForColor(result, "b");

        const game = {
            id,
            sourcePath,
            sourceName,
            sourceGameIndex,
            whiteName: whiteName || "Unknown",
            blackName: blackName || "Unknown",
            whiteKey,
            blackKey,
            whiteElo: parseElo(headers.whiteElo),
            blackElo: parseElo(headers.blackElo),
            whiteTitle: headers.whiteTitle,
            blackTitle: headers.blackTitle,
            result,
            whiteOutcome,
            blackOutcome,
            eco: openingInfo.eco,
            opening: openingInfo.opening,
            variation: openingInfo.variation,
            openingLabel: openingInfo.label,
            openingKey: openingInfo.key,
            event: headers.event,
            date: headers.date,
            site: headers.site,
            round: headers.round,
        };
        games.push(game);

        totals.games++;
        if (result === "1-0") totals.whiteWins++;
        else if (result === "0-1") totals.blackWins++;
        else if (result === "1/2-1/2") totals.draws++;
        else totals.unfinished++;
        if (game.event) events.add(game.event);

        const globalOpening = ensureOpening(openings, openingInfo);
        updateGlobalOpening(globalOpening, "w", result);

        const sides = [
            {
                color: "w",
                name: whiteName,
                key: whiteKey,
                elo: game.whiteElo,
                title: game.whiteTitle,
                outcome: whiteOutcome,
                opponentName: blackName,
                opponentKey: blackKey,
            },
            {
                color: "b",
                name: blackName,
                key: blackKey,
                elo: game.blackElo,
                title: game.blackTitle,
                outcome: blackOutcome,
                opponentName: whiteName,
                opponentKey: whiteKey,
            },
        ];

        for (const side of sides) {
            const player = ensurePlayer(players, side.name);
            if (!player) continue;
            updateBucket(player.record, side.color, side.outcome);
            updateBucket(player[side.color === "w" ? "white" : "black"], side.color, side.outcome);
            if (side.elo > player.elo) player.elo = side.elo;
            if (!player.title && side.title) player.title = side.title;
            player.gameIds.push(game.id);

            const opening = ensureOpening(player.openings, openingInfo);
            updateOpeningForPlayer(opening, side.color, side.outcome);

            if (side.opponentName) {
                const opponentKey = side.opponentKey || playerId(side.opponentName);
                if (opponentKey) {
                    if (!player.opponents.has(opponentKey)) {
                        player.opponents.set(opponentKey, {
                            id: opponentKey,
                            name: side.opponentName,
                            ...createRecordBucket(),
                        });
                    }
                    updateBucket(
                        player.opponents.get(opponentKey),
                        side.color,
                        side.outcome,
                    );
                }
            }
        }
    });

    const finalizedPlayers = [...players.values()]
        .map((player) => ({
            id: player.id,
            name: player.name,
            elo: player.elo,
            title: player.title,
            ...finalizeBucket(player.record),
            white: finalizeBucket(player.white),
            black: finalizeBucket(player.black),
            openings: [...player.openings.values()]
                .map(finalizeOpening)
                .sort(compareOpenings),
            opponents: [...player.opponents.values()]
                .map(finalizeBucket)
                .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)),
            gameIds: [...player.gameIds],
        }))
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));

    const finalizedOpenings = [...openings.values()]
        .map(finalizeOpening)
        .sort(compareOpenings);

    return {
        totals: {
            games: totals.games,
            players: finalizedPlayers.length,
            openings: finalizedOpenings.length,
            events: events.size,
            whiteWins: totals.whiteWins,
            blackWins: totals.blackWins,
            draws: totals.draws,
            unfinished: totals.unfinished,
        },
        players: finalizedPlayers,
        openings: finalizedOpenings,
        games,
    };
}

/**
 * Fetch user games from public Chess.com and Lichess APIs. Requests are made
 * from the webview so no secret or API key is ever needed; both services are
 * read-only public endpoints.
 */

export const EXTERNAL_GAME_SOURCES = {
    lichess: {
        label: "Lichess",
        minLimit: 1,
        maxLimit: 1000,
    },
    chesscom: {
        label: "Chess.com",
        minLimit: 1,
        maxLimit: 1000,
    },
};

export const GAME_TYPE_FILTERS = {
    lichess: [
        ["", "Any type"],
        ["bullet", "Bullet"],
        ["blitz", "Blitz"],
        ["rapid", "Rapid"],
        ["classical", "Classical"],
        ["correspondence", "Correspondence"],
        ["chess960", "Chess960"],
    ],
    chesscom: [
        ["", "Any type"],
        ["bullet", "Bullet"],
        ["blitz", "Blitz"],
        ["rapid", "Rapid"],
        ["daily", "Daily / correspondence"],
    ],
};

export const RATED_FILTERS = [
    ["", "Rated or casual"],
    ["rated", "Rated only"],
    ["casual", "Casual only"],
];

export function normalizeExternalUsername(value) {
    return String(value ?? "")
        .trim()
        .replace(/^@+/, "");
}

export function normalizeGameLimit(value, source = "lichess") {
    const config =
        EXTERNAL_GAME_SOURCES[source] ?? EXTERNAL_GAME_SOURCES.lichess;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return null;
    const integer = Math.trunc(numeric);
    if (
        integer < config.minLimit ||
        integer > config.maxLimit ||
        integer !== numeric
    ) {
        return null;
    }
    return integer;
}

function parseDateMs(value, endOfDay = false) {
    const text = String(value ?? "").trim();
    if (!text) return null;
    // Accept YYYY-MM-DD or YYYY.MM.DD.
    const normalized = text.replace(/\./g, "-");
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
    if (match) {
        const ms = Date.UTC(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3]),
            endOfDay ? 23 : 0,
            endOfDay ? 59 : 0,
            endOfDay ? 59 : 0,
            endOfDay ? 999 : 0,
        );
        return Number.isFinite(ms) ? ms : null;
    }
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : null;
}

function normalizeFilters(filters = {}) {
    const gameType = String(filters.gameType ?? "").trim().toLowerCase();
    const rated = ["rated", "casual"].includes(filters.rated)
        ? filters.rated
        : "";
    return {
        dateFrom: String(filters.dateFrom ?? "").trim(),
        dateTo: String(filters.dateTo ?? "").trim(),
        month: String(filters.month ?? "").trim(),
        gameType,
        rated,
    };
}

export function lichessGamesUrl(username, limitOrFilters = {}) {
    const user = encodeURIComponent(normalizeExternalUsername(username));
    const options =
        typeof limitOrFilters === "number" || typeof limitOrFilters === "string"
            ? { limit: limitOrFilters }
            : limitOrFilters ?? {};
    const filters = normalizeFilters(options.filters ?? options);
    const limitValue = normalizeGameLimit(
        options.limit ?? 20,
        "lichess",
    );
    const params = new URLSearchParams();
    params.set("max", String(limitValue ?? 20));
    params.set("pgnInJson", "false");
    params.set("clocks", "false");
    params.set("evals", "false");
    params.set("opening", "true");
    params.set("moves", "true");
    if (filters.rated === "rated") params.set("rated", "true");
    if (filters.rated === "casual") params.set("rated", "false");
    if (filters.gameType) {
        params.set("perfType", filters.gameType);
    }
    const since = parseDateMs(filters.dateFrom, false);
    const until = parseDateMs(filters.dateTo, true);
    if (since !== null) params.set("since", String(since));
    if (until !== null) params.set("until", String(until));
    return `https://lichess.org/api/games/user/${user}?${params.toString()}`;
}

export function chessComArchivesUrl(username) {
    return `https://api.chess.com/pub/player/${encodeURIComponent(
        username.toLowerCase(),
    )}/games/archives`;
}

function responseError(response, fallback) {
    if (response.status === 404) {
        return "Player not found. Check the username and try again.";
    }
    if (response.status === 429) {
        return "The service asked us to slow down. Wait a moment and try again.";
    }
    return `${fallback} (HTTP ${response.status})`;
}

async function readResponseError(response, fallback) {
    let detail = "";
    try {
        detail = (await response.text()).trim();
    } catch {
        detail = "";
    }
    if (detail && detail.length <= 160 && !detail.startsWith("<")) {
        return `${responseError(response, fallback)}: ${detail}`;
    }
    return responseError(response, fallback);
}

function formatDateFromMs(ms) {
    if (!ms) return "";
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(
        date.getUTCDate(),
    )}`;
}

function normalizeLichessGame(game) {
    if (!game || typeof game !== "object") return null;
    const id = String(game.id ?? "").trim();
    if (!id) return null;
    const white = game.players?.white ?? {};
    const black = game.players?.black ?? {};
    const winner = String(game.winner ?? "").toLowerCase();
    const status = String(game.status ?? "").toLowerCase();
    let result = "*";
    if (winner === "white") result = "1-0";
    else if (winner === "black") result = "0-1";
    else if (
        ["draw", "stalemate", "insufficientmaterial", "fifty-move"].includes(
            status,
        ) ||
        status.startsWith("draw")
    ) {
        result = "1/2-1/2";
    }
    const dateMs = Number(game.lastMoveAt ?? game.createdAt ?? 0) || null;
    return {
        id: `lichess:${id}`,
        externalId: id,
        site: "lichess",
        url: `https://lichess.org/${id}`,
        white: white.user?.name ?? white.name ?? "Unknown",
        black: black.user?.name ?? black.name ?? "Unknown",
        whiteElo: white.rating ?? null,
        blackElo: black.rating ?? null,
        result,
        date: formatDateFromMs(dateMs),
        dateMs,
        event: game.opening?.name
            ? `${game.opening.name}${game.opening.eco ? ` (${game.opening.eco})` : ""}`
            : String(game.event ?? game.perf ?? game.speed ?? ""),
        gameType: String(game.speed ?? game.perf ?? "").toLowerCase(),
        rated: !!game.rated,
        moves: String(game.moves ?? "").trim(),
        pgn: "",
    };
}

export function parseLichessNdjson(text) {
    return String(text ?? "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            try {
                return JSON.parse(line);
            } catch {
                return null;
            }
        })
        .filter(Boolean)
        .map(normalizeLichessGame)
        .filter(Boolean);
}

export async function fetchLichessGames(
    username,
    limit,
    { fetchImpl = fetch, signal } = {},
) {
    const user = normalizeExternalUsername(username);
    if (!user) throw new Error("Enter a Lichess username.");
    const filters = typeof limit === "object" && limit ? limit : {};
    const max = normalizeGameLimit(
        typeof filters === "object" ? filters.limit ?? 20 : limit,
        "lichess",
    );
    if (!max) throw new Error("Enter a game limit of 1 or more.");
    let response;
    try {
        response = await fetchImpl(
            lichessGamesUrl(user, { ...filters, limit: max }),
            {
                method: "GET",
                headers: { Accept: "application/x-chess-pgn" },
                signal,
            },
        );
    } catch {
        throw new Error(
            "Could not reach Lichess. Check your internet connection and try again.",
        );
    }
    if (!response.ok) {
        throw new Error(
            await readResponseError(response, "Lichess could not fetch games"),
        );
    }
    const text = (await response.text()).trim();
    if (!text) {
        throw new Error(`No games found for Lichess user "${user}".`);
    }
    return text;
}

export async function fetchLichessGameList(
    username,
    filters = {},
    { fetchImpl = fetch, signal, limit = 100 } = {},
) {
    const user = normalizeExternalUsername(username);
    if (!user) throw new Error("Enter a Lichess username.");
    const max = normalizeGameLimit(limit, "lichess");
    if (!max) throw new Error("Enter a game limit of 1 or more.");
    let response;
    try {
        response = await fetchImpl(
            lichessGamesUrl(user, { filters, limit: max }),
            {
                method: "GET",
                headers: { Accept: "application/x-ndjson" },
                signal,
            },
        );
    } catch {
        throw new Error(
            "Could not reach Lichess. Check your internet connection and try again.",
        );
    }
    if (!response.ok) {
        throw new Error(
            await readResponseError(response, "Lichess could not fetch games"),
        );
    }
    const text = (await response.text()).trim();
    if (!text) {
        throw new Error(`No games found for Lichess user "${user}".`);
    }
    const games = parseLichessNdjson(text);
    if (games.length === 0) {
        throw new Error(
            `No playable games were found for Lichess user "${user}".`,
        );
    }
    return games;
}

function normalizeChessComGame(game) {
    if (!game || typeof game !== "object") return null;
    const id = String(game.url ?? game.uuid ?? "").trim();
    if (!id) return null;
    const white = game.white ?? {};
    const black = game.black ?? {};
    const pgn = String(game.pgn ?? "").trim();
    const endTime = Number(game.end_time ?? 0) || null;
    const dateMs = endTime ? endTime * 1000 : null;
    let result = "*";
    if (white.result === "win") result = "1-0";
    else if (black.result === "win") result = "0-1";
    else if (
        ["agreed", "repetition", "stalemate", "insufficient", "50move"].includes(
            white.result,
        ) ||
        ["agreed", "repetition", "stalemate", "insufficient", "50move"].includes(
            black.result,
        )
    ) {
        result = "1/2-1/2";
    }
    return {
        id: `chesscom:${id}`,
        externalId: id,
        site: "chesscom",
        url: String(game.url ?? ""),
        white: white.username ?? "Unknown",
        black: black.username ?? "Unknown",
        whiteElo: white.rating ?? null,
        blackElo: black.rating ?? null,
        result,
        date: formatDateFromMs(dateMs),
        dateMs,
        event: String(game.event ?? game.time_class ?? ""),
        gameType: String(game.time_class ?? "").toLowerCase(),
        rated: !!game.rated,
        moves: "",
        pgn,
    };
}

export function filterChessComGames(games, filters = {}) {
    const normalized = normalizeFilters(filters);
    const since = parseDateMs(normalized.dateFrom, false);
    const until = parseDateMs(normalized.dateTo, true);
    let monthStart = null;
    let monthEnd = null;
    if (/^\d{4}-\d{2}$/.test(normalized.month)) {
        const [year, month] = normalized.month.split("-").map(Number);
        monthStart = Date.UTC(year, month - 1, 1);
        monthEnd = Date.UTC(year, month, 1) - 1;
    }
    return (games ?? [])
        .map(normalizeChessComGame)
        .filter(Boolean)
        .filter((game) => {
            if (normalized.rated === "rated" && !game.rated) return false;
            if (normalized.rated === "casual" && game.rated) return false;
            if (normalized.gameType) {
                const type = game.gameType;
                if (normalized.gameType === "daily") {
                    if (!["daily", "correspondence"].includes(type))
                        return false;
                } else if (type !== normalized.gameType) {
                    return false;
                }
            }
            const ms = game.dateMs;
            if (monthStart !== null && (ms === null || ms < monthStart || ms > monthEnd))
                return false;
            if (since !== null && (ms === null || ms < since)) return false;
            if (until !== null && (ms === null || ms > until)) return false;
            return true;
        });
}

export async function fetchChessComGames(
    username,
    limit,
    { fetchImpl = fetch, signal, onProgress } = {},
) {
    const user = normalizeExternalUsername(username);
    if (!user) throw new Error("Enter a Chess.com username.");
    const filters = typeof limit === "object" && limit ? limit : {};
    const max = normalizeGameLimit(
        typeof filters === "object" ? filters.limit ?? 20 : limit,
        "chesscom",
    );
    if (!max) throw new Error("Enter a game limit of 1 or more.");

    const requestJson = async (url, fallback) => {
        let response;
        try {
            response = await fetchImpl(url, {
                method: "GET",
                headers: { Accept: "application/json" },
                signal,
            });
        } catch {
            throw new Error(
                "Could not reach Chess.com. Check your internet connection and try again.",
            );
        }
        if (!response.ok) {
            throw new Error(await readResponseError(response, fallback));
        }
        try {
            return await response.json();
        } catch {
            throw new Error(`${fallback}: the response was not valid JSON.`);
        }
    };

    const archiveData = await requestJson(
        chessComArchivesUrl(user),
        "Chess.com could not load the player's archives",
    );
    const archives = Array.isArray(archiveData?.archives)
        ? [...archiveData.archives]
        : [];
    if (archives.length === 0) {
        throw new Error(`No games found for Chess.com user "${user}".`);
    }

    archives.sort();
    const month = normalizeFilters(filters).month;
    let chosenArchives = archives;
    if (/^\d{4}-\d{2}$/.test(month)) {
        const suffix = `/${month.replace("-", "/")}`;
        chosenArchives = archives.filter((url) => url.endsWith(suffix));
        if (chosenArchives.length === 0) {
            throw new Error(
                `Chess.com has no archive for ${month} for user "${user}".`,
            );
        }
    }
    const chunks = [];
    let collected = 0;

    for (
        let index = chosenArchives.length - 1;
        index >= 0 && collected < max;
        index--
    ) {
        onProgress?.({
            archive: chosenArchives[index],
            collected,
            limit: max,
        });
        const archive = await requestJson(
            chosenArchives[index],
            "Chess.com could not load a games archive",
        );
        const games = Array.isArray(archive?.games) ? [...archive.games] : [];
        const filtered =
            month || filters.gameType || filters.rated || filters.dateFrom || filters.dateTo
                ? filterChessComGames(games, filters)
                : games
                      .map(normalizeChessComGame)
                      .filter(Boolean);
        filtered.sort((a, b) => Number(b.dateMs ?? 0) - Number(a.dateMs ?? 0));
        const remaining = max - collected;
        const chosen = filtered.slice(0, remaining);
        const pgns = chosen
            .map((game) => String(game?.pgn ?? "").trim())
            .filter(Boolean);
        if (pgns.length > 0) {
            chunks.unshift(pgns.join("\n\n"));
            collected += pgns.length;
        }
    }

    const text = chunks.join("\n\n").trim();
    if (!text) {
        throw new Error(`No games found for Chess.com user "${user}".`);
    }
    return text;
}

export async function fetchChessComGameList(
    username,
    filters = {},
    { fetchImpl = fetch, signal, limit = 100, onProgress } = {},
) {
    const user = normalizeExternalUsername(username);
    if (!user) throw new Error("Enter a Chess.com username.");
    const max = normalizeGameLimit(limit, "chesscom");
    if (!max) throw new Error("Enter a game limit of 1 or more.");

    const requestJson = async (url, fallback) => {
        let response;
        try {
            response = await fetchImpl(url, {
                method: "GET",
                headers: { Accept: "application/json" },
                signal,
            });
        } catch {
            throw new Error(
                "Could not reach Chess.com. Check your internet connection and try again.",
            );
        }
        if (!response.ok) {
            throw new Error(await readResponseError(response, fallback));
        }
        try {
            return await response.json();
        } catch {
            throw new Error(`${fallback}: the response was not valid JSON.`);
        }
    };

    const archiveData = await requestJson(
        chessComArchivesUrl(user),
        "Chess.com could not load the player's archives",
    );
    const archives = Array.isArray(archiveData?.archives)
        ? [...archiveData.archives]
        : [];
    if (archives.length === 0) {
        throw new Error(`No games found for Chess.com user "${user}".`);
    }
    archives.sort();
    const normalized = normalizeFilters(filters);
    let chosenArchives = archives;
    if (/^\d{4}-\d{2}$/.test(normalized.month)) {
        const suffix = `/${normalized.month.replace("-", "/")}`;
        chosenArchives = archives.filter((url) => url.endsWith(suffix));
        if (chosenArchives.length === 0) {
            throw new Error(
                `Chess.com has no archive for ${normalized.month} for user "${user}".`,
            );
        }
    }

    const results = [];
    for (
        let index = chosenArchives.length - 1;
        index >= 0 && results.length < max;
        index--
    ) {
        onProgress?.({
            archive: chosenArchives[index],
            collected: results.length,
            limit: max,
        });
        const archive = await requestJson(
            chosenArchives[index],
            "Chess.com could not load a games archive",
        );
        const rawGames = Array.isArray(archive?.games) ? archive.games : [];
        const filtered =
            normalized.month ||
            normalized.gameType ||
            normalized.rated ||
            normalized.dateFrom ||
            normalized.dateTo
                ? filterChessComGames(rawGames, normalized)
                : rawGames
                      .map(normalizeChessComGame)
                      .filter(Boolean);
        filtered.sort(
            (a, b) => Number(b.dateMs ?? 0) - Number(a.dateMs ?? 0),
        );
        results.push(...filtered.slice(0, max - results.length));
    }

    if (results.length === 0) {
        throw new Error(
            `No games match these filters for Chess.com user "${user}".`,
        );
    }
    return results;
}

export async function fetchExternalGameList(
    { site, username, filters = {}, limit = 100 },
    options = {},
) {
    const normalizedSite = String(site ?? "").toLowerCase();
    if (normalizedSite === "lichess") {
        return fetchLichessGameList(username, filters, {
            ...options,
            limit,
        });
    }
    if (normalizedSite === "chesscom") {
        return fetchChessComGameList(username, filters, {
            ...options,
            limit,
        });
    }
    throw new Error("Choose Chess.com or Lichess.");
}

export async function fetchGamePgn(game, { fetchImpl = fetch, signal } = {}) {
    if (!game) throw new Error("No game selected.");
    if (String(game.pgn ?? "").trim()) return String(game.pgn).trim();
    if (game.site === "lichess" && game.externalId) {
        let response;
        try {
            response = await fetchImpl(
                `https://lichess.org/game/export/${encodeURIComponent(
                    game.externalId,
                )}.pgn?evals=false&clocks=false&opening=true`,
                {
                    method: "GET",
                    headers: { Accept: "application/x-chess-pgn" },
                    signal,
                },
            );
        } catch {
            throw new Error(
                "Could not reach Lichess to download the selected game.",
            );
        }
        if (!response.ok) {
            throw new Error(
                await readResponseError(
                    response,
                    "Lichess could not download the selected game",
                ),
            );
        }
        return (await response.text()).trim();
    }
    throw new Error("This game has no PGN available.");
}

export function tokenizeMovetext(movetext) {
    const cleaned = String(movetext ?? "")
        .replace(/^\s*\[[^\]]*\]\s*$/gm, " ")
        .replace(/\{[^}]*\}/g, " ")
        .replace(/;[^\n]*/g, " ")
        .replace(/\([^()]*\)/g, " ")
        .replace(/\$\d+/g, " ");
    const moves = [];
    for (const raw of cleaned.split(/\s+/)) {
        if (!raw) continue;
        const token = raw.replace(/^\d+\.+/, "").replace(/[!?]+$/, "");
        if (!token || /^\.+$/.test(token)) continue;
        if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
        moves.push(token);
    }
    return moves;
}

export function previewMovesForGame(game) {
    if (!game) return [];
    const raw = String(game.moves ?? "").trim();
    if (raw) {
        const tokens = raw.split(/\s+/).filter(Boolean);
        return tokens.some((token) => /^\d+\./.test(token))
            ? tokenizeMovetext(raw)
            : tokens;
    }
    return tokenizeMovetext(game.pgn ?? "");
}

export async function fetchExternalGames(
    { site, username, limit, filters = {} },
    options = {},
) {
    const normalizedSite = String(site ?? "").toLowerCase();
    if (normalizedSite === "lichess") {
        const games = await fetchExternalGameList(
            { site: normalizedSite, username, filters, limit },
            { ...options, limit },
        );
        return combineGamesPgn(games, options);
    }
    if (normalizedSite === "chesscom") {
        return fetchChessComGames(username, { ...filters, limit }, options);
    }
    throw new Error("Choose Chess.com or Lichess.");
}

export async function combineGamesPgn(games, options = {}) {
    const chunks = [];
    for (const game of games ?? []) {
        const pgn = await fetchGamePgn(game, options);
        if (pgn) chunks.push(pgn);
    }
    const text = chunks.join("\n\n").trim();
    if (!text) throw new Error("No playable games were selected.");
    return text;
}

export function suggestedImportFileName({ site, username, count }) {
    const source =
        EXTERNAL_GAME_SOURCES[site]?.label ?? String(site ?? "Games");
    const user = normalizeExternalUsername(username) || "player";
    const date = new Date().toISOString().slice(0, 10);
    const safeUser = user.replace(/[^a-zA-Z0-9._-]+/g, "-") || "player";
    const suffix = count > 0 ? `-${count}-games` : "";
    return `${source}-${safeUser}-${date}${suffix}.pgn`;
}

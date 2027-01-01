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

export function lichessGamesUrl(username, limit) {
    const user = encodeURIComponent(username);
    return `https://lichess.org/api/games/user/${user}?max=${limit}&pgnInJson=false&clocks=false&evals=false&opening=true`;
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

export async function fetchLichessGames(
    username,
    limit,
    { fetchImpl = fetch, signal } = {},
) {
    const user = normalizeExternalUsername(username);
    if (!user) throw new Error("Enter a Lichess username.");
    const max = normalizeGameLimit(limit, "lichess");
    if (!max) throw new Error("Enter a game limit of 1 or more.");
    let response;
    try {
        response = await fetchImpl(lichessGamesUrl(user, max), {
            method: "GET",
            headers: {
                Accept: "application/x-chess-pgn",
            },
            signal,
        });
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

export async function fetchChessComGames(
    username,
    limit,
    { fetchImpl = fetch, signal, onProgress } = {},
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

    // Archive URLs are year/month, so lexicographic order is chronological.
    archives.sort();
    const chunks = [];
    let collected = 0;

    for (let index = archives.length - 1; index >= 0 && collected < max; index--) {
        onProgress?.({ archive: archives[index], collected, limit: max });
        const archive = await requestJson(
            archives[index],
            "Chess.com could not load a games archive",
        );
        const games = Array.isArray(archive?.games) ? [...archive.games] : [];
        games.sort((a, b) => {
            const left = Number(a?.end_time ?? 0);
            const right = Number(b?.end_time ?? 0);
            return left - right;
        });
        const remaining = max - collected;
        const chosen = games.slice(-remaining);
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

export async function fetchExternalGames(
    { site, username, limit },
    options = {},
) {
    const normalizedSite = String(site ?? "").toLowerCase();
    if (normalizedSite === "lichess") {
        return fetchLichessGames(username, limit, options);
    }
    if (normalizedSite === "chesscom") {
        return fetchChessComGames(username, limit, options);
    }
    throw new Error("Choose Chess.com or Lichess.");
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

import { describe, expect, it, vi } from "vitest";
import {
    chessComArchivesUrl,
    fetchChessComGameList,
    fetchExternalGameList,
    fetchGamePgn,
    fetchLichessGameList,
    filterChessComGames,
    lichessGamesUrl,
    normalizeExternalUsername,
    normalizeGameLimit,
    parseLichessNdjson,
    previewMovesForGame,
    tokenizeMovetext,
} from "./gameImport";

function response(body, { ok = true, status = 200 } = {}) {
    return {
        ok,
        status,
        text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
        json: async () => (typeof body === "string" ? JSON.parse(body) : body),
    };
}

const lichessLine = {
    id: "abc123",
    rated: true,
    speed: "blitz",
    winner: "white",
    status: "resign",
    lastMoveAt: Date.UTC(2024, 5, 15, 12, 0, 0),
    opening: { name: "Italian Game", eco: "C50" },
    players: {
        white: { user: { name: "Alice" }, rating: 1800 },
        black: { user: { name: "Bob" }, rating: 1750 },
    },
};

const chesscomGames = [
    {
        url: "https://www.chess.com/game/live/1",
        pgn: '[Event "Live"]\n\n1. e4 e5 2. Nf3 *',
        white: { username: "alice", rating: 1500, result: "win" },
        black: { username: "bob", rating: 1400, result: "resign" },
        time_class: "rapid",
        rated: true,
        end_time: Date.UTC(2024, 11, 10) / 1000,
    },
    {
        url: "https://www.chess.com/game/live/2",
        pgn: "1. d4 d5 *",
        white: { username: "alice", rating: 1500, result: "agreed" },
        black: { username: "carol", rating: 1410, result: "agreed" },
        time_class: "blitz",
        rated: false,
        end_time: Date.UTC(2024, 11, 11) / 1000,
    },
    {
        url: "https://www.chess.com/game/live/3",
        pgn: "1. c4 c5 *",
        white: { username: "alice", rating: 1500, result: "win" },
        black: { username: "dave", rating: 1390, result: "resign" },
        time_class: "daily",
        rated: true,
        end_time: Date.UTC(2024, 10, 5) / 1000,
    },
];

describe("gameImport", () => {
    it("normalizes usernames and limits", () => {
        expect(normalizeExternalUsername(" @Alice ")).toBe("Alice");
        expect(normalizeGameLimit("20", "lichess")).toBe(20);
        expect(normalizeGameLimit("0", "lichess")).toBeNull();
        expect(normalizeGameLimit("1.5", "lichess")).toBeNull();
        expect(normalizeGameLimit("1001", "chesscom")).toBeNull();
    });

    it("builds Lichess URL with date, game type, rated, and max filters", () => {
        const url = new URL(
            lichessGamesUrl("Alice", {
                limit: 50,
                filters: {
                    dateFrom: "2024-01-01",
                    dateTo: "2024-02-01",
                    gameType: "blitz",
                    rated: "rated",
                },
            }),
        );
        expect(url.pathname).toBe("/api/games/user/Alice");
        expect(url.searchParams.get("max")).toBe("50");
        expect(url.searchParams.get("perfType")).toBe("blitz");
        expect(url.searchParams.get("rated")).toBe("true");
        expect(url.searchParams.get("since")).toBe(String(Date.UTC(2024, 0, 1)));
        expect(url.searchParams.get("until")).toBe(
            String(Date.UTC(2024, 1, 1, 23, 59, 59, 999)),
        );
        expect(
            lichessGamesUrl("Alice", { limit: 10, filters: { rated: "casual" } }),
        ).toContain("rated=false");
    });

    it("parses Lichess NDJSON game lists with results and metadata", () => {
        const text = `${JSON.stringify(lichessLine)}\n\n{bad json}\n${JSON.stringify({
            ...lichessLine,
            id: "draw1",
            winner: undefined,
            status: "draw",
        })}`;
        const games = parseLichessNdjson(text);
        expect(games).toHaveLength(2);
        expect(games[0]).toMatchObject({
            externalId: "abc123",
            site: "lichess",
            white: "Alice",
            black: "Bob",
            result: "1-0",
            date: "2024.06.15",
            gameType: "blitz",
            rated: true,
            event: "Italian Game (C50)",
        });
        expect(games[1].result).toBe("1/2-1/2");
    });

    it("fetches Lichess game lists with filters", async () => {
        const fetchImpl = vi.fn(async () =>
            response(JSON.stringify(lichessLine)),
        );
        const games = await fetchLichessGameList(
            "@Alice",
            { gameType: "blitz", rated: "rated" },
            { fetchImpl, limit: 25 },
        );
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        const url = fetchImpl.mock.calls[0][0];
        expect(url).toContain("/api/games/user/Alice");
        expect(games).toHaveLength(1);
    });

    it("filters Chess.com games by month, type, rated, and dates", () => {
        expect(
            filterChessComGames(chesscomGames, { month: "2024-12" }).map(
                (game) => game.externalId,
            ),
        ).toEqual([
            "https://www.chess.com/game/live/1",
            "https://www.chess.com/game/live/2",
        ]);
        expect(
            filterChessComGames(chesscomGames, {
                month: "2024-12",
                gameType: "rapid",
                rated: "rated",
            }).map((game) => game.externalId),
        ).toEqual(["https://www.chess.com/game/live/1"]);
        expect(
            filterChessComGames(chesscomGames, { gameType: "daily" }),
        ).toHaveLength(1);
        expect(
            filterChessComGames(chesscomGames, {
                dateFrom: "2024-11-01",
                dateTo: "2024-11-30",
            }),
        ).toHaveLength(1);
    });

    it("fetches only the requested Chess.com month archive", async () => {
        const archives = [
            "https://api.chess.com/pub/player/alice/games/2024/11",
            "https://api.chess.com/pub/player/alice/games/2024/12",
        ];
        const fetchImpl = vi.fn(async (url) => {
            if (url === chessComArchivesUrl("alice")) {
                return response({ archives });
            }
            if (url === archives[1]) {
                return response({ games: chesscomGames });
            }
            throw new Error(`unexpected url ${url}`);
        });
        const games = await fetchChessComGameList(
            "Alice",
            { month: "2024-12", gameType: "rapid", rated: "rated" },
            { fetchImpl, limit: 20 },
        );
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(games.map((game) => game.externalId)).toEqual([
            "https://www.chess.com/game/live/1",
        ]);
        expect(games[0].white).toBe("alice");
        expect(games[0].result).toBe("1-0");
    });

    it("routes fetchExternalGameList for both sites and rejects unknown sites", async () => {
        const fetchImpl = vi.fn(async () =>
            response(JSON.stringify(lichessLine)),
        );
        await fetchExternalGameList(
            { site: "lichess", username: "Alice", filters: {}, limit: 5 },
            { fetchImpl },
        );
        expect(fetchImpl).toHaveBeenCalled();
        await expect(
            fetchExternalGameList({ site: "other", username: "a" }),
        ).rejects.toThrow(/Choose Chess.com or Lichess/);
    });

    it("downloads a Lichess game PGN lazily", async () => {
        const fetchImpl = vi.fn(async () => response("1. e4 e5 *"));
        const pgn = await fetchGamePgn(
            { site: "lichess", externalId: "abc123" },
            { fetchImpl },
        );
        expect(pgn).toBe("1. e4 e5 *");
        expect(fetchImpl.mock.calls[0][0]).toBe(
            "https://lichess.org/game/export/abc123.pgn?evals=false&clocks=false&opening=true",
        );
        expect(
            await fetchGamePgn({ pgn: '[Event "x"]\n\n1. e4 *' }),
        ).toContain("[Event");
    });

    it("tokenizes movetext and previews inline or PGN moves", () => {
        expect(
            tokenizeMovetext(
                '[Event "Test"]\n[White "A"]\n\n1. e4 {best by test} e5 2. Nf3 (2. Bc4 Nf6) 2... Nc6 *',
            ),
        ).toEqual(["e4", "e5", "Nf3", "Nc6"]);
        expect(previewMovesForGame({ moves: "1. e4 e5 2. Nf3" })).toEqual([
            "e4",
            "e5",
            "Nf3",
        ]);
        expect(previewMovesForGame({ moves: "e4 e5" })).toEqual(["e4", "e5"]);
        expect(
            previewMovesForGame({
                pgn: '[Event "X"]\n\n1. d4 d5 *',
            }),
        ).toEqual(["d4", "d5"]);
    });
});

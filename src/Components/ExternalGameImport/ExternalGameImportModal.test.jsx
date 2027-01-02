import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ExternalGameImportModal from "./ExternalGameImportModal";

const games = [
    {
        id: "lichess:a",
        externalId: "a",
        site: "lichess",
        white: "Alice",
        black: "Bob",
        result: "1-0",
        date: "2024.06.15",
        event: "Italian Game",
        gameType: "blitz",
        rated: true,
        moves: "1. e4 e5 2. Nf3 3. Bc4",
        pgn: "",
    },
    {
        id: "lichess:b",
        externalId: "b",
        site: "lichess",
        white: "Alice",
        black: "Carol",
        result: "0-1",
        date: "2024.06.16",
        event: "Sicilian",
        gameType: "blitz",
        rated: false,
        moves: "",
        pgn: '[Event "x"]\n\n1. c4 c5 *',
    },
];

function makeWorkbench(overrides = {}) {
    return {
        listExternalGames: vi.fn(async () => games),
        importExternalSelection: vi.fn(async (selected) => ({
            message: `Imported ${selected.length} games`,
        })),
        openExternalGame: vi.fn(async () => {}),
        playExternalGameLine: vi.fn(async () => {}),
        startExternalBlindfoldStory: vi.fn(async () => {}),
        ...overrides,
    };
}

describe("ExternalGameImportModal", () => {
    it("fetches matching games with source filters and renders the list", async () => {
        const workbench = makeWorkbench();
        render(
            <ExternalGameImportModal
                open
                onClose={() => {}}
                workbench={workbench}
                databases={[{ name: "Main DB" }]}
                selectedDatabase="Main DB"
            />,
        );
        fireEvent.change(screen.getByPlaceholderText(/thibault/i), {
            target: { value: "Alice" },
        });
        fireEvent.change(screen.getByLabelText(/Game type/i), {
            target: { value: "blitz" },
        });
        fireEvent.change(screen.getByLabelText(/Rated/i), {
            target: { value: "rated" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Find games" }));

        await waitFor(() =>
            expect(workbench.listExternalGames).toHaveBeenCalledWith({
                site: "lichess",
                username: "Alice",
                limit: 100,
                filters: {
                    dateFrom: "",
                    dateTo: "",
                    month: "",
                    gameType: "blitz",
                    rated: "rated",
                },
            }),
        );
        expect(await screen.findByText(/Found 2 matching games/)).toBeInTheDocument();
        expect(screen.getAllByText("Alice")).toHaveLength(2);
        expect(screen.getAllByText("Bob")).toHaveLength(1);
    });

    it("shows the Chess.com month filter when Chess.com is selected", () => {
        render(
            <ExternalGameImportModal
                open
                onClose={() => {}}
                workbench={makeWorkbench()}
            />,
        );
        expect(screen.queryByLabelText(/Month/i)).not.toBeInTheDocument();
        fireEvent.change(screen.getByLabelText(/Website/i), {
            target: { value: "chesscom" },
        });
        expect(screen.getByLabelText(/Month/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/Game type/i)).toHaveTextContent(
            "Daily / correspondence",
        );
    });

    it("lazily expands a preview and downloads PGN when moves are absent", async () => {
        const workbench = makeWorkbench();
        render(
            <ExternalGameImportModal
                open
                onClose={() => {}}
                workbench={workbench}
            />,
        );
        fireEvent.change(screen.getByPlaceholderText(/thibault/i), {
            target: { value: "Alice" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Find games" }));
        await screen.findAllByText("Bob");
        const previewButtons = screen.getAllByRole("button", {
            name: "Preview",
        });
        expect(previewButtons).toHaveLength(2);
        fireEvent.click(previewButtons[0]);
        expect(await screen.findByText("e4 e5 Nf3 Bc4")).toBeInTheDocument();
        fireEvent.click(previewButtons[1]);
        expect(await screen.findByText("c4 c5")).toBeInTheDocument();
    });

    it("selects all games and performs a bulk import into the database", async () => {
        const workbench = makeWorkbench();
        const onClose = vi.fn();
        render(
            <ExternalGameImportModal
                open
                onClose={onClose}
                workbench={workbench}
                databases={[{ name: "Main DB" }]}
                selectedDatabase="Main DB"
            />,
        );
        fireEvent.change(screen.getByPlaceholderText(/thibault/i), {
            target: { value: "Alice" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Find games" }));
        await screen.findAllByText("Bob");
        const selectAll = screen.getByLabelText(/Select all \(0\/2\)/);
        fireEvent.click(selectAll);
        expect(screen.getByLabelText(/Select all \(2\/2\)/)).toBeInTheDocument();
        const importButton = screen.getByRole("button", {
            name: /Import 2 selected to database/,
        });
        fireEvent.click(importButton);
        await waitFor(() =>
            expect(workbench.importExternalSelection).toHaveBeenCalledWith(
                games,
                expect.objectContaining({
                    site: "lichess",
                    username: "Alice",
                    destination: "database",
                    databaseName: "Main DB",
                }),
            ),
        );
        expect(await screen.findByText("Imported 2 games")).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });

    it("runs per-game actions and closes the modal", async () => {
        const workbench = makeWorkbench();
        const onClose = vi.fn();
        render(
            <ExternalGameImportModal
                open
                onClose={onClose}
                workbench={workbench}
                databases={[{ name: "Main DB" }]}
            />,
        );
        fireEvent.change(screen.getByPlaceholderText(/thibault/i), {
            target: { value: "Alice" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Find games" }));
        await screen.findAllByText("Bob");
        const openButtons = screen.getAllByRole("button", { name: "Open" });
        fireEvent.click(openButtons[0]);
        await waitFor(() =>
            expect(workbench.openExternalGame).toHaveBeenCalledWith(games[0], {
                site: "lichess",
                username: "Alice",
            }),
        );
        expect(onClose).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getAllByRole("button", { name: "Play line" })[0]);
        await waitFor(() =>
            expect(workbench.playExternalGameLine).toHaveBeenCalledWith(
                games[0],
            ),
        );
        fireEvent.click(screen.getAllByRole("button", { name: "Story" })[1]);
        await waitFor(() =>
            expect(workbench.startExternalBlindfoldStory).toHaveBeenCalledWith(
                games[1],
            ),
        );
    });

    it("shows fetch errors and allows saving selected games as PGN", async () => {
        const workbench = makeWorkbench({
            listExternalGames: vi.fn()
                .mockRejectedValueOnce(new Error("Player not found."))
                .mockResolvedValueOnce(games),
        });
        render(
            <ExternalGameImportModal
                open
                onClose={() => {}}
                workbench={workbench}
                databases={[{ name: "Main DB" }]}
            />,
        );
        fireEvent.change(screen.getByPlaceholderText(/thibault/i), {
            target: { value: "nobody" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Find games" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Player not found.",
        );

        fireEvent.click(screen.getByRole("button", { name: "Find games" }));
        await screen.findAllByText("Bob");
        fireEvent.click(screen.getByLabelText(/Select Alice vs Bob/));
        fireEvent.click(screen.getByLabelText(/Save to a PGN file/));
        fireEvent.click(
            screen.getByRole("button", { name: /Save 1 selected as PGN/ }),
        );
        await waitFor(() =>
            expect(workbench.importExternalSelection).toHaveBeenCalledWith(
                [games[0]],
                expect.objectContaining({ destination: "pgn" }),
            ),
        );
    });
});

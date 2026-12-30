import { Chess } from "chess.js";
import { backend } from "../Workbench/Services/backend";
import StandardDocument from "./StandardDocument";
import PgnDocument from "./PgnDocument";
import FileDocument from "./FileDocument";
import RepertoireTrainer from "./RepertoireTrainer";
import { createNode } from "./Utils/NodeHelpers";
import GameReview from "../Engine/GameReview";
import {
    formatArrowsComment,
    parseArrowsFromComment,
} from "./Utils/ArrowHelpers";

export default class AnalysisDocument extends StandardDocument {
    constructor(onChange = null) {
        super();
        if (onChange) this.listeners.add(onChange);

        this.pgnData = new PgnDocument();
        this.fileData = new FileDocument();
        this.Orientation = "w";
        this.pgnGames = [];
        this.activeGameIndex = 0;
        this._reviewSignature = "";
        this.reviewData = new GameReview(
            () => this.notify({ dirty: false }),
            () => this.getMainlineMoves(),
        );

        this.chessData.onChange = () => {
            this.notify();
            this.stockfishData.updateStockfish(this._getCurrentFen());
            const signature = this.getMainlineSignature();
            if (
                this.reviewData.status !== "idle" &&
                signature !== this._reviewSignature
            ) {
                this.reviewData.reset();
            }
        };
    }

    getMainlineMoves() {
        const moves = [];
        let node = this.chessData.root.children[0];
        while (node) {
            if (!node.move) break;
            moves.push({
                nodeId: node.id,
                ply: moves.length + 1,
                san: node.move.san,
                color: node.move.color,
                uci: `${node.move.from}${node.move.to}${node.move.promotion ?? ""}`,
                fenBefore: node.move.before,
                fenAfter: node.move.after,
            });
            node = node.children[0];
        }
        this._reviewSignature = this.getMainlineSignature();
        return moves;
    }

    getMainlineSignature() {
        const parts = [];
        let node = this.chessData.root.children[0];
        while (node) {
            if (!node.move) break;
            parts.push(`${node.id}:${node.move.san}`);
            node = node.children[0];
        }
        return parts.join("|");
    }

    dispose() {
        this.reviewData?.dispose();
        super.dispose();
    }

    _getCurrentFen() {
        return this.chessData.currentNode.move
            ? this.chessData.currentNode.move.after
            : this.chessData.game.fen();
    }

    getPlayerNames() {
        return {
            black: {
                name: this.pgnData.blackName || "Unknown",
                elo: this.pgnData.blackElo || "?",
                title: this.pgnData.blackTitle || "",
            },
            white: {
                name: this.pgnData.whiteName || "Unknown",
                elo: this.pgnData.whiteElo || "?",
                title: this.pgnData.whiteTitle || "",
            },
        };
    }

    createPgnString() {
        const formatMoveNumber = (ply) => Math.floor((ply + 1) / 2);
        const renderChildren = (game, parentNode, ply, forceNumber = false) => {
            const tokens = [];
            if (
                !parentNode ||
                !parentNode.children ||
                parentNode.children.length === 0
            ) {
                return tokens;
            }

            const mainIdx = 0;
            const mainChild = parentNode.children[mainIdx];
            const fenBeforeMove = game.fen();
            const isWhite = game.turn() === "w";
            if (isWhite) {
                tokens.push(`${formatMoveNumber(ply)}.`);
            } else if (forceNumber) {
                tokens.push(`${formatMoveNumber(ply)}...`);
            }
            const moveResult = game.move({
                from: mainChild.move.from,
                to: mainChild.move.to,
                promotion: mainChild.move.promotion,
            });
            tokens.push(moveResult.san);
            if (mainChild.arrows && mainChild.arrows.length > 0) {
                tokens.push(formatArrowsComment(mainChild.arrows));
            }
            const hasVariations = parentNode.children.length > 1;
            for (let i = 0; i < parentNode.children.length; i++) {
                if (i === mainIdx) continue;
                const sibling = parentNode.children[i];
                const varGame = new Chess(fenBeforeMove);
                const varTokens = [];
                const siblingIsWhite = varGame.turn() === "w";
                varTokens.push(
                    siblingIsWhite
                        ? `${formatMoveNumber(ply)}.`
                        : `${formatMoveNumber(ply)}...`,
                );
                const varMoveResult = varGame.move({
                    from: sibling.move.from,
                    to: sibling.move.to,
                    promotion: sibling.move.promotion,
                });
                varTokens.push(varMoveResult.san);
                if (sibling.arrows && sibling.arrows.length > 0) {
                    varTokens.push(formatArrowsComment(sibling.arrows));
                }
                varTokens.push(...renderChildren(varGame, sibling, ply + 1));
                tokens.push(`(${varTokens.join(" ")})`);
            }
            tokens.push(
                ...renderChildren(game, mainChild, ply + 1, hasVariations),
            );
            return tokens;
        };
        const game = new Chess();
        const tokens = renderChildren(game, this.chessData.root, 1);
        if (
            this.chessData.root.arrows &&
            this.chessData.root.arrows.length > 0
        ) {
            tokens.unshift(formatArrowsComment(this.chessData.root.arrows));
        }
        return tokens.join(" ");
    }

    async loadPgn(path) {
        const games = await backend.loadDatabase(path);
        this.fileData.setPath(path);
        this.title = this.fileData.fileName;
        const records = (games ?? []).map((game) => ({
            headers: game.headers ?? {},
            movetext: game.movetext ?? "",
        }));
        this.pgnGames = records.length
            ? records
            : [{ headers: {}, movetext: "" }];
        this.activeGameIndex = 0;
        this._applyGame(this.pgnGames[0]);
        return this.pgnGames;
    }

    _applyGame(game) {
        this.pgnData.setHeaders(game.headers ?? {});
        this.loadMovetext(game.movetext ?? "");
    }

    /** Load an in-memory PGN record (e.g. a game opened from a database). */
    loadPgnRecord(record) {
        this.fileData.setPath("");
        this.pgnGames = [];
        this.activeGameIndex = 0;
        this._applyGame({
            headers: record?.headers ?? {},
            movetext: record?.movetext ?? "",
        });
    }

    syncActiveGame() {
        const game = this.pgnGames?.[this.activeGameIndex];
        if (!game) return;
        game.headers = this.pgnData.toHeaders();
        try {
            game.movetext = this.createPgnString() || "*";
        } catch {
            // Keep the last valid movetext if serialization fails.
        }
    }

    goToGame(index) {
        if (!this.pgnGames?.length) return;
        const numeric = Number(index);
        const clamped = Math.max(
            0,
            Math.min(
                this.pgnGames.length - 1,
                Number.isFinite(numeric) ? Math.trunc(numeric) : 0,
            ),
        );
        if (clamped === this.activeGameIndex) return;
        this.syncActiveGame();
        this.activeGameIndex = clamped;
        this._applyGame(this.pgnGames[clamped]);
    }

    previousGame() {
        this.goToGame(this.activeGameIndex - 1);
    }

    nextGame() {
        this.goToGame(this.activeGameIndex + 1);
    }

    getGameRecordsForStats() {
        if (this.pgnGames?.length) {
            const activeHeaders = this.pgnData.toHeaders();
            const activeMovetext = this.createPgnString() || "*";
            return this.pgnGames.map((game, index) => {
                const isActive = index === this.activeGameIndex;
                return {
                    headers: isActive ? activeHeaders : game.headers ?? {},
                    movetext: isActive
                        ? activeMovetext
                        : game.movetext ?? "",
                    sourceGameIndex: index,
                };
            });
        }
        const headers = this.pgnData.toHeaders();
        const hasAnyHeader = Object.values(headers).some(
            (value) => String(value ?? "").trim().length > 0,
        );
        if (!hasAnyHeader) return [];
        return [
            {
                headers,
                movetext: this.createPgnString() || "*",
                sourceGameIndex: 0,
            },
        ];
    }

    getGameSummaries() {
        if (!this.pgnGames?.length) {
            return { index: 0, total: 1, items: [] };
        }
        const activeHeaders = this.pgnData.toHeaders();
        return {
            index: this.activeGameIndex,
            total: this.pgnGames.length,
            items: this.pgnGames.map((game, index) => {
                const headers =
                    index === this.activeGameIndex
                        ? activeHeaders
                        : game.headers ?? {};
                return {
                    index,
                    white: headers.whiteName || "?",
                    black: headers.blackName || "?",
                    event: headers.event || "",
                    date: headers.date || "",
                    result: headers.result || "",
                };
            }),
        };
    }

    loadMovetext(movetext) {
        this.chessData.resetTree();
        this._mergeGameMovetext(movetext, this.chessData.root);
        this.chessData.currentNode = this.chessData.root;
        this.chessData.rebuildBoard();
    }

    _mergeGameMovetext(movetext, startNode) {
        const comments = [];
        let text = movetext.replace(/\{([^}]*)\}/g, (_, inner) => {
            comments.push(inner);
            return ` @@C${comments.length - 1}@@ `;
        });
        text = text
            .replace(/\$\d+/g, " ")
            .replace(/\(/g, " ( ")
            .replace(/\)/g, " ) ");
        const tokens = text.split(/\s+/).filter(Boolean);
        const moveNumberRe = /^\d+\.+$/;
        const resultRe = /^(1-0|0-1|1\/2-1\/2|\*)$/;
        const gluedMoveNumberRe = /^\d+\.+/;
        const commentTokenRe = /^@@C(\d+)@@$/;
        let game = new Chess(startNode.move ? startNode.move.after : undefined);
        let currentNode = startNode;
        let lastFenBefore = game.fen();
        let lastParent = startNode;
        const stack = [];
        let mainlineLeaf = startNode;

        for (let rawToken of tokens) {
            if (rawToken === "(") {
                stack.push({ game, currentNode, lastFenBefore, lastParent });
                game = new Chess(lastFenBefore);
                currentNode = lastParent;
                continue;
            }
            if (rawToken === ")") {
                const restored = stack.pop();
                if (restored) {
                    game = restored.game;
                    currentNode = restored.currentNode;
                    lastFenBefore = restored.lastFenBefore;
                    lastParent = restored.lastParent;
                }
                continue;
            }
            const commentMatch = rawToken.match(commentTokenRe);
            if (commentMatch) {
                const commentText = comments[Number(commentMatch[1])];
                const arrows = parseArrowsFromComment(commentText);
                if (arrows.length > 0) {
                    currentNode.arrows = arrows;
                }
                continue;
            }
            if (moveNumberRe.test(rawToken) || resultRe.test(rawToken))
                continue;
            const token = rawToken.replace(gluedMoveNumberRe, "");
            if (!token) continue;
            lastFenBefore = game.fen();
            lastParent = currentNode;
            let moveResult = null;
            try {
                moveResult = game.move(token);
            } catch (e) {
                moveResult = null;
            }
            if (!moveResult) {
                console.warn(
                    `Skipping unparseable token: "${rawToken}" (cleaned: "${token}")`,
                );
                continue;
            }
            let child = currentNode.children.find(
                (c) =>
                    c.move.from === moveResult.from &&
                    c.move.to === moveResult.to &&
                    c.move.promotion === moveResult.promotion,
            );
            if (!child) {
                child = createNode(moveResult, currentNode);
                currentNode.children.push(child);
            }
            child.visits++;
            currentNode = child;
            if (stack.length === 0) {
                mainlineLeaf = currentNode;
            }
        }
        return mainlineLeaf;
    }

    async loadPgnDatabase(path) {
        const games = await backend.loadDatabase(path);
        this.fileData.setPath(path);
        this.title = this.fileData.fileName;
        this.pgnGames = [];
        this.activeGameIndex = 0;
        this.pgnData.setHeaders(games[0]?.headers ?? {});
        this.chessData.resetTree();
        let imported = 0;
        for (const game of games) {
            if (!game.movetext) continue;
            const leaf = this._mergeGameMovetext(
                game.movetext,
                this.chessData.root,
            );
            if (leaf && leaf !== this.chessData.root) {
                leaf.games.push(game.headers);
            }
            imported++;
        }
        this.chessData.currentNode = this.chessData.root;
        this.chessData.rebuildBoard();
        return imported;
    }

    // Converts the tab's tree into a graph-based RepertoireDocument
    createRepertoire() {
        const repertoire = new RepertoireTrainer();
        repertoire.importChessDocument(this);
        return repertoire;
    }
}

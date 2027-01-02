import { Chess } from "chess.js";
import { backend } from "../Workbench/Services/backend";
import StandardDocument from "./StandardDocument";
import PgnDocument from "./PgnDocument";
import FileDocument from "./FileDocument";
import RepertoireTrainer from "./RepertoireTrainer";
import { createNode } from "./Utils/NodeHelpers";
import GameReview from "../Engine/GameReview";
import {
    CLASSIFICATION_META,
    accuracyFromWinLoss,
    formatReviewDepthTag,
    formatReviewPgnTags,
    formatScore,
    negateScore,
    parseReviewDepthFromComment,
    parseReviewPgnComment,
    scoreToWinPercent,
} from "../Engine/analysis";
import {
    formatArrowsTag,
    formatHighlightsTag,
    parseArrowsFromComment,
    parseHighlightsFromComment,
} from "./Utils/ArrowHelpers";
import {
    formatUserAnnotationTags,
    parseUserAnnotationComment,
} from "./Utils/AnnotationHelpers";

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
        this._pgnReviewDepth = null;
        this.databaseGame = null;
        this.reviewData = new GameReview(
            () =>
                this.notify({
                    dirty: (this.reviewData?.moves?.length ?? 0) > 0,
                }),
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
        const clean = (value) => String(value ?? "").trim();
        return {
            black: {
                name: clean(this.pgnData.blackName) || "Black",
                elo: clean(this.pgnData.blackElo) || "Unrated",
                title: clean(this.pgnData.blackTitle),
            },
            white: {
                name: clean(this.pgnData.whiteName) || "White",
                elo: clean(this.pgnData.whiteElo) || "Unrated",
                title: clean(this.pgnData.whiteTitle),
            },
        };
    }

    createPgnString() {
        const formatMoveNumber = (ply) => Math.floor((ply + 1) / 2);
        const reviewByNodeId = new Map(
            (this.reviewData?.moves ?? []).map((move) => [move.nodeId, move]),
        );
        const commentTokens = (node) => {
            const tags = [];
            if (node.arrows && node.arrows.length > 0) {
                tags.push(formatArrowsTag(node.arrows));
            }
            if (node.highlights && node.highlights.length > 0) {
                tags.push(formatHighlightsTag(node.highlights));
            }
            const reviewMove = reviewByNodeId.get(node.id);
            if (reviewMove) {
                const reviewTags = formatReviewPgnTags(reviewMove);
                if (reviewTags) tags.push(reviewTags);
            }
            const userTags = formatUserAnnotationTags(
                node.userAnnotation,
                node.userClassification,
            );
            if (userTags) tags.push(userTags);
            return tags.length > 0 ? [`{${tags.join(" ")}}`] : [];
        };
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
            tokens.push(...commentTokens(mainChild));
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
                varTokens.push(...commentTokens(sibling));
                varTokens.push(...renderChildren(varGame, sibling, ply + 1));
                tokens.push(`(${varTokens.join(" ")})`);
            }
            tokens.push(
                ...renderChildren(game, mainChild, ply + 1, hasVariations),
            );
            return tokens;
        };
        const game = this.chessData.startFen
            ? new Chess(this.chessData.startFen)
            : new Chess();
        const tokens = renderChildren(game, this.chessData.root, 1);
        const rootTags = [];
        if (
            this.chessData.root.arrows &&
            this.chessData.root.arrows.length > 0
        ) {
            rootTags.push(formatArrowsTag(this.chessData.root.arrows));
        }
        if (
            this.chessData.root.highlights &&
            this.chessData.root.highlights.length > 0
        ) {
            rootTags.push(
                formatHighlightsTag(this.chessData.root.highlights),
            );
        }
        if ((this.reviewData?.moves?.length ?? 0) > 0) {
            const depthTag = formatReviewDepthTag(this.reviewData.depth);
            if (depthTag) rootTags.push(depthTag);
        }
        if (rootTags.length > 0) {
            tokens.unshift(`{${rootTags.join(" ")}}`);
        }
        return tokens.join(" ");
    }

    /** Append parsed PGN records as additional games and select the last one. */
    appendPgnRecords(records) {
        const incoming = (records ?? []).filter(
            (record) => record && typeof record === "object",
        );
        if (incoming.length === 0) return 0;

        const existing = [];
        if (this.pgnGames?.length) {
            this.syncActiveGame();
            existing.push(...this.pgnGames);
        } else {
            const headers = this.pgnData.toHeaders();
            const movetext = this.createPgnString().trim();
            const hasHeaders = Object.values(headers).some(
                (value) => String(value ?? "").trim().length > 0,
            );
            const hasMoves = movetext.length > 0;
            if (hasHeaders || hasMoves) {
                existing.push({
                    headers,
                    movetext: movetext || "*",
                });
            }
        }

        this.pgnGames = [...existing, ...incoming];
        this.activeGameIndex = this.pgnGames.length - 1;
        this._applyGame(this.pgnGames[this.activeGameIndex]);
        return incoming.length;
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
        this.chessData.startFen = null;
        this._applyGame({
            headers: record?.headers ?? {},
            movetext: record?.movetext ?? "",
        });
    }

    /** Load a position (custom FEN) with an optional line of SAN moves. */
    loadFenRecord({ fen, headers = {}, movetext = "" }) {
        let normalized = null;
        try {
            normalized = new Chess(fen).fen();
        } catch {
            normalized = null;
        }
        this.fileData.setPath("");
        this.pgnGames = [];
        this.activeGameIndex = 0;
        this.chessData.startFen = normalized;
        this.pgnData.setHeaders(headers ?? {});
        this.loadMovetext(movetext ?? "");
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

    /** Add a new blank chapter (game record) to this PGN and select it. */
    addChapter() {
        const currentHeaders = this.pgnData.toHeaders();
        if (!this.pgnGames?.length) {
            this.pgnGames = [
                {
                    headers: currentHeaders,
                    movetext: this.createPgnString().trim() || "*",
                },
            ];
            this.activeGameIndex = 0;
        } else {
            this.syncActiveGame();
        }
        const headers = new PgnDocument().toHeaders();
        headers.event = currentHeaders.event ?? "";
        headers.site = currentHeaders.site ?? "";
        headers.date = currentHeaders.date ?? "";
        const record = { headers, movetext: "" };
        this.pgnGames = [...this.pgnGames, record];
        this.activeGameIndex = this.pgnGames.length - 1;
        this._applyGame(record);
        return this.activeGameIndex;
    }

    /** Delete a chapter (game record) and select an adjacent chapter. */
    deleteChapter(index = this.activeGameIndex) {
        if (!this.pgnGames?.length) return null;
        if (this.pgnGames.length <= 1) return null;
        this.syncActiveGame();
        const numeric = Number(index);
        const target = Number.isFinite(numeric)
            ? Math.max(
                  0,
                  Math.min(
                      this.pgnGames.length - 1,
                      Math.trunc(numeric),
                  ),
              )
            : this.activeGameIndex;
        this.pgnGames = this.pgnGames.filter((_, i) => i !== target);
        let nextIndex = this.activeGameIndex;
        if (target < nextIndex) nextIndex -= 1;
        nextIndex = Math.max(
            0,
            Math.min(this.pgnGames.length - 1, nextIndex),
        );
        this.activeGameIndex = nextIndex;
        this._applyGame(this.pgnGames[nextIndex]);
        return nextIndex;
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
        this._pgnReviewDepth = null;
        this._mergeGameMovetext(movetext, this.chessData.root);
        this.chessData.currentNode = this.chessData.root;
        this.chessData.rebuildBoard();
        this._restoreReviewAnnotations();
    }

    _restoreReviewAnnotations() {
        const annotations = new Map();
        const mainlineNodes = [];
        let node = this.chessData.root.children[0] ?? null;
        while (node) {
            mainlineNodes.push(node);
            node = node.children[0] ?? null;
        }
        for (const mainlineNode of mainlineNodes) {
            if (mainlineNode.pgnReview) {
                annotations.set(mainlineNode.id, mainlineNode.pgnReview);
                delete mainlineNode.pgnReview;
            }
        }
        if (annotations.size === 0) return;
        const moves = [];
        let previousEvalWhite = null;
        for (const move of this.getMainlineMoves()) {
            const annotation = annotations.get(move.nodeId);
            if (!annotation) continue;
            const evalWhite = annotation.evalWhite ?? null;
            const beforeWhite = previousEvalWhite;
            if (evalWhite) previousEvalWhite = evalWhite;
            if (!annotation.classification) continue;
            const moverBefore = beforeWhite
                ? move.color === "b"
                    ? negateScore(beforeWhite)
                    : { ...beforeWhite }
                : null;
            const moverAfter = evalWhite
                ? move.color === "b"
                    ? negateScore(evalWhite)
                    : { ...evalWhite }
                : null;
            let winLoss = annotation.winLoss;
            if (winLoss === null || winLoss === undefined) {
                winLoss =
                    moverBefore && moverAfter
                        ? Math.max(
                              0,
                              scoreToWinPercent(moverBefore) -
                                  scoreToWinPercent(moverAfter),
                          )
                        : 0;
            }
            let cpl = annotation.cpl;
            if (
                (cpl === null || cpl === undefined) &&
                moverBefore?.type === "cp" &&
                moverAfter?.type === "cp"
            ) {
                cpl = Math.max(0, moverBefore.value - moverAfter.value);
            }
            let accuracy = annotation.accuracy;
            if (accuracy === null || accuracy === undefined) {
                accuracy = accuracyFromWinLoss(winLoss);
            }
            const playedBest =
                annotation.classification === "best" ||
                annotation.classification === "brilliant";
            const bestMoveSan =
                annotation.bestMoveSan ??
                (playedBest ? move.san : null);
            let bestMoveUci = playedBest ? move.uci : null;
            if (bestMoveSan) {
                try {
                    const chess = new Chess(move.fenBefore);
                    const best = chess.move(bestMoveSan);
                    if (best) {
                        bestMoveUci = `${best.from}${best.to}${best.promotion ?? ""}`;
                    }
                } catch {
                    // Keep the played UCI when the SAN cannot be replayed.
                }
            }
            const meta = CLASSIFICATION_META[annotation.classification];
            moves.push({
                ...move,
                classification: annotation.classification,
                classificationLabel:
                    meta?.label ?? annotation.classification,
                winLoss,
                cpl: cpl ?? null,
                accuracy,
                evalWhite,
                evalWhiteText: formatScore(evalWhite),
                evalBeforeMover: moverBefore,
                evalBeforeText: formatScore(moverBefore),
                bestMoveUci,
                bestMoveSan,
                pvSan: [],
                isBest: playedBest,
            });
        }
        this.reviewData?.restore?.(moves, { depth: this._pgnReviewDepth });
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
        let game = new Chess(
            startNode.move
                ? startNode.move.after
                : this.chessData.startFen
                  ? this.chessData.startFen
                  : undefined,
        );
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
                const highlights = parseHighlightsFromComment(commentText);
                if (highlights.length > 0) {
                    currentNode.highlights = highlights;
                }
                const reviewDepth = parseReviewDepthFromComment(commentText);
                if (reviewDepth !== null) {
                    this._pgnReviewDepth = reviewDepth;
                }
                const review = parseReviewPgnComment(commentText);
                if (review && currentNode.move) {
                    currentNode.pgnReview = {
                        ...(currentNode.pgnReview ?? {}),
                        ...review,
                    };
                }
                const userAnnotation = parseUserAnnotationComment(commentText);
                if (userAnnotation && currentNode.move) {
                    if (userAnnotation.classification) {
                        currentNode.userClassification =
                            userAnnotation.classification;
                    }
                    if (userAnnotation.annotation) {
                        currentNode.userAnnotation =
                            userAnnotation.annotation;
                    }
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

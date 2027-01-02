import { backend } from "../Services/backend";
import { parseTypedMove } from "../../Documents/Utils/TypedMove";
import { Commands } from "../Commands";
import {
    createBoardView,
    createEngineView,
    createNotationView,
    createRepertoireView,
    snapshotRepertoireTree,
} from "./views";

export function findNode(root, id) {
    if (root.id === id) return root;
    for (const child of root.children) {
        const found = findNode(child, id);
        if (found) return found;
    }
    return null;
}

/**
 * Owns the boundary between domain documents (chess/PGN) and presentation.
 * The UI only ever sees `getView()` snapshots and sends `dispatch()` commands.
 */
export class DocumentController {
    constructor({ id, type, title, document, onIntent = () => {} }) {
        this.id = id;
        this.type = type;
        this.title = title || "Untitled";
        this.document = document;
        this.onIntent = onIntent;
        this.version = 0;
        this.listeners = new Set();
        this.flipped = false;
        this.dirty = false;
        this.suppressDirty = false;
        this.typedMoveError = null;

        this.unsubscribeDocument = document.subscribe((event) => {
            if (!this.suppressDirty && event?.dirty !== false) {
                this.dirty = true;
            }
            this.emit();
        });
    }

    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    emit() {
        this.version++;
        for (const listener of this.listeners) listener();
    }

    dispose() {
        this.unsubscribeDocument?.();
        this.document.reviewData?.dispose?.();
        this.document.stockfishData?.dispose?.();
        this.document.dispose?.();
        this.listeners.clear();
    }

    get path() {
        return this.document.fileData?.path || "";
    }

    _getNotationView(doc, treeVersion, currentNodeId) {
        const reviewMoves = doc.reviewData?.moves ?? [];
        const reviewStamp = reviewMoves
            .map(
                (move) =>
                    `${move.nodeId}:${move.classification ?? ""}:${move.isBest ? "1" : "0"}:${move.bestMoveSan ?? ""}`,
            )
            .join(",");
        const manualStamp = `${
            doc.currentNode?.userClassification ?? ""
        }|${doc.currentNode?.userAnnotation ?? ""}`;
        const cache = this._notationCache;
        if (
            cache &&
            cache.root === doc.root &&
            cache.treeVersion === treeVersion &&
            cache.currentNodeId === currentNodeId &&
            cache.reviewStamp === reviewStamp &&
            cache.manualStamp === manualStamp
        ) {
            return cache.view;
        }
        const view = createNotationView(doc.root, currentNodeId, reviewMoves);
        this._notationCache = {
            root: doc.root,
            treeVersion,
            currentNodeId,
            reviewStamp,
            manualStamp,
            view,
        };
        return view;
    }

    _getRepertoireView(doc, treeVersion, currentNodeId) {
        const cache = this._repertoireCache;
        if (
            cache &&
            cache.root === doc.root &&
            cache.treeVersion === treeVersion
        ) {
            if (cache.view.selectedNodeId !== currentNodeId) {
                cache.view = createRepertoireView(
                    cache.rootSnapshot,
                    currentNodeId,
                );
            }
            return cache.view;
        }
        const rootSnapshot = snapshotRepertoireTree(doc.root);
        const view = createRepertoireView(rootSnapshot, currentNodeId);
        this._repertoireCache = {
            root: doc.root,
            treeVersion,
            rootSnapshot,
            view,
        };
        return view;
    }

    _getBoardView(doc, animation, currentNodeId) {
        const orientation = doc.Orientation ?? "w";
        const arrows = doc.currentNode?.arrows ?? [];
        const highlights = doc.currentNode?.highlights ?? [];
        const key = [
            doc.game.fen(),
            currentNodeId ?? "",
            doc.selectedSquare ?? "",
            doc.legalMoves.join(","),
            arrows
                .map((arrow) => `${arrow.from}${arrow.to}${arrow.color ?? ""}`)
                .join(","),
            highlights
                .map((highlight) => `${highlight.square}${highlight.color ?? ""}`)
                .join(","),
            animation?.id ?? "",
            orientation,
            this.flipped ? "b" : "w",
            doc.currentNode?.userClassification ?? "",
            (() => {
                const rm = (doc.reviewData?.moves ?? []).find(
                    (move) => move.nodeId === currentNodeId,
                );
                return rm
                    ? `${rm.classification ?? ""}:${rm.bestMoveUci ?? ""}`
                    : "";
            })(),
            doc.currentNode?.move
                ? `${doc.currentNode.move.from}${doc.currentNode.move.to}`
                : "",
        ].join("|");
        if (this._boardCache?.key === key) return this._boardCache.view;
        const view = createBoardView(doc, {
            orientation,
            flipped: this.flipped,
            animation: animation
                ? {
                      id: animation.id,
                      moves: animation.moves.map((move) => ({ ...move })),
                  }
                : null,
        });
        this._boardCache = { key, view };
        return view;
    }

    getView() {
        const doc = this.document;
        const animation = doc.chessData?.animation ?? null;
        const treeVersion = doc.chessData?.treeVersion ?? 0;
        const currentNodeId = doc.currentNode?.id ?? null;
        return {
            id: this.id,
            type: this.type,
            title: this.title,
            path: this.path,
            dirty: this.dirty,
            typedMoveError: this.typedMoveError,
            fen: doc._getCurrentFen?.() ?? doc.game.fen(),
            board: this._getBoardView(doc, animation, currentNodeId),
            notation: this._getNotationView(doc, treeVersion, currentNodeId),
            repertoire: this._getRepertoireView(
                doc,
                treeVersion,
                currentNodeId,
            ),
            currentNodeId,
            players: doc.getPlayerNames(),
            engine: doc.stockfishData ? createEngineView(doc.stockfishData) : null,
            review: doc.reviewData ? doc.reviewData.getView() : null,
            file: { ...doc.fileData },
            databaseGame: doc.databaseGame ? { ...doc.databaseGame } : null,
            headers: doc.pgnData ? doc.pgnData.toHeaders() : {},
            games: doc.getGameSummaries
                ? doc.getGameSummaries()
                : { index: 0, total: 1, items: [] },
        };
    }

    dispatch(type, payload = {}) {
        const doc = this.document;
        switch (type) {
            case Commands.SELECT_SQUARE:
                doc.selectSquare(payload.square);
                break;
            case Commands.SQUARE_CLICK: {
                const from = doc.selectedSquare;
                const targetPiece = doc.getPiece(payload.square);
                if (from && from !== payload.square) {
                    // Clicking another friendly piece switches selection.
                    if (targetPiece && targetPiece.color === doc.game.turn()) {
                        doc.selectSquare(payload.square);
                    } else {
                        doc.movePiece(from, payload.square);
                    }
                } else if (from === payload.square) {
                    doc.clearSelection();
                    this.emit();
                } else {
                    doc.selectSquare(payload.square);
                }
                break;
            }
            case Commands.MOVE_PIECE:
                this.typedMoveError = null;
                doc.movePiece(payload.from, payload.to, payload.promotion);
                break;
            case Commands.TYPED_MOVE: {
                const fen = doc._getCurrentFen?.() ?? doc.game.fen();
                const result = parseTypedMove(fen, payload.move);
                if (result.error) {
                    this.typedMoveError = result.error;
                    this.emit();
                    break;
                }
                this.typedMoveError = null;
                doc.movePiece(
                    result.move.from,
                    result.move.to,
                    result.move.promotion,
                );
                break;
            }
            case Commands.FLIP_BOARD:
                this.flipped = !this.flipped;
                this.emit();
                break;
            case Commands.TOGGLE_ARROW:
                doc.chessData.toggleArrow(
                    payload.from,
                    payload.to,
                    payload.color ?? "G",
                );
                break;
            case Commands.CLEAR_ARROWS:
                doc.chessData.clearArrows();
                break;
            case Commands.TOGGLE_HIGHLIGHT:
                doc.chessData.toggleHighlight(
                    payload.square,
                    payload.color ?? "G",
                );
                break;
            case Commands.CLEAR_HIGHLIGHTS:
                doc.chessData.clearHighlights();
                break;
            case Commands.NAV_PREVIOUS:
                doc.previousMove();
                break;
            case Commands.NAV_NEXT:
                doc.nextMove();
                break;
            case Commands.NAV_START:
                doc.goToStart();
                break;
            case Commands.NAV_END:
                doc.goToEnd();
                break;
            case Commands.NAV_UNDO:
                doc.undo();
                break;
            case Commands.NAV_CYCLE_VARIATION:
                doc.cycleVariation(payload.direction ?? 1);
                break;
            case Commands.NOTATION_SELECT:
            case Commands.GRAPH_SELECT_NODE: {
                const node = findNode(doc.root, payload.nodeId);
                if (node) doc.goToNode(node);
                break;
            }
            case Commands.GAME_PREVIOUS:
            case Commands.GAME_NEXT:
            case Commands.GAME_SELECT: {
                if (typeof doc.goToGame !== "function") break;
                const wasSuppressed = this.suppressDirty;
                this.suppressDirty = true;
                try {
                    if (type === Commands.GAME_SELECT) {
                        doc.goToGame(payload.index);
                    } else if (type === Commands.GAME_PREVIOUS) {
                        doc.previousGame();
                    } else {
                        doc.nextGame();
                    }
                } finally {
                    this.suppressDirty = wasSuppressed;
                }
                break;
            }
            case Commands.GAME_ADD_CHAPTER: {
                if (typeof doc.addChapter !== "function") break;
                doc.addChapter();
                this.dirty = true;
                this.emit();
                break;
            }
            case Commands.GAME_DELETE_CHAPTER: {
                if (typeof doc.deleteChapter !== "function") break;
                const result = doc.deleteChapter(payload.index);
                if (result === null) break;
                this.dirty = true;
                this.emit();
                break;
            }
            case Commands.NOTATION_DELETE_VARIATION: {
                const node = findNode(doc.root, payload.nodeId);
                if (node) doc.deleteVariation(node);
                break;
            }
            case Commands.NOTATION_PROMOTE_VARIATION: {
                const node = findNode(doc.root, payload.nodeId);
                if (node) doc.promoteVariation(node);
                break;
            }
            case Commands.NOTATION_SET_ANNOTATION: {
                const node = findNode(doc.root, payload.nodeId);
                if (!node) break;
                node.userAnnotation = String(payload.annotation ?? "").trim();
                node.userClassification = payload.classification || null;
                doc.chessData?._bumpTreeVersion?.();
                this.dirty = true;
                this.emit();
                break;
            }
            case Commands.ENGINE_TOGGLE:
                if (!doc.stockfishData) break;
                doc.stockfishData.toggle();
                break;
            case Commands.ENGINE_RESTART:
                if (!doc.stockfishData) break;
                doc.stockfishData.restartStockFish();
                break;
            case Commands.ENGINE_REVIEW_START:
                if (!doc.reviewData) break;
                doc.reviewData.start();
                break;
            case Commands.ENGINE_REVIEW_STOP:
                if (!doc.reviewData) break;
                doc.reviewData.stop();
                break;
            case Commands.ENGINE_REVIEW_CLEAR:
                if (!doc.reviewData) break;
                doc.reviewData.reset();
                break;
            case Commands.UPDATE_HEADERS:
                if (doc.pgnData) {
                    doc.pgnData.setHeaders(payload.headers ?? {});
                    this.dirty = true;
                    this.emit();
                }
                break;
            case Commands.REQUEST_TRAINING:
                this.onIntent(Commands.REQUEST_TRAINING, {
                    source: this,
                    ...payload,
                });
                break;
            case Commands.REQUEST_PLAY_LINE:
                this.onIntent(Commands.REQUEST_PLAY_LINE, {
                    source: this,
                    ...payload,
                });
                break;
            default:
                break;
        }
    }

    async save({ headers, name, fileType, destination, path, asNew = false } = {}) {
        const doc = this.document;
        if (headers) {
            doc.pgnData.setHeaders(headers.toHeaders?.() ?? headers);
        }
        const savedName = name || doc.fileData.fileName || this.title;
        const savedType = fileType || doc.fileData.fileType || "Analysis";
        const dir =
            destination ||
            doc.fileData.fileLocation ||
            (await backend.getWorkspaceRoot());
        doc.syncActiveGame?.();
        const multiGame = doc.pgnGames?.length > 1 ? doc.pgnGames : null;
        const payload = {
            path: path ?? (asNew ? "" : doc.fileData.path),
            destination: dir,
            name: savedName,
            fileType: savedType,
            headers: doc.pgnData.toHeaders(),
            movetext: multiGame
                ? doc.pgnGames[doc.activeGameIndex]?.movetext || "*"
                : doc.createPgnString() || "*",
            ...(multiGame ? { games: multiGame } : {}),
        };

        const savedPath = await backend.saveDocument(payload);
        const fileName = savedPath.slice(savedPath.lastIndexOf("/") + 1);
        doc.fileData.setLoaded({
            path: savedPath,
            name: fileName,
            kind: savedType,
        });
        this.title = doc.fileData.fileName;
        this.dirty = false;
        this.emit();
        return savedPath;
    }
}

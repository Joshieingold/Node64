import { backend } from "../Services/backend";
import { Commands } from "../Commands";
import {
    createBoardView,
    createEngineView,
    createNotationView,
    createRepertoireView,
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

    getView() {
        const doc = this.document;
        const animation = doc.chessData?.animation ?? null;
        return {
            id: this.id,
            type: this.type,
            title: this.title,
            path: this.path,
            dirty: this.dirty,
            fen: doc._getCurrentFen?.() ?? doc.game.fen(),
            board: createBoardView(doc, {
                orientation: doc.Orientation ?? "w",
                flipped: this.flipped,
                animation: animation
                    ? {
                          id: animation.id,
                          moves: animation.moves.map((move) => ({ ...move })),
                      }
                    : null,
            }),
            notation: createNotationView(doc.root, doc.currentNode.id),
            repertoire: createRepertoireView(doc.root, doc.currentNode.id),
            currentNodeId: doc.currentNode?.id ?? null,
            players: doc.getPlayerNames(),
            engine: doc.stockfishData ? createEngineView(doc.stockfishData) : null,
            review: doc.reviewData ? doc.reviewData.getView() : null,
            file: { ...doc.fileData },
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
                doc.movePiece(payload.from, payload.to, payload.promotion);
                break;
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

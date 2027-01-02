import { Commands } from "../Commands";
import { parseTypedMove } from "../../Documents/Utils/TypedMove";
import { positionKey } from "../../Documents/Utils/PositionGraph";
import { DocumentController } from "./DocumentController";

function normalizePromotion(value) {
    return value ? String(value).toLowerCase() : undefined;
}

function sameMove(move, from, to, promotion) {
    if (!move) return false;
    return (
        move.from === from &&
        move.to === to &&
        normalizePromotion(move.promotion) === normalizePromotion(promotion)
    );
}

export class RepertoireController extends DocumentController {
    constructor(options) {
        super({ ...options, type: "repertoire", title: options.title ?? "Untitled Repertoire" });
        this.colorChoice = this.document.Orientation ?? "w";
    }

    /**
     * Follow a continuation that exists in another transposition branch of the
     * repertoire. When the current position has no child for the move but a
     * shared position elsewhere in the tree does, jump to that existing branch
     * instead of creating a duplicate variation.
     */
    _followTranspositionMove(from, to, promotion) {
        const doc = this.document;
        if (!doc?.chessData || !doc.currentNode) return false;
        const currentNode = doc.currentNode;
        const direct = (currentNode.children ?? []).find((child) =>
            sameMove(child.move, from, to, promotion),
        );
        if (direct) return false;
        const currentKey = positionKey(
            doc._getCurrentFen?.() ?? doc.game.fen(),
        );
        const stack = [doc.root];
        while (stack.length > 0) {
            const node = stack.pop();
            if (!node) continue;
            if (
                node !== currentNode &&
                node !== doc.root &&
                node.move?.after &&
                positionKey(node.move.after) === currentKey
            ) {
                const match = (node.children ?? []).find((child) =>
                    sameMove(child.move, from, to, promotion),
                );
                if (match) {
                    const chess = doc.chessData;
                    chess.clearSelection();
                    chess.currentNode = match;
                    chess.lastMove = match.move;
                    chess.animation = chess._buildMoveAnimation(
                        match.move,
                        true,
                    );
                    chess._playMoveSound?.(match.move);
                    // Keep the active child aligned on the destination path.
                    let cursor = match;
                    while (cursor?.parent) {
                        cursor.parent.activeChildIndex =
                            cursor.parent.children.indexOf(cursor);
                        cursor = cursor.parent;
                    }
                    chess.rebuildBoard();
                    return true;
                }
            }
            for (const child of node.children ?? []) stack.push(child);
        }
        return false;
    }

    dispatch(type, payload = {}) {
        if (type === Commands.FLIP_BOARD) {
            this.colorChoice = this.colorChoice === "w" ? "b" : "w";
            this.document.Orientation = this.colorChoice;
        }
        if (type === Commands.MOVE_PIECE) {
            if (
                this._followTranspositionMove(
                    payload.from,
                    payload.to,
                    payload.promotion,
                )
            ) {
                this.typedMoveError = null;
                this.emit();
                return;
            }
        }
        if (type === Commands.TYPED_MOVE) {
            const fen =
                this.document._getCurrentFen?.() ??
                this.document.game.fen();
            const result = parseTypedMove(fen, payload.move);
            if (!result.error && result.move) {
                if (
                    this._followTranspositionMove(
                        result.move.from,
                        result.move.to,
                        result.move.promotion,
                    )
                ) {
                    this.typedMoveError = null;
                    this.emit();
                    return;
                }
            }
        }
        if (type === Commands.SQUARE_CLICK) {
            const doc = this.document;
            const from = doc.selectedSquare;
            if (from && payload.square && from !== payload.square) {
                const targetPiece = doc.getPiece(payload.square);
                if (!(targetPiece && targetPiece.color === doc.game.turn())) {
                    if (
                        this._followTranspositionMove(from, payload.square)
                    ) {
                        this.typedMoveError = null;
                        this.emit();
                        return;
                    }
                }
            }
        }
        super.dispatch(type, payload);
    }

    getView() {
        const view = super.getView();
        return { ...view, colorChoice: this.colorChoice, isRepertoire: true };
    }
}

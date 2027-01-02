import { Chess } from "chess.js";
import { createNode } from "./Utils/NodeHelpers";
import { isCaptureMove, isMateMove, playMoveSound } from "./Utils/MoveSounds";
import { requestRustLegalMoves } from "../Engine/rustChess";

export default class ChessData {
    constructor(onChange = null) {
        this.game = new Chess();
        this.selectedSquare = null;
        this.legalMoves = [];
        this.root = createNode(null, null);
        this.startFen = null;
        this.lastMove = null;
        this.currentNode = this.root;
        this.animation = null;
        this._animationId = 0;
        this.treeVersion = 0;
        this._rustLegalCache = new Map();
        this._rustLegalPending = new Set();
        this._suppressSound = false;
        this.onChange = onChange;
    }

    _emit() {
        this._prefetchLegalMoves();
        if (this.onChange) this.onChange();
    }

    _bumpTreeVersion() {
        this.treeVersion++;
    }

    _prefetchLegalMoves() {
        if (typeof window === "undefined" || !window.__TAURI_INTERNALS__) {
            return;
        }
        const fen = this.game.fen();
        if (
            this._rustLegalCache.has(fen) ||
            this._rustLegalPending.has(fen)
        ) {
            return;
        }
        this._rustLegalPending.add(fen);
        requestRustLegalMoves(fen)
            .then((result) => {
                if (!result) return;
                if (this._rustLegalCache.size >= 160) {
                    const oldest = this._rustLegalCache.keys().next().value;
                    if (oldest !== undefined) {
                        this._rustLegalCache.delete(oldest);
                    }
                }
                this._rustLegalCache.set(fen, result);
            })
            .finally(() => {
                this._rustLegalPending.delete(fen);
            });
    }

    _cachedLegalMoves() {
        const cached = this._rustLegalCache.get(this.game.fen());
        return cached?.moves ?? null;
    }

    _playMoveSound(move) {
        if (!move || this._suppressSound) return;
        playMoveSound({
            capture: isCaptureMove(move),
            mate: isMateMove(move),
        });
    }

    _buildMoveAnimation(move, forward) {
        const moves = [
            {
                from: forward ? move.from : move.to,
                to: forward ? move.to : move.from,
                piece: forward ? (move.promotion ?? move.piece) : move.piece,
                color: move.color,
            },
        ];
        const flags = move.flags ?? "";
        if (flags.includes("k") || flags.includes("q")) {
            const rank = move.color === "w" ? "1" : "8";
            const kingSide = flags.includes("k");
            const rookFrom = `${kingSide ? "h" : "a"}${rank}`;
            const rookTo = `${kingSide ? "f" : "d"}${rank}`;
            moves.push({
                from: forward ? rookFrom : rookTo,
                to: forward ? rookTo : rookFrom,
                piece: "r",
                color: move.color,
            });
        }
        return { id: ++this._animationId, moves };
    }

    _setNavigationAnimation(fromNode, toNode) {
        if (toNode && toNode.parent === fromNode && toNode.move) {
            this.animation = this._buildMoveAnimation(toNode.move, true);
            this._playMoveSound(toNode.move);
        } else if (fromNode && fromNode.parent === toNode && fromNode.move) {
            this.animation = this._buildMoveAnimation(fromNode.move, false);
            this._playMoveSound(fromNode.move);
        } else {
            this.animation = null;
        }
    }

    resetTree() {
        this.root = createNode(null, null);
        this.currentNode = this.root;
        this.animation = null;
        this._bumpTreeVersion();
    }

    getPathFromRoot(node) {
        const path = [];
        let n = node;
        while (n && n.parent) {
            path.unshift(n);
            n = n.parent;
        }
        return path;
    }

    getCurrentPath() {
        return this.getPathFromRoot(this.currentNode);
    }

    cycleVariation(direction) {
        const parent = this.currentNode.parent;
        if (!parent || parent.children.length < 2) return;
        const idx = parent.children.indexOf(this.currentNode);
        let newIdx = idx + direction;
        if (newIdx < 0) newIdx = parent.children.length - 1;
        if (newIdx >= parent.children.length) newIdx = 0;
        const target = parent.children[newIdx];
        this.animation = null;
        this.currentNode = target;
        let n = target;
        while (n.parent) {
            n.parent.activeChildIndex = n.parent.children.indexOf(n);
            n = n.parent;
        }
        this.rebuildBoard();
    }

    deleteVariation(node) {
        const parent = node.parent;
        if (!parent) return;
        const idx = parent.children.indexOf(node);
        if (idx === -1) return;
        parent.children.splice(idx, 1);
        this._bumpTreeVersion();
        if (parent.activeChildIndex >= parent.children.length) {
            parent.activeChildIndex = Math.max(0, parent.children.length - 1);
        }
        let n = this.currentNode;
        let wasInsideDeleted = false;
        while (n) {
            if (n === node) {
                wasInsideDeleted = true;
                break;
            }
            n = n.parent;
        }
        if (wasInsideDeleted) {
            this.animation = null;
            this.currentNode = parent;
            this.rebuildBoard();
        } else {
            this._emit();
        }
    }

    promoteVariation(node) {
        if (!node?.parent) return;
        // Walk up through the selected move's own mainline within its branch
        // so promoting any move inside a variation promotes that whole branch
        // at the point where it diverges from its parent line.
        let branchRoot = node;
        while (
            branchRoot.parent &&
            branchRoot.parent.children[0] === branchRoot
        ) {
            branchRoot = branchRoot.parent;
        }
        const parent = branchRoot.parent;
        if (!parent) return;
        const idx = parent.children.indexOf(branchRoot);
        if (idx <= 0) return;
        parent.children.splice(idx, 1);
        parent.children.unshift(branchRoot);
        parent.activeChildIndex = 0;
        this._bumpTreeVersion();
        this._emit();
    }

    isMainlineNode(node) {
        let n = node;
        while (n.parent) {
            if (n.parent.children[0] !== n) return false;
            n = n.parent;
        }
        return true;
    }

    goToNode(node) {
        const previous = this.currentNode;
        this._setNavigationAnimation(previous, node);
        this.currentNode = node;
        let n = node;
        while (n.parent) {
            n.parent.activeChildIndex = n.parent.children.indexOf(n);
            n = n.parent;
        }
        this.rebuildBoard();
    }

    goToEnd() {
        let node = this.currentNode;
        while (node.children.length > 0) {
            node = node.children[node.activeChildIndex ?? 0];
        }
        this.animation = null;
        this.currentNode = node;
        this.rebuildBoard();
    }

    goToStart() {
        this.animation = null;
        this.currentNode = this.root;
        this.rebuildBoard();
    }

    movePiece(from, to, promotion) {
        const piece = this.getPiece(from);
        if (!piece) return null;
        const legal = this.getLegalMoves(from).map((m) => m.to);
        if (!legal.includes(to)) {
            this.clearSelection();
            this._emit();
            return null;
        }
        const move = { from, to };
        if (promotion) move.promotion = promotion;
        const result = this.game.move(move);
        if (!result) return null;
        let child = this.currentNode.children.find(
            (c) =>
                c.move.from === result.from &&
                c.move.to === result.to &&
                c.move.promotion === result.promotion,
        );
        if (!child) {
            child = createNode(result, this.currentNode);
            this.currentNode.children.push(child);
            this._bumpTreeVersion();
        }
        this.currentNode.activeChildIndex =
            this.currentNode.children.indexOf(child);
        this.currentNode = child;
        this.lastMove = result;
        this.animation = this._buildMoveAnimation(result, true);
        this.clearSelection();
        this._playMoveSound(result);
        this._emit();
        return result;
    }

    undo() {
        if (!this.currentNode.parent) return;
        const node = this.currentNode;
        const parent = node.parent;
        const idx = parent.children.indexOf(node);
        parent.children.splice(idx, 1);
        if (parent.activeChildIndex >= parent.children.length) {
            parent.activeChildIndex = Math.max(0, parent.children.length - 1);
        }
        this._setNavigationAnimation(node, parent);
        this.currentNode = parent;
        this.rebuildBoard();
    }

    handleSquareClick(square) {
        if (this.selectedSquare) {
            this.movePiece(this.selectedSquare, square);
        } else {
            this.selectSquare(square);
        }
    }

    clearSelection() {
        this.selectedSquare = null;
        this.legalMoves = [];
    }

    selectSquare(square) {
        const piece = this.getPiece(square);
        if (!piece) return;
        this.selectedSquare = square;
        this.legalMoves = this.getLegalMoves(square).map((m) => m.to);
        this._emit();
    }

    getCheckedKingSquare() {
        const cached = this._rustLegalCache.get(this.game.fen());
        if (cached) return cached.checkedKingSquare ?? null;
        if (!this.game.inCheck()) return null;
        const board = this.game.board();
        const color = this.game.turn();
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = board[y][x];
                if (piece && piece.type === "k" && piece.color === color) {
                    return "abcdefgh"[x] + (8 - y);
                }
            }
        }
        return null;
    }

    isSelected(square) {
        return this.selectedSquare === square;
    }
    getPiece(square) {
        return this.game.get(square);
    }
    getLegalMoves(square) {
        const cached = this._cachedLegalMoves();
        if (cached) {
            return cached.filter((move) => move.from === square);
        }
        return this.game.moves({ square, verbose: true });
    }
    isLegal(square) {
        return this.legalMoves.includes(square);
    }

    previousMove() {
        if (!this.currentNode.parent) return;
        const previous = this.currentNode;
        const target = previous.parent;
        this._setNavigationAnimation(previous, target);
        this.currentNode = target;
        this.rebuildBoard();
    }

    nextMove() {
        if (this.currentNode.children.length === 0) return;
        const idx = this.currentNode.activeChildIndex ?? 0;
        const previous = this.currentNode;
        const target = previous.children[idx];
        this._setNavigationAnimation(previous, target);
        this.currentNode = target;
        this.rebuildBoard();
    }

    rebuildBoard() {
        this.game = this.startFen ? new Chess(this.startFen) : new Chess();
        const path = this.getPathFromRoot(this.currentNode);
        for (const node of path) {
            this.game.move({
                from: node.move.from,
                to: node.move.to,
                promotion: node.move.promotion,
            });
        }
        this.lastMove = this.currentNode.move || null;
        this.clearSelection();
        this._emit();
    }
    addArrow(from, to, color = "G") {
        if (!this.currentNode.arrows) this.currentNode.arrows = [];
        const existing = this.currentNode.arrows.find(
            (a) => a.from === from && a.to === to,
        );
        if (existing) {
            existing.color = color;
        } else {
            this.currentNode.arrows.push({ from, to, color });
        }
        this._emit();
    }

    removeArrow(from, to) {
        if (!this.currentNode.arrows) return;
        const idx = this.currentNode.arrows.findIndex(
            (a) => a.from === from && a.to === to,
        );
        if (idx === -1) return;
        this.currentNode.arrows.splice(idx, 1);
        this._emit();
    }

    toggleArrow(from, to, color = "G") {
        if (!this.currentNode.arrows) this.currentNode.arrows = [];
        const existing = this.currentNode.arrows.find(
            (a) => a.from === from && a.to === to,
        );
        if (existing && existing.color === color) {
            this.removeArrow(from, to);
            return;
        }
        if (existing) {
            existing.color = color;
            this._emit();
            return;
        }
        this.currentNode.arrows.push({ from, to, color });
        this._emit();
    }

    clearArrows() {
        if (!this.currentNode.arrows || this.currentNode.arrows.length === 0) {
            return;
        }
        this.currentNode.arrows = [];
        this._emit();
    }

    toggleHighlight(square, color = "G") {
        if (!this.currentNode.highlights) this.currentNode.highlights = [];
        const existing = this.currentNode.highlights.find(
            (highlight) => highlight.square === square,
        );
        if (existing && existing.color === color) {
            this.currentNode.highlights = this.currentNode.highlights.filter(
                (highlight) => highlight.square !== square,
            );
            this._emit();
            return;
        }
        if (existing) {
            existing.color = color;
        } else {
            this.currentNode.highlights.push({ square, color });
        }
        this._emit();
    }

    removeHighlight(square) {
        if (!this.currentNode.highlights) return;
        const idx = this.currentNode.highlights.findIndex(
            (highlight) => highlight.square === square,
        );
        if (idx === -1) return;
        this.currentNode.highlights.splice(idx, 1);
        this._emit();
    }

    clearHighlights() {
        if (
            !this.currentNode.highlights ||
            this.currentNode.highlights.length === 0
        ) {
            return;
        }
        this.currentNode.highlights = [];
        this._emit();
    }
}

import { Chess } from "chess.js";
import StandardDocument from "./StandardDocument";
import {
    buildPositionGraph,
    positionKey,
} from "./Utils/PositionGraph";

export default class RepertoireTrainer extends StandardDocument {
    constructor(
        repertoireRoot,
        {
            userColor = "w",
            startNode = null,
            onChange = null,
            sourceTitle = "",
            shuffle = true,
            autoAdvance = true,
            transpositions = false,
        } = {},
    ) {
        super();
        if (onChange) this.listeners.add(onChange);

        this.repertoireRoot = repertoireRoot;
        this.trainStartNode = startNode ?? repertoireRoot;
        this.userColor = userColor;
        this.sourceTitle = sourceTitle;
        this.shuffle = shuffle;
        this.autoAdvance = autoAdvance;
        this.transpositions = !!transpositions;
        this._positionGraph = null;
        this._nodeById = null;

        this.status = "idle";
        this.hint = null;
        this.typedMoveError = null;
        this.computerAnimation = null;
        this.moveAnnouncement = null;
        this._announcementId = 0;
        this._animationId = 0;
        this.stats = {
            correct: 0,
            incorrect: 0,
            hints: 0,
            skipped: 0,
            linesCompleted: 0,
            totalLines: 0,
        };

        this.lines = [];
        this.currentLine = null;
        this.currentLineIndex = 0;
        this.lineMoveIndex = 0;
        this.answerNode = this.trainStartNode;

        this._advanceTimer = null;
        this._wrongMoveTimer = null;
    }

    startSession() {
        clearTimeout(this._advanceTimer);
        clearTimeout(this._wrongMoveTimer);
        this.lines = [];
        this._preparePositionGraph();
        if (this.transpositions) {
            this._collectTranspositionLines();
        } else {
            this._collectLines(this.trainStartNode, []);
        }
        this.stats = {
            correct: 0,
            incorrect: 0,
            hints: 0,
            skipped: 0,
            linesCompleted: 0,
            totalLines: this.lines.length,
        };
        if (this.shuffle) this._shuffle(this.lines);
        this.currentLineIndex = 0;
        this.currentLine = null;
        this.hint = null;
        this.typedMoveError = null;
        this.computerAnimation = null;
        this.status = "idle";
        this._startLine();
    }

    _preparePositionGraph() {
        this._positionGraph = null;
        this._nodeById = null;
        if (!this.transpositions) return;
        this._positionGraph = buildPositionGraph(this.repertoireRoot);
        this._nodeById = new Map();
        const visit = (node) => {
            if (!node) return;
            if (node.id != null) this._nodeById.set(node.id, node);
            for (const child of node.children ?? []) visit(child);
        };
        visit(this.repertoireRoot);
    }

    // Gets the lines from the repertoire tree
    _collectLines(node, path) {
        if (node.children.length === 0) {
            if (path.length > 0) this.lines.push(path);
            return;
        }
        for (const child of node.children) {
            this._collectLines(child, [...path, child]);
        }
    }

    // Walk the folded position graph so a transposition fans out into every
    // continuation reachable from that position. A position reached by two
    // move orders is visited along each path, so its continuations are
    // trained once per occurrence (twice as often for a two-way transposition).
    _collectTranspositionLines() {
        const graph = this._positionGraph;
        if (!graph) return;
        const startNode =
            graph.treeToNode.get(this.trainStartNode?.id) ?? graph.rootNode;
        if (!startNode) return;
        const walk = (graphNode, path, visited) => {
            const outgoing = graphNode.outgoing ?? [];
            if (outgoing.length === 0) {
                if (path.length > 0) this.lines.push(path);
                return;
            }
            for (const edge of outgoing) {
                if (visited.has(edge.to)) continue;
                const treeNode = (edge.treeNodeIds ?? [])
                    .map((id) => this._nodeById?.get(id))
                    .find(Boolean);
                if (!treeNode) continue;
                const next = graph.nodeByKey.get(edge.to);
                if (!next) continue;
                const nextVisited = new Set(visited);
                nextVisited.add(edge.to);
                walk(next, [...path, treeNode], nextVisited);
            }
        };
        walk(startNode, [], new Set([startNode.key]));
    }

    _shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
    }

    _startLine() {
        clearTimeout(this._advanceTimer);
        clearTimeout(this._wrongMoveTimer);
        this.hint = null;
        this.typedMoveError = null;
        this.computerAnimation = null;
        this.moveAnnouncement = null;

        if (this.currentLineIndex >= this.lines.length) {
            this.currentLine = null;
            this.status = "session-complete";
            this.notify();
            return;
        }

        this.currentLine = this.lines[this.currentLineIndex];
        this.lineMoveIndex = 0;

        this.chessData.resetTree();
        this.chessData.currentNode = this.chessData.root;
        this.answerNode = this.trainStartNode;

        this.chessData._suppressSound = true;
        try {
            for (const node of this._pathToStart()) {
                this._playAnswerMove(node);
            }
        } finally {
            this.chessData._suppressSound = false;
        }

        this.chessData.rebuildBoard();
        this._maybePlayOpponentMove();
    }

    _pathToStart() {
        const path = [];
        let n = this.trainStartNode;
        while (n && n.parent) {
            path.unshift(n);
            n = n.parent;
        }
        return path;
    }

    _playAnswerMove(node) {
        const { from, to, promotion } = node.move;
        return this.chessData.movePiece(from, to, promotion);
    }

    _announceMove(move) {
        if (!move?.san) return;
        this.moveAnnouncement = {
            id: ++this._announcementId,
            san: move.san,
            color: move.color ?? this.chessData.game.turn(),
        };
    }

    _buildComputerAnimation(move) {
        const id = ++this._animationId;
        const moves = [
            {
                from: move.from,
                to: move.to,
                piece: move.piece,
                color: move.color,
            },
        ];
        const flags = move.flags ?? "";
        if (flags.includes("k") || flags.includes("q")) {
            const rank = move.color === "w" ? "1" : "8";
            const kingSide = flags.includes("k");
            moves.push({
                from: `${kingSide ? "h" : "a"}${rank}`,
                to: `${kingSide ? "f" : "d"}${rank}`,
                piece: "r",
                color: move.color,
            });
        }
        return { id, moves };
    }

    isUserTurn() {
        if (this.userColor === "both") return true;
        return this.chessData.game.turn() === this.userColor;
    }

    _hasBranchingUserMove(expected) {
        const color = expected?.move?.color;
        const before = expected?.move?.before;
        if (this.transpositions && before && this._positionGraph) {
            const graphNode = this._positionGraph.nodeByKey.get(
                positionKey(before),
            );
            if (graphNode) {
                const branchingMoves = (graphNode.outgoing ?? []).filter(
                    (edge) => {
                        if (!color) return true;
                        const treeNode = (edge.treeNodeIds ?? [])
                            .map((id) => this._nodeById?.get(id))
                            .find(Boolean);
                        return (
                            !treeNode?.move?.color ||
                            treeNode.move.color === color
                        );
                    },
                );
                return branchingMoves.length > 1;
            }
        }
        const parent = expected?.parent ?? this.trainStartNode;
        if (!parent) return false;
        const branchingMoves = parent.children.filter(
            (child) =>
                !color || !child.move?.color || child.move.color === color,
        );
        return branchingMoves.length > 1;
    }

    _autoHintForExpected(expected) {
        if (!expected || !this._hasBranchingUserMove(expected)) {
            this.hint = null;
            return;
        }
        this.hint = {
            san: expected.move.san,
            from: expected.move.from,
            to: expected.move.to,
            auto: true,
        };
    }

    _maybePlayOpponentMove() {
        if (!this.currentLine || this.lineMoveIndex >= this.currentLine.length) {
            this._completeLine();
            return;
        }
        if (this.isUserTurn()) {
            const expected = this.currentLine[this.lineMoveIndex];
            this._autoHintForExpected(expected);
            this.status = "awaiting-user";
            this.notify();
            return;
        }
        const nextAnswer = this.currentLine[this.lineMoveIndex];
        this.computerAnimation = this._buildComputerAnimation(nextAnswer.move);
        const played = this._playAnswerMove(nextAnswer);
        if (!played) this.computerAnimation = null;
        if (played) this._announceMove(nextAnswer.move);
        this.answerNode = nextAnswer;
        this.lineMoveIndex++;
        this.notify();

        if (this.lineMoveIndex >= this.currentLine.length) {
            this._completeLine();
        } else {
            this._maybePlayOpponentMove();
        }
    }

    _completeLine() {
        this.stats.linesCompleted++;
        this.status = "line-complete";
        this.hint = null;
        this.notify();
        clearTimeout(this._advanceTimer);
        if (this.autoAdvance) this._scheduleAdvance();
    }

    _scheduleAdvance() {
        clearTimeout(this._advanceTimer);
        this._advanceTimer = setTimeout(() => {
            if (this.status === "line-complete") this.nextLine();
        }, 1200);
    }

    nextLine() {
        if (this.status !== "line-complete") return;
        clearTimeout(this._advanceTimer);
        this.currentLineIndex++;
        this._startLine();
    }

    setAutoAdvance(enabled) {
        this.autoAdvance = !!enabled;
        clearTimeout(this._advanceTimer);
        if (this.autoAdvance && this.status === "line-complete") {
            this._scheduleAdvance();
        }
        this.notify();
    }

    setShuffle(enabled) {
        this.shuffle = !!enabled;
        this.notify();
    }

    setTranspositions(enabled) {
        const next = !!enabled;
        if (this.transpositions === next) return;
        this.transpositions = next;
        this.startSession();
    }

    _parseTypedMove(input) {
        const raw = String(input ?? "").trim();
        if (!raw) return { error: "Enter a move, for example Nf3 or g1f3" };
        const cleaned = raw
            .replace(/^\s*\d+\.+\s*/, "")
            .replace(/[?!]+$/g, "")
            .trim();
        if (!cleaned) return { error: `Invalid move: ${raw}` };

        const probe = new Chess(this.chessData.game.fen());
        const tryMove = (candidate) => {
            try {
                return probe.move(candidate);
            } catch {
                return null;
            }
        };

        let normalized = cleaned;
        const castling = cleaned.match(/^(o-o(?:-o)?)([+#]?)$/i);
        if (castling) {
            normalized = castling[1].toUpperCase() + castling[2];
        }
        let parsed = tryMove(normalized);
        if (!parsed) {
            const coordinate = cleaned.match(
                /^([a-h][1-8])[-x]?([a-h][1-8])([qrbnQRBN])?$/,
            );
            if (coordinate) {
                parsed = tryMove({
                    from: coordinate[1],
                    to: coordinate[2],
                    promotion: coordinate[3]?.toLowerCase(),
                });
            }
        }
        if (!parsed && /^[a-z]/i.test(cleaned)) {
            parsed = tryMove(cleaned[0].toUpperCase() + cleaned.slice(1));
        }
        if (!parsed) return { error: `Illegal move: ${raw}` };
        return { move: parsed };
    }

    submitTypedMove(input) {
        if (this.status !== "awaiting-user" || !this.isUserTurn()) return false;
        const result = this._parseTypedMove(input);
        if (result.error) {
            this.typedMoveError = result.error;
            this.notify();
            return false;
        }
        this.typedMoveError = null;
        this.movePiece(result.move.from, result.move.to);
        return true;
    }

    requestHint() {
        if (this.status !== "awaiting-user" || !this.currentLine) return;
        const expected = this.currentLine[this.lineMoveIndex];
        if (!expected) return;
        if (!this.hint) this.stats.hints++;
        this.hint = {
            san: expected.move.san,
            from: expected.move.from,
            to: expected.move.to,
        };
        this.notify();
    }

    skipLine() {
        if (this.status === "session-complete" || !this.currentLine) return;
        clearTimeout(this._advanceTimer);
        clearTimeout(this._wrongMoveTimer);
        this.hint = null;
        this.typedMoveError = null;
        this.stats.skipped++;
        this.currentLineIndex++;
        this._startLine();
    }

    restartLine() {
        if (!this.currentLine) return;
        clearTimeout(this._advanceTimer);
        clearTimeout(this._wrongMoveTimer);
        this.hint = null;
        this.typedMoveError = null;
        this._startLine();
    }

    selectSquare(square) {
        if (this.status !== "awaiting-user" || !this.isUserTurn()) return;
        const piece = this.chessData.getPiece(square);
        if (!piece) return;
        if (piece.color !== this.chessData.game.turn()) return;
        if (this.userColor !== "both" && piece.color !== this.userColor) return;
        this.chessData.selectSquare(square);
    }

    movePiece(from, to) {
        if (this.status !== "awaiting-user") return;
        if (!this.isUserTurn()) return;
        if (
            this.userColor !== "both" &&
            this.chessData.game.turn() !== this.userColor
        ) {
            return;
        }
        this.typedMoveError = null;
        this.computerAnimation = null;

        const legal = this.chessData.getLegalMoves(from).map((m) => m.to);
        if (!legal.includes(to)) {
            this.chessData.clearSelection();
            this.notify();
            return;
        }

        const expected = this.currentLine[this.lineMoveIndex];
        const isCorrect =
            expected && expected.move.from === from && expected.move.to === to;

        if (!isCorrect) {
            this.stats.incorrect++;
            this.status = "wrong-move";
            this.chessData.clearSelection();
            this.notify();

            clearTimeout(this._wrongMoveTimer);
            this._wrongMoveTimer = setTimeout(() => {
                if (this.status === "wrong-move") {
                    this.status = "awaiting-user";
                    this.notify();
                }
            }, 600);
            return;
        }

        this.hint = null;
        this._playAnswerMove(expected);
        this._announceMove(expected.move);
        this.answerNode = expected;
        this.lineMoveIndex++;
        this.stats.correct++;
        this.status = "correct";
        this.notify();

        if (this.lineMoveIndex >= this.currentLine.length) {
            this._completeLine();
        } else {
            this._maybePlayOpponentMove();
        }
    }

    handleSquareClick(square) {
        if (this.status !== "awaiting-user") return;
        const selected = this.chessData.selectedSquare;
        if (!selected) {
            this.selectSquare(square);
            return;
        }
        if (selected === square) return;
        const piece = this.chessData.getPiece(square);
        if (piece && piece.color === this.chessData.game.turn()) {
            this.selectSquare(square);
            return;
        }
        this.movePiece(selected, square);
    }

    dispose() {
        clearTimeout(this._advanceTimer);
        clearTimeout(this._wrongMoveTimer);
        super.dispose();
    }
}

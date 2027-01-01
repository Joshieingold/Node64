import { computeMaterial } from "../../Documents/Utils/Material";
import { classificationLabel } from "../../Documents/Utils/AnnotationHelpers";

/**
 * Pure, serializable view-model builders. UI components receive these plain
 * objects instead of document or chess.js instances.
 */

export function createBoardView(doc, extra = {}) {
    const rows = doc.game.board();
    const squares = [];
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const piece = rows[y][x];
            squares.push(
                piece
                    ? {
                          square: "abcdefgh"[x] + (8 - y),
                          type: piece.type,
                          color: piece.color,
                      }
                    : null,
            );
        }
    }
    const currentNode = doc.currentNode;
    const manualAnnotation =
        currentNode?.move && currentNode.userClassification
            ? {
                  from: currentNode.move.from,
                  to: currentNode.move.to,
                  classification: currentNode.userClassification,
                  classificationLabel: classificationLabel(
                      currentNode.userClassification,
                  ),
              }
            : null;
    return {
        squares,
        turn: doc.game.turn(),
        lastMove: doc.lastMove ? { ...doc.lastMove } : null,
        moveAnnotation: manualAnnotation,
        selectedSquare: doc.selectedSquare,
        legalMoves: [...doc.legalMoves],
        checkedKingSquare: doc.getCheckedKingSquare(),
        arrows: (doc.currentNode.arrows ?? []).map((a) => ({ ...a })),
        highlights: (doc.currentNode.highlights ?? []).map((h) => ({
            ...h,
        })),
        material: computeMaterial(squares),
        ...extra,
    };
}

function notationMove(node, currentNodeId, ply) {
    return {
        id: node.id,
        san: node.move.san,
        ply,
        active: node.id === currentNodeId,
        annotation: node.userAnnotation ?? "",
        classification: node.userClassification ?? null,
        variations: node.children
            .slice(1)
            .map((variation) => notationMove(variation, currentNodeId, ply + 1)),
        next: node.children[0]
            ? notationMove(node.children[0], currentNodeId, ply + 1)
            : null,
    };
}

/**
 * Board view for blindfold story mode. Unless verification is enabled the
 * squares array contains only null entries, so no piece locations reach the
 * UI at all.
 */
export function createStoryBoardView(doc, extra = {}) {
    const visible = doc.getVisibleBoard();
    return {
        squares: visible.squares,
        turn: visible.turn,
        lastMove: null,
        moveAnnotation: null,
        selectedSquare: null,
        legalMoves: [],
        checkedKingSquare: null,
        arrows: [],
        highlights: doc.getBoardHighlights(),
        material: computeMaterial(visible.squares),
        ...extra,
    };
}

export function createNotationView(root, currentNodeId) {
    const rows = [];
    let node = root.children[0] || null;
    while (node) {
        const white = node;
        const black = node.children[0] || null;
        rows.push({
            number: rows.length + 1,
            white: notationMove(white, currentNodeId, rows.length * 2 + 1),
            black: black
                ? notationMove(black, currentNodeId, rows.length * 2 + 2)
                : null,
        });
        node = black ? black.children[0] || null : null;
    }
    return { rows };
}

export function snapshotRepertoireTree(node, parentId = null) {
    return {
        id: node.id,
        parentId,
        move: node.move ? { ...node.move } : null,
        annotation: node.userAnnotation ?? "",
        classification: node.userClassification ?? null,
        children: node.children.map((child) =>
            snapshotRepertoireTree(child, node.id),
        ),
    };
}

export function createRepertoireView(rootSnapshot, currentNodeId) {
    return {
        root: rootSnapshot,
        selectedNodeId: currentNodeId,
    };
}

export function createEngineView(engine) {
    if (!engine) return null;
    return engine.getView();
}

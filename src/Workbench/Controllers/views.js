import { computeMaterial } from "../../Documents/Utils/Material";
import { classificationLabel } from "../../Documents/Utils/AnnotationHelpers";
import { CLASSIFICATION_META } from "../../Engine/analysis";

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
    const reviewByNodeId = new Map(
        (doc.reviewData?.moves ?? []).map((move) => [move.nodeId, move]),
    );
    const reviewMove = currentNode?.move
        ? reviewByNodeId.get(currentNode.id)
        : null;
    const effectiveClassification = currentNode?.move
        ? currentNode.userClassification ??
          reviewMove?.classification ??
          null
        : null;
    const manualAnnotation =
        currentNode?.move && effectiveClassification
            ? {
                  from: currentNode.move.from,
                  to: currentNode.move.to,
                  classification: effectiveClassification,
                  classificationLabel: classificationLabel(
                      effectiveClassification,
                  ),
              }
            : null;
    const baseArrows = (doc.currentNode.arrows ?? []).map((a) => ({
        ...a,
    }));
    if (
        !currentNode?.userClassification &&
        reviewMove &&
        !reviewMove.isBest &&
        reviewMove.bestMoveUci &&
        reviewMove.bestMoveUci.length >= 4
    ) {
        const from = reviewMove.bestMoveUci.slice(0, 2);
        const to = reviewMove.bestMoveUci.slice(2, 4);
        if (
            !baseArrows.some(
                (arrow) => arrow.from === from && arrow.to === to,
            )
        ) {
            baseArrows.push({ from, to, color: "G" });
        }
    }
    return {
        squares,
        turn: doc.game.turn(),
        lastMove: doc.lastMove ? { ...doc.lastMove } : null,
        moveAnnotation: manualAnnotation,
        selectedSquare: doc.selectedSquare,
        legalMoves: [...doc.legalMoves],
        checkedKingSquare: doc.getCheckedKingSquare(),
        arrows: baseArrows,
        highlights: (doc.currentNode.highlights ?? []).map((h) => ({
            ...h,
        })),
        material: computeMaterial(squares),
        ...extra,
    };
}

function notationMove(node, currentNodeId, ply, reviewByNodeId) {
    const reviewMove = reviewByNodeId?.get(node.id) ?? null;
    const reviewLabel = reviewMove?.classification
        ? CLASSIFICATION_META[reviewMove.classification]?.label ?? null
        : null;
    return {
        id: node.id,
        san: node.move.san,
        ply,
        active: node.id === currentNodeId,
        annotation:
            node.userAnnotation ??
            (reviewLabel ? `${reviewLabel}.` : ""),
        classification:
            node.userClassification ?? reviewMove?.classification ?? null,
        reviewClassification: reviewMove?.classification ?? null,
        hasReview: !!reviewMove,
        variations: node.children
            .slice(1)
            .map((variation) =>
                notationMove(variation, currentNodeId, ply + 1, reviewByNodeId),
            ),
        next: node.children[0]
            ? notationMove(
                  node.children[0],
                  currentNodeId,
                  ply + 1,
                  reviewByNodeId,
              )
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

export function createNotationView(root, currentNodeId, reviewMoves = []) {
    const reviewByNodeId = new Map(
        (reviewMoves ?? []).map((move) => [move.nodeId, move]),
    );
    const rows = [];
    let node = root.children[0] || null;
    while (node) {
        const white = node;
        const black = node.children[0] || null;
        rows.push({
            number: rows.length + 1,
            white: notationMove(
                white,
                currentNodeId,
                rows.length * 2 + 1,
                reviewByNodeId,
            ),
            black: black
                ? notationMove(
                      black,
                      currentNodeId,
                      rows.length * 2 + 2,
                      reviewByNodeId,
                  )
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

/**
 * Position-keyed graph helpers for repertoire trees.
 *
 * A repertoire is stored as a move tree, so the same position reached by two
 * different move orders appears as two separate tree nodes. This module folds
 * those nodes together into a graph keyed by the FEN without move counters,
 * matching the transposition detection used by the Rust prototype.
 */

export const STANDARD_START_FEN =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Position identity: the FEN without halfmove clock and fullmove number. */
export function positionKey(fen) {
    const source = fen && fen.trim() ? fen : STANDARD_START_FEN;
    return source.trim().split(/\s+/).slice(0, 4).join(" ");
}

/** Format a SAN sequence as numbered PGN moves, e.g. "1. d4 Nf6 2. c4 e6". */
export function formatMoveList(sans) {
    if (!sans || sans.length === 0) return "Starting position";
    return sans
        .map((san, index) =>
            index % 2 === 0 ? `${index / 2 + 1}. ${san}` : san,
        )
        .join(" ");
}

/**
 * Fold a repertoire tree into a position graph.
 *
 * Every graph node has:
 *   key, fen, treeNode (first tree instance), instances, incoming, outgoing
 *   depth, shortestPath, numberedPath, isTransposition
 * An edge has:
 *   id, from (position key), to (position key), san, treeNodeIds
 */
export function buildPositionGraph(root) {
    const nodes = [];
    const nodeByKey = new Map();
    const edges = [];
    const treeToNode = new Map();

    const makeNode = (key, fen, treeNode) => {
        const node = {
            id: nodes.length,
            key,
            fen,
            treeNode,
            instances: [],
            incoming: [],
            outgoing: [],
            depth: 0,
            shortestPath: [],
            numberedPath: "Starting position",
            isTransposition: false,
        };
        nodes.push(node);
        nodeByKey.set(key, node);
        return node;
    };

    const rootFen = root?.move?.after ?? root?.move?.before ?? STANDARD_START_FEN;
    const rootKey = positionKey(rootFen);
    const rootNode = makeNode(rootKey, rootFen, root);
    rootNode.instances.push({ node: root, edge: null });
    if (root?.id != null) treeToNode.set(root.id, rootNode);

    const walk = (treeNode, graphNode) => {
        for (const child of treeNode.children ?? []) {
            const childFen =
                child.move?.after ?? child.move?.before ?? graphNode.fen;
            const key = positionKey(childFen);
            let target = nodeByKey.get(key);
            if (!target) {
                target = makeNode(key, childFen, child);
            }

            const san = child.move?.san ?? "";
            let edge = graphNode.outgoing.find(
                (candidate) =>
                    candidate.to === target.key && candidate.san === san,
            );
            if (!edge) {
                edge = {
                    id: edges.length,
                    from: graphNode.key,
                    to: target.key,
                    san,
                    treeNodeIds: [],
                };
                graphNode.outgoing.push(edge);
                target.incoming.push(edge);
                edges.push(edge);
            }
            if (child.id != null) {
                edge.treeNodeIds.push(child.id);
                treeToNode.set(child.id, target);
            }
            target.instances.push({ node: child, edge });
            walk(child, target);
        }
    };

    if (root) walk(root, rootNode);

    // Breadth-first discovery gives each position its shortest distance from
    // the root as well as the spanning tree used for column layout.
    const depth = new Map([[rootNode.key, 0]]);
    const previous = new Map();
    const layoutChildren = new Map();
    const queue = [rootNode];
    while (queue.length > 0) {
        const current = queue.shift();
        for (const edge of current.outgoing) {
            const next = nodeByKey.get(edge.to);
            if (!next || depth.has(next.key)) continue;
            depth.set(next.key, depth.get(current.key) + 1);
            previous.set(next.key, { edge, from: current });
            const children = layoutChildren.get(current.key) ?? [];
            children.push(next);
            layoutChildren.set(current.key, children);
            queue.push(next);
        }
    }

    for (const node of nodes) {
        if (!depth.has(node.key)) depth.set(node.key, 0);
        node.depth = depth.get(node.key);
        node.isTransposition = node.incoming.length > 1;

        const sans = [];
        const seen = new Set();
        let key = node.key;
        while (previous.has(key) && !seen.has(key)) {
            seen.add(key);
            const step = previous.get(key);
            sans.unshift(step.edge.san);
            key = step.from.key;
        }
        node.shortestPath = sans;
        node.numberedPath = formatMoveList(sans);
    }

    const transpositions = nodes
        .filter((node) => node.isTransposition)
        .sort((a, b) => a.depth - b.depth || a.id - b.id);

    return {
        nodes,
        edges,
        rootNode,
        nodeByKey,
        layoutChildren,
        treeToNode,
        transpositions,
    };
}

/** Horizontal column for every graph node using the Rust web export layout. */
export function layoutPositionGraph(graph) {
    const { nodes, rootNode, layoutChildren } = graph;
    const columns = new Map();
    let nextColumn = 0;

    const stack = [[rootNode, false]];
    while (stack.length > 0) {
        const [node, done] = stack.pop();
        const children = layoutChildren.get(node.key) ?? [];
        if (children.length === 0) {
            columns.set(node.key, nextColumn);
            nextColumn += 1;
        } else if (done) {
            const first = columns.get(children[0].key);
            const last = columns.get(children[children.length - 1].key);
            columns.set(node.key, (first + last) / 2);
        } else {
            stack.push([node, true]);
            for (let index = children.length - 1; index >= 0; index--) {
                stack.push([children[index], false]);
            }
        }
    }

    for (const node of nodes) {
        if (!columns.has(node.key)) {
            columns.set(node.key, nextColumn);
            nextColumn += 1;
        }
    }
    return columns;
}

import {
    memo,
    useRef,
    useMemo,
    useCallback,
    useState,
    useEffect,
} from "react";
import "./RepertoireGraph.css";
import ContextMenu from "../../ReusableComponents/ContextMenu";
import {
    buildPositionGraph,
    formatMoveList,
    layoutPositionGraph,
} from "../../Documents/Utils/PositionGraph";
import { ANNOTATION_SYMBOLS } from "../../Documents/Utils/AnnotationHelpers";

const COLUMN_WIDTH = 60;
const ROW_HEIGHT = 78;
const PADDING_X = 40;
const NODE_R = 18;
const MINIMUM_ZOOM = 0.25;
const MAXIMUM_ZOOM = 2.5;
const DEFAULT_ZOOM = 1;

const getLabel = (node) => node.move?.san ?? node.id;

function indexTree(root) {
    const byId = new Map();
    const stack = [root];
    while (stack.length > 0) {
        const node = stack.pop();
        byId.set(node.id, node);
        for (const child of node.children ?? []) stack.push(child);
    }
    return byId;
}

function RepertoireGraph({
    repertoire,
    onSelectNode,
    onDeleteVariation,
    onPromoteVariation,
    onTrainFromNode,
    onPlayLine,
    onRequestAnnotation,
    onSetAnnotation,
}) {
    const [contextMenu, setContextMenu] = useState(null);

    const handleContextMenu = (e, nodeId) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
    };
    const closeContextMenu = () => setContextMenu(null);

    const nodeData = repertoire.root;
    const selectedNodeId = repertoire.selectedNodeId;

    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

    const { graph, positions, width } = useMemo(() => {
        const positionGraph = buildPositionGraph(nodeData);
        const columns = layoutPositionGraph(positionGraph);
        const byKey = new Map();
        for (const node of positionGraph.nodes) {
            byKey.set(node.key, {
                x: columns.get(node.key) * COLUMN_WIDTH,
                y: node.depth * ROW_HEIGHT,
            });
        }
        const maxX = Math.max(0, ...positionGraph.nodes.map((n) => byKey.get(n.key).x));
        return {
            graph: positionGraph,
            positions: byKey,
            width: maxX + PADDING_X * 2,
        };
    }, [nodeData]);

    const nodesById = useMemo(() => indexTree(nodeData), [nodeData]);

    const selectedGraphNode = useMemo(
        () => graph.treeToNode.get(selectedNodeId) ?? graph.rootNode,
        [graph, selectedNodeId],
    );
    const selectedKey = selectedGraphNode.key;

    const selectedPathSans = useMemo(() => {
        const sans = [];
        let id = selectedNodeId;
        const seen = new Set();
        while (nodesById.has(id) && id !== nodeData.id && !seen.has(id)) {
            seen.add(id);
            const node = nodesById.get(id);
            if (node.move?.san) sans.unshift(node.move.san);
            id = node.parentId;
        }
        return sans;
    }, [nodesById, selectedNodeId, nodeData.id]);

    const { activeEdgeIds, activeNodeKeys } = useMemo(() => {
        const pathIds = new Set();
        let id = selectedNodeId;
        const guard = new Set();
        while (nodesById.has(id) && !guard.has(id)) {
            guard.add(id);
            pathIds.add(id);
            id = nodesById.get(id).parentId;
        }
        const edgeIds = new Set();
        for (const edge of graph.edges) {
            if (edge.treeNodeIds.some((treeId) => pathIds.has(treeId))) {
                edgeIds.add(edge.id);
            }
        }
        const nodeKeys = new Set();
        for (const treeId of pathIds) {
            const graphNode = graph.treeToNode.get(treeId);
            if (graphNode) nodeKeys.add(graphNode.key);
        }
        return { activeEdgeIds: edgeIds, activeNodeKeys: nodeKeys };
    }, [graph, nodesById, selectedNodeId]);

    const waysIn = useMemo(() => {
        return selectedGraphNode.incoming.map((edge) => {
            const parent = graph.nodeByKey.get(edge.from);
            const sans = [...(parent?.shortestPath ?? []), edge.san];
            return {
                edge,
                label: formatMoveList(sans),
                treeNodeId: edge.treeNodeIds[0] ?? null,
            };
        });
    }, [graph, selectedGraphNode]);

    const positionedEdges = useMemo(
        () =>
            graph.edges
                .map((edge) => ({
                    edge,
                    from: positions.get(edge.from),
                    to: positions.get(edge.to),
                }))
                .filter((item) => item.from && item.to)
                .sort((a, b) => {
                    const at = graph.nodeByKey.get(a.edge.to)?.isTransposition ? 1 : 0;
                    const bt = graph.nodeByKey.get(b.edge.to)?.isTransposition ? 1 : 0;
                    return at - bt;
                }),
        [graph, positions],
    );

    const [currentZoom, setCurrentZoom] = useState(DEFAULT_ZOOM);
    const [panPosition, setPanPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragRef = useRef(null);
    const containerRef = useRef(null);

    const zoomRef = useRef(currentZoom);
    zoomRef.current = currentZoom;

    const centerOnNode = useCallback((nodeX, nodeY, layoutWidth) => {
        const container = containerRef.current;
        if (!container) return;
        const { clientWidth, clientHeight } = container;
        if (clientWidth === 0 || clientHeight === 0) return;
        const zoom = zoomRef.current;
        const localX = nodeX + (-layoutWidth / 2 + PADDING_X);
        const localY = nodeY;
        setPanPosition({
            x: clientWidth / 2 - 180 - zoom * localX,
            y: clientHeight / 2 - 20 - zoom * localY,
        });
    }, []);

    useEffect(() => {
        const entry = positions.get(selectedKey);
        if (entry) centerOnNode(entry.x, entry.y, width);
    }, [selectedKey, positions, width, centerOnNode]);

    // A graph tab may be selected while hidden; recentre once it becomes visible.
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        let wasHidden = container.clientWidth === 0;
        const observer = new ResizeObserver(() => {
            const hidden = container.clientWidth === 0 || container.clientHeight === 0;
            if (wasHidden && !hidden) {
                const entry = positions.get(selectedKey);
                if (entry) centerOnNode(entry.x, entry.y, width);
            }
            wasHidden = hidden;
        });
        observer.observe(container);
        return () => observer.disconnect();
    }, [selectedKey, positions, width, centerOnNode]);

    const zoomBy = useCallback((zoomFactor) => {
        setCurrentZoom((z) => clamp(z * zoomFactor, MINIMUM_ZOOM, MAXIMUM_ZOOM));
    }, []);

    const resetView = useCallback(() => {
        setCurrentZoom(DEFAULT_ZOOM);
        const entry = positions.get(selectedKey);
        if (entry) {
            centerOnNode(entry.x, entry.y, width);
        } else {
            setPanPosition({ x: 0, y: 0 });
        }
    }, [positions, selectedKey, width, centerOnNode]);

    const onWheelScroll = useCallback(
        (e) => {
            e.preventDefault();
            zoomBy(e.deltaY < 0 ? 1.08 : 1 / 1.08);
        },
        [zoomBy],
    );

    const onPointerDown = useCallback(
        (e) => {
            dragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                panX: panPosition.x,
                panY: panPosition.y,
            };
            setIsDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
        },
        [panPosition],
    );
    const onPointerMove = useCallback((e) => {
        if (!dragRef.current) return;
        setPanPosition({
            x: dragRef.current.panX + (e.clientX - dragRef.current.startX),
            y: dragRef.current.panY + (e.clientY - dragRef.current.startY),
        });
    }, []);
    const onPointerUp = useCallback(() => {
        dragRef.current = null;
        setIsDragging(false);
    }, []);

    const contextNodeId = contextMenu?.nodeId ?? null;
    const contextTreeId =
        contextNodeId != null
            ? graph.treeToNode.get(contextNodeId)?.treeNode.id ?? contextNodeId
            : null;
    const contextTreeNode =
        contextTreeId != null
            ? nodesById.get(contextTreeId) ?? null
            : null;
    const contextHasAnnotation = !!(
        contextTreeNode?.annotation || contextTreeNode?.classification
    );
    const openAnnotationEditor = (nodeId) => {
        if (!onRequestAnnotation && !onSetAnnotation) return;
        const treeNode = nodesById.get(nodeId);
        const payload = {
            nodeId,
            san: treeNode?.move?.san ?? "",
            annotation: treeNode?.annotation ?? "",
            classification: treeNode?.classification ?? "",
        };
        if (onRequestAnnotation) {
            onRequestAnnotation(payload);
        } else {
            onSetAnnotation?.(
                payload.nodeId,
                payload.annotation,
                payload.classification || null,
            );
        }
    };

    return (
        <div className="node-graph">
            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    onClose={closeContextMenu}
                    items={[
                        ...((onRequestAnnotation || onSetAnnotation) &&
                        contextTreeNode?.move
                            ? [
                                  {
                                      label: "Annotate move…",
                                      onClick: () =>
                                          openAnnotationEditor(contextTreeId),
                                  },
                                  ...(contextHasAnnotation && onSetAnnotation
                                      ? [
                                            {
                                                label: "Delete annotation",
                                                onClick: () =>
                                                    onSetAnnotation(
                                                        contextTreeId,
                                                        "",
                                                        null,
                                                    ),
                                            },
                                        ]
                                      : []),
                                  { divider: true },
                              ]
                            : []),
                        ...(onTrainFromNode
                            ? [
                                  {
                                      label: "Train from here",
                                      onClick: () =>
                                          onTrainFromNode(contextTreeId),
                                  },
                              ]
                            : []),
                        ...(onPlayLine
                            ? [
                                  {
                                      label: "Play line vs Stockfish",
                                      onClick: () =>
                                          onPlayLine(contextTreeId),
                                  },
                              ]
                            : []),
                        ...((onTrainFromNode || onPlayLine)
                            ? [{ divider: true }]
                            : []),
                        {
                            label: "Delete from here",
                            onClick: () =>
                                onDeleteVariation(contextTreeId),
                        },
                        {
                            label: "Promote Variation",
                            onClick: () =>
                                onPromoteVariation(contextTreeId),
                        },
                    ]}
                />
            )}
            <div className="control-container">
                <div className="graph-stats">
                    <span>{graph.nodes.length} positions</span>
                    <span
                        className={
                            graph.transpositions.length > 0
                                ? "transposition-count has-transpositions"
                                : "transposition-count"
                        }
                    >
                        {graph.transpositions.length} transpositions
                    </span>
                </div>
                <div className="zoom-controls-container">
                    <div className="zoom-btn" onClick={() => zoomBy(1 / 1.25)}>
                        -
                    </div>
                    <div className="zoom-btn" onClick={resetView}>
                        {`${Math.round(currentZoom * 100)}%`}
                    </div>
                    <div className="zoom-btn" onClick={() => zoomBy(1.25)}>
                        +
                    </div>
                </div>
            </div>
            <div
                ref={containerRef}
                onWheel={onWheelScroll}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerLeave={onPointerUp}
                className={`graph-content${isDragging ? " dragging" : ""}`}
            >
                <svg width="100%" height="100%">
                    <g
                        style={{
                            transition: isDragging
                                ? "none"
                                : "transform 0.25s ease",
                        }}
                        transform={`translate(${panPosition.x + 180}, ${panPosition.y + 20}) scale(${currentZoom})`}
                    >
                        <g transform={`translate(${-width / 2 + PADDING_X}, 0)`}>
                            {positionedEdges.map(({ edge, from, to }) => {
                                const target = graph.nodeByKey.get(edge.to);
                                const onPath = activeEdgeIds.has(edge.id);
                                const midY = (from.y + to.y) / 2;
                                const classes = [
                                    "edge",
                                    onPath ? "edge-active" : "",
                                    target?.isTransposition
                                        ? "edge-transposition"
                                        : "",
                                ]
                                    .filter(Boolean)
                                    .join(" ");
                                return (
                                    <g key={edge.id}>
                                        <path
                                            d={`M ${from.x} ${from.y} C ${from.x} ${midY}, ${to.x} ${midY}, ${to.x} ${to.y}`}
                                            className={classes}
                                            strokeWidth={onPath ? 2.5 : 1.5}
                                        />
                                        {target?.isTransposition && (
                                            <text
                                                className="edge-label"
                                                x={(from.x + to.x) / 2}
                                                y={midY - 7}
                                                textAnchor="middle"
                                            >
                                                {edge.san}
                                            </text>
                                        )}
                                    </g>
                                );
                            })}
                            {graph.nodes.map((graphNode) => {
                                const position = positions.get(graphNode.key);
                                if (!position) return null;
                                const { x, y } = position;
                                const treeNode = graphNode.treeNode;
                                const isRoot = graphNode.key === graph.rootNode.key;
                                const isSelected = graphNode.key === selectedKey;
                                const onPath = activeNodeKeys.has(graphNode.key);
                                const isBranch = graphNode.outgoing.length > 1;
                                const moveColor = treeNode.move?.color;
                                const nodeClass = [
                                    "node",
                                    isRoot
                                        ? "root"
                                        : onPath
                                          ? "on-path"
                                          : isBranch
                                            ? "branch"
                                            : "default",
                                    graphNode.isTransposition
                                        ? "transposition"
                                        : null,
                                    isSelected ? "selected" : null,
                                    !isRoot && moveColor === "w"
                                        ? "white-move"
                                        : null,
                                    !isRoot && moveColor === "b"
                                        ? "black-move"
                                        : null,
                                ]
                                    .filter(Boolean)
                                    .join(" ");
                                const label = isRoot
                                    ? "Start"
                                    : graphNode.isTransposition
                                      ? "T"
                                      : getLabel(treeNode);
                                const annotationSymbol = treeNode.classification
                                    ? ANNOTATION_SYMBOLS[treeNode.classification] ?? "●"
                                    : null;
                                const tooltip = `${graphNode.numberedPath}\n${graphNode.fen}${
                                    graphNode.isTransposition
                                        ? `\n${graphNode.incoming.length} ways in`
                                        : ""
                                }${
                                    treeNode.classification
                                        ? `\n${treeNode.classification} ${annotationSymbol ?? ""}`
                                        : ""
                                }${treeNode.annotation ? `\n${treeNode.annotation}` : ""}`;
                                return (
                                    <g
                                        className={nodeClass}
                                        key={graphNode.key}
                                        transform={`translate(${x}, ${y})`}
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onContextMenu={(e) =>
                                            handleContextMenu(e, treeNode.id)
                                        }
                                        onClick={() => onSelectNode(treeNode.id)}
                                    >
                                        <title>{tooltip}</title>
                                        <circle r={NODE_R} strokeWidth={2} />
                                        <text
                                            textAnchor="middle"
                                            dy="0.32em"
                                            fontSize={isRoot ? 9 : 11}
                                            fontWeight={isSelected ? 700 : 500}
                                        >
                                            {label}
                                        </text>
                                        {annotationSymbol && (
                                            <g
                                                className={`node-annotation-badge ${treeNode.classification}`}
                                                transform={`translate(${NODE_R * 0.78}, ${-NODE_R * 0.78})`}
                                            >
                                                <circle r={8} />
                                                <text
                                                    textAnchor="middle"
                                                    dy="0.34em"
                                                    fontSize={8}
                                                    fontWeight={700}
                                                >
                                                    {annotationSymbol}
                                                </text>
                                            </g>
                                        )}
                                    </g>
                                );
                            })}
                        </g>
                    </g>
                </svg>
            </div>
            <div className="node-details">
                <div className="node-details-path">
                    {selectedPathSans.length === 0
                        ? "Starting Position"
                        : formatMoveList(selectedPathSans)}
                </div>
                <span className="fen-span">{selectedGraphNode.fen}</span>
                {(selectedGraphNode.treeNode?.classification ||
                    selectedGraphNode.treeNode?.annotation) && (
                    <div className="node-annotation-detail">
                        {selectedGraphNode.treeNode.classification && (
                            <span
                                className={`classification-badge ${
                                    selectedGraphNode.treeNode.classification
                                }`}
                            >
                                {selectedGraphNode.treeNode.classification}
                                {ANNOTATION_SYMBOLS[
                                    selectedGraphNode.treeNode.classification
                                ]
                                    ? ` ${
                                          ANNOTATION_SYMBOLS[
                                              selectedGraphNode.treeNode
                                                  .classification
                                          ]
                                      }`
                                    : ""}
                            </span>
                        )}
                        {selectedGraphNode.treeNode.annotation && (
                            <span className="node-annotation-text">
                                {selectedGraphNode.treeNode.annotation}
                            </span>
                        )}
                    </div>
                )}
                {selectedGraphNode.isTransposition && (
                    <div className="transposition-details">
                        <span className="transposition-badge">
                            {selectedGraphNode.incoming.length} ways reach this
                            position
                        </span>
                        <div className="way-list">
                            {waysIn.map((way, index) => (
                                <button
                                    key={index}
                                    type="button"
                                    className="way-link"
                                    title="Show this line"
                                    disabled={way.treeNodeId == null}
                                    onClick={() =>
                                        way.treeNodeId != null &&
                                        onSelectNode(way.treeNodeId)
                                    }
                                >
                                    {way.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default memo(RepertoireGraph);

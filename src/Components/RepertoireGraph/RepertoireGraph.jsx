import { useRef, useMemo, useCallback, useState, useEffect } from "react";
import "./RepertoireGraph.css";
import ContextMenu from "../../ReusableComponents/ContextMenu";

const COLUMN_WIDTH = 64;
const PADDING_X = 40;
const getLabel = (node) => node.move?.san ?? node.id;
const getFen = (node) =>
    node.move?.after ?? node.move?.before ?? "(starting position)";

export default function RepertoireGraph({
    repertoire,
    onSelectNode,
    onDeleteVariation,
    onPromoteVariation,
}) {
    const [contextMenu, setContextMenu] = useState(null);

    const handleContextMenu = (e, nodeId) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
    };
    const closeContextMenu = () => setContextMenu(null);

    const nodeData = repertoire.root;
    const selectedNodeId = repertoire.selectedNodeId;
    const NODE_R = 18;
    const MINIMUM_ZOOM = 0.35;
    const MAXIMUM_ZOOM = 2.5;
    const DEFAULT_ZOOM = (MAXIMUM_ZOOM + MINIMUM_ZOOM) / 2;
    const clamp = (vertical, low, high) =>
        Math.min(high, Math.max(low, vertical));

    const { nodes, edges, width } = useMemo(
        () => GetNodeLayout(nodeData),
        [nodeData],
    );
    const nodesById = useMemo(
        () => new Map(nodes.map((n) => [n.node.id, n])),
        [nodes],
    );
    const selected = nodesById.get(selectedNodeId)?.node ?? nodeData;

    const [currentZoom, setCurrentZoom] = useState(DEFAULT_ZOOM);
    const [panPosition, setPanPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragRef = useRef(null);
    const containerRef = useRef(null);

    const zoomRef = useRef(currentZoom);
    zoomRef.current = currentZoom;

    const getSelectedChain = useMemo(
        () => new Set(GetAncestorChain(nodesById, selectedNodeId)),
        [nodesById, selectedNodeId],
    );

    const centerOnNode = useCallback((nodeX, nodeY, layoutWidth) => {
        const container = containerRef.current;
        if (!container) return;
        const { clientWidth, clientHeight } = container;
        const zoom = zoomRef.current;
        const localX = nodeX + (-layoutWidth / 2 + PADDING_X);
        const localY = nodeY;
        setPanPosition({
            x: clientWidth / 2 - 180 - zoom * localX,
            y: clientHeight / 2 - 20 - zoom * localY,
        });
    }, []);

    useEffect(() => {
        const entry = nodesById.get(selectedNodeId);
        if (entry) centerOnNode(entry.x, entry.y, width);
    }, [selectedNodeId, nodesById, width, centerOnNode]);

    const zoomBy = useCallback((zoomFactor) => {
        setCurrentZoom((z) =>
            clamp(z * zoomFactor, MINIMUM_ZOOM, MAXIMUM_ZOOM),
        );
    }, []);

    const resetView = useCallback(() => {
        setCurrentZoom(DEFAULT_ZOOM);
        const entry = nodesById.get(selectedNodeId);
        if (entry) {
            centerOnNode(entry.x, entry.y, width);
        } else {
            setPanPosition({ x: 0, y: 0 });
        }
    }, [nodesById, selectedNodeId, width, centerOnNode]);

    const onWheelScroll = useCallback((e) => {
        e.preventDefault();
        zoomBy(e.deltaY < 0 ? 1.08 : 1 / 1.08);
    }, [zoomBy]);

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

    return (
        <div className="node-graph">
            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    onClose={closeContextMenu}
                    items={[
                        {
                            label: "Delete from here",
                            onClick: () => onDeleteVariation(contextMenu.nodeId),
                        },
                        {
                            label: "Promote Variation",
                            onClick: () => onPromoteVariation(contextMenu.nodeId),
                        },
                    ]}
                />
            )}
            <div className="control-container">
                <h3>Moves: {nodes.length}</h3>
                <h3>Lines: {(width / COLUMN_WIDTH).toFixed(0)}</h3>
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
                        <g
                            transform={`translate(${-width / 2 + PADDING_X}, 0)`}
                        >
                            {edges.map((obj, id) => {
                                const onPath =
                                    getSelectedChain.has(obj.from.node.id) &&
                                    getSelectedChain.has(obj.to.node.id);
                                const midY = (obj.from.y + obj.to.y) / 2;
                                return (
                                    <path
                                        key={id}
                                        d={`M ${obj.from.x} ${obj.from.y} C ${obj.from.x} ${midY}, ${obj.to.x} ${midY}, ${obj.to.x} ${obj.to.y}`}
                                        className={
                                            onPath ? "edge edge-active" : "edge"
                                        }
                                        strokeWidth={onPath ? 2.5 : 1.5}
                                    />
                                );
                            })}
                            {nodes.map(({ node, x, y }) => {
                                const isRoot = node.id === nodeData.id;
                                const isSelected = node.id === selectedNodeId;
                                const onPath = getSelectedChain.has(node.id);
                                const isBranch =
                                    node.children && node.children.length > 1;
                                const moveColor = node.move?.color;
                                const nodeClass = [
                                    "node",
                                    isRoot
                                        ? "root"
                                        : onPath
                                          ? "on-path"
                                          : isBranch
                                            ? "branch"
                                            : "default",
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
                                return (
                                    <g
                                        className={nodeClass}
                                        key={node.id}
                                        transform={`translate(${x}, ${y})`}
                                        onPointerDown={(e) =>
                                            e.stopPropagation()
                                        }
                                        onContextMenu={(e) =>
                                            handleContextMenu(e, node.id)
                                        }
                                        onClick={() => onSelectNode(node.id)}
                                    >
                                        <circle r={NODE_R} strokeWidth={2} />
                                        <text
                                            textAnchor="middle"
                                            dy="0.32em"
                                            fontSize={isRoot ? 9 : 11}
                                            fontWeight={isSelected ? 700 : 500}
                                        >
                                            {isRoot ? "Start" : getLabel(node)}
                                        </text>
                                    </g>
                                );
                            })}
                        </g>
                    </g>
                </svg>
            </div>
            <div className="node-details">
                <span>
                    {selectedNodeId === nodeData.id
                        ? "Starting Position"
                        : getLabel(selected)}
                </span>
                <span className="fen-span">{getFen(selected)}</span>
            </div>
        </div>
    );
}

function GetNodeLayout(nodeData) {
    const ROW_HEIGHT = 76;
    const nodes = [];
    const edges = [];
    let leafCursor = 0;

    function visitNode(node, depth, parent) {
        let x;
        if (!node.children || node.children.length === 0) {
            x = leafCursor * COLUMN_WIDTH;
            leafCursor++;
        } else {
            const nextXs = node.children.map((curNode) =>
                visitNode(curNode, depth + 1, node),
            );
            x = (Math.min(...nextXs) + Math.max(...nextXs)) / 2;
        }
        const y = depth * ROW_HEIGHT;
        const newNode = {
            node,
            x,
            y,
            depth,
            parentId: parent ? parent.id : null,
        };
        nodes.push(newNode);
        if (parent) edges.push({ from: parent.id, to: node.id });
        return x;
    }

    visitNode(nodeData, 0, null);
    const positioned = new Map(nodes.map((n) => [n.node.id, n]));
    const edgePaths = edges.map((e) => ({
        ...e,
        from: positioned.get(e.from),
        to: positioned.get(e.to),
    }));
    const maxX = Math.max(...nodes.map((n) => n.x));
    const maxY = Math.max(...nodes.map((n) => n.y));
    return {
        nodes,
        edges: edgePaths,
        width: maxX + PADDING_X * 2,
        height: maxY,
    };
}

function GetAncestorChain(nodesById, id) {
    const chain = [];
    let current = id;
    while (current != null) {
        const entry = nodesById.get(current);
        if (!entry) break;
        chain.push(current);
        current = entry.node.parentId;
    }
    return chain;
}

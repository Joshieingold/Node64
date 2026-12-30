import { useEffect, useId, useMemo, useRef, useState } from "react";
import "./EvaluationGraph.css";
import {
    CLASSIFICATION_META,
    formatScore,
    scoreToWinPercent,
} from "../../Engine/analysis";

const PADDING = { left: 10, right: 10, top: 12, bottom: 18 };
const GRAPH_HEIGHT = 146;
const DEFAULT_WIN = 50;

function winPercentFromScore(score) {
    if (!score) return DEFAULT_WIN;
    return scoreToWinPercent(score);
}

function markerTone(classification) {
    if (
        classification === "brilliant" ||
        classification === "inaccuracy" ||
        classification === "miss" ||
        classification === "mistake" ||
        classification === "blunder"
    ) {
        return classification;
    }
    return null;
}

export default function EvaluationGraph({
    moves = [],
    currentNodeId,
    onSelectMove,
}) {
    const containerRef = useRef(null);
    const clipId = useId().replace(/:/g, "");
    const [width, setWidth] = useState(600);
    const [hoverIndex, setHoverIndex] = useState(null);

    useEffect(() => {
        const element = containerRef.current;
        if (!element) return;
        const updateWidth = () => {
            const measured = Math.round(element.getBoundingClientRect().width);
            if (measured > 0) setWidth(Math.max(240, measured));
        };
        updateWidth();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(updateWidth);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const points = useMemo(() => {
        if (moves.length === 0) return [];
        const initialEval = moves[0]?.evalBeforeMover ?? null;
        const list = [
            {
                index: 0,
                nodeId: null,
                move: null,
                eval: initialEval,
                evalText: formatScore(initialEval),
                win: winPercentFromScore(initialEval),
            },
        ];
        for (const move of moves) {
            const evalWhite = move.evalWhite ?? null;
            list.push({
                index: move.ply,
                nodeId: move.nodeId,
                move,
                eval: evalWhite,
                evalText: move.evalWhiteText ?? formatScore(evalWhite),
                win: winPercentFromScore(evalWhite),
            });
        }
        return list;
    }, [moves]);

    if (moves.length === 0) return null;

    const innerWidth = Math.max(1, width - PADDING.left - PADDING.right);
    const innerHeight = GRAPH_HEIGHT - PADDING.top - PADDING.bottom;
    const maxIndex = Math.max(1, points.length - 1);
    const xFor = (index) =>
        PADDING.left + (index / maxIndex) * innerWidth;
    const yFor = (win) =>
        PADDING.top + (1 - Math.min(100, Math.max(0, win)) / 100) * innerHeight;
    const coords = points.map((point, index) => ({
        ...point,
        x: xFor(index),
        y: yFor(point.win),
    }));
    const linePath = coords
        .map(
            (point, index) =>
                `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
        )
        .join(" ");
    const midY = PADDING.top + innerHeight / 2;
    const baselineY = midY.toFixed(1);
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`;
    const activeIndex = points.findIndex(
        (point) => point.nodeId && point.nodeId === currentNodeId,
    );
    const activePoint = activeIndex >= 0 ? coords[activeIndex] : null;

    const pickIndex = (event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const relativeX =
            ((event.clientX - rect.left) / Math.max(1, rect.width)) * width;
        const ratio = (relativeX - PADDING.left) / innerWidth;
        return Math.max(
            0,
            Math.min(points.length - 1, Math.round(ratio * maxIndex)),
        );
    };

    const hoveredPoint =
        hoverIndex !== null && hoverIndex >= 0 && hoverIndex < coords.length
            ? coords[hoverIndex]
            : null;
    const tooltipLeft = hoveredPoint
        ? Math.min(width - 92, Math.max(92, hoveredPoint.x))
        : 0;
    const moveCount = Math.ceil((moves[moves.length - 1]?.ply ?? 0) / 2);

    return (
        <div className="eval-graph" ref={containerRef}>
            <div className="eval-graph-header">
                <span className="eval-graph-title">Evaluation graph</span>
            </div>
            <div className="eval-graph-canvas">
                {hoveredPoint && (
                    <div
                        className="eval-graph-tooltip"
                        style={{ left: `${tooltipLeft}px` }}
                    >
                        {hoveredPoint.move ? (
                            <>
                                <strong>
                                    {Math.ceil(hoveredPoint.move.ply / 2)}
                                    {hoveredPoint.move.color === "w"
                                        ? "."
                                        : "..."}{" "}
                                    {hoveredPoint.move.san}
                                </strong>
                                <span>{hoveredPoint.evalText}</span>
                                {CLASSIFICATION_META[
                                    hoveredPoint.move.classification
                                ] && (
                                    <span
                                        className={`eval-graph-tooltip-tone ${hoveredPoint.move.classification}`}
                                    >
                                        {
                                            CLASSIFICATION_META[
                                                hoveredPoint.move
                                                    .classification
                                            ].label
                                        }
                                    </span>
                                )}
                            </>
                        ) : (
                            <>
                                <strong>Starting position</strong>
                                <span>{hoveredPoint.evalText}</span>
                            </>
                        )}
                    </div>
                )}
                <svg
                    className="eval-graph-svg"
                    width={width}
                    height={GRAPH_HEIGHT}
                    viewBox={`0 0 ${width} ${GRAPH_HEIGHT}`}
                    role="img"
                    aria-label="Game evaluation graph"
                    onMouseMove={(event) => setHoverIndex(pickIndex(event))}
                    onMouseLeave={() => setHoverIndex(null)}
                    onClick={(event) => {
                        const index = pickIndex(event);
                        const point = coords[index];
                        if (point?.nodeId && onSelectMove) {
                            onSelectMove(point.nodeId);
                        }
                    }}
                >
                    <defs>
                        <clipPath id={`${clipId}-white`}>
                            <rect
                                x={0}
                                y={0}
                                width={width}
                                height={midY}
                            />
                        </clipPath>
                        <clipPath id={`${clipId}-black`}>
                            <rect
                                x={0}
                                y={midY}
                                width={width}
                                height={GRAPH_HEIGHT - midY}
                            />
                        </clipPath>
                    </defs>
                    <rect
                        className="eval-graph-bg"
                        x={0}
                        y={0}
                        width={width}
                        height={GRAPH_HEIGHT}
                    />
                    {[0.25, 0.75].map((fraction) => (
                        <line
                            key={fraction}
                            className="eval-graph-gridline"
                            x1={PADDING.left}
                            x2={width - PADDING.right}
                            y1={PADDING.top + innerHeight * fraction}
                            y2={PADDING.top + innerHeight * fraction}
                        />
                    ))}
                    <path
                        className="eval-graph-area white"
                        d={areaPath}
                        clipPath={`url(#${clipId}-white)`}
                    />
                    <path
                        className="eval-graph-area black"
                        d={areaPath}
                        clipPath={`url(#${clipId}-black)`}
                    />
                    <line
                        className="eval-graph-midline"
                        x1={PADDING.left}
                        x2={width - PADDING.right}
                        y1={midY}
                        y2={midY}
                    />
                    <path className="eval-graph-line" d={linePath} />
                    {coords.slice(1).map((point) => {
                        const tone = markerTone(point.move?.classification);
                        if (!tone) return null;
                        return (
                            <circle
                                key={`marker-${point.index}`}
                                className={`eval-graph-marker ${tone}`}
                                cx={point.x}
                                cy={point.y}
                                r={tone === "brilliant" ? 4.5 : 3.5}
                            />
                        );
                    })}
                    {activePoint && (
                        <>
                            <line
                                className="eval-graph-cursor"
                                x1={activePoint.x}
                                x2={activePoint.x}
                                y1={PADDING.top}
                                y2={PADDING.top + innerHeight}
                            />
                            <circle
                                className="eval-graph-active"
                                cx={activePoint.x}
                                cy={activePoint.y}
                                r={5}
                            />
                        </>
                    )}
                    {hoveredPoint && (
                        <circle
                            className="eval-graph-hover"
                            cx={hoveredPoint.x}
                            cy={hoveredPoint.y}
                            r={4}
                        />
                    )}
                    <text
                        className="eval-graph-axis-label"
                        x={PADDING.left}
                        y={GRAPH_HEIGHT - 4}
                    >
                        1
                    </text>
                    <text
                        className="eval-graph-axis-label"
                        x={width - PADDING.right}
                        y={GRAPH_HEIGHT - 4}
                        textAnchor="end"
                    >
                        {moveCount}
                    </text>
                    <text
                        className="eval-graph-axis-side"
                        x={PADDING.left}
                        y={PADDING.top + 3}
                    >
                        +
                    </text>
                    <text
                        className="eval-graph-axis-side zero"
                        x={PADDING.left}
                        y={midY + 3}
                    >
                        0
                    </text>
                    <text
                        className="eval-graph-axis-side"
                        x={PADDING.left}
                        y={PADDING.top + innerHeight}
                    >
                        −
                    </text>
                </svg>
            </div>
        </div>
    );
}

import "./Notation.css";
import ContextMenu from "../../ReusableComponents/ContextMenu";
import { memo, useEffect, useRef, useState } from "react";
import { CLASSIFICATION_META } from "../../Engine/analysis";
import { ANNOTATION_SYMBOLS } from "../../Documents/Utils/AnnotationHelpers";

function MoveBadge({ classification, annotation }) {
    if (!classification && !annotation) return null;
    const meta = classification ? CLASSIFICATION_META[classification] : null;
    return (
        <span
            className={`notation-badge ${classification ?? "note"}`}
            title={
                [meta?.label, annotation].filter(Boolean).join(" — ") ||
                undefined
            }
        >
            {classification ? ANNOTATION_SYMBOLS[classification] ?? "●" : "●"}
        </span>
    );
}

function Notation({
    notation,
    onSelectNode,
    onDeleteVariation,
    onPromoteVariation,
    onTrainFromNode,
    onPlayLine,
    onSetAnnotation,
    onRequestAnnotation,
}) {
    const [contextMenu, setContextMenu] = useState(null);
    const containerRef = useRef(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const active = container.querySelector(
            ".notation-move.active, .notation-var-move.active",
        );
        if (!active) return;
        const containerRect = container.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        const margin = 8;
        if (activeRect.top < containerRect.top) {
            container.scrollTop -= containerRect.top - activeRect.top + margin;
        } else if (activeRect.bottom > containerRect.bottom) {
            container.scrollTop +=
                activeRect.bottom - containerRect.bottom + margin;
        }
        if (activeRect.left < containerRect.left) {
            container.scrollLeft -=
                containerRect.left - activeRect.left + margin;
        } else if (activeRect.right > containerRect.right) {
            container.scrollLeft +=
                activeRect.right - containerRect.right + margin;
        }
    }, [notation]);

    const handleContextMenu = (e, nodeId) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
    };
    const closeContextMenu = () => setContextMenu(null);

    const findMove = (nodeId) => {
        let found = null;
        const walk = (move) => {
            if (!move || found) return;
            if (move.id === nodeId) {
                found = move;
                return;
            }
            for (const variation of move.variations ?? []) walk(variation);
            walk(move.next);
        };
        for (const row of notation.rows) {
            walk(row.white);
            walk(row.black);
            if (found) break;
        }
        return found;
    };

    const contextNode = contextMenu ? findMove(contextMenu.nodeId) : null;
    const hasAnnotation = !!(
        contextNode?.annotation || contextNode?.classification
    );

    const openAnnotationEditor = (nodeId) => {
        if (!onRequestAnnotation && !onSetAnnotation) return;
        const found = findMove(nodeId);
        const payload = {
            nodeId,
            san: found?.san ?? "",
            annotation: found?.annotation ?? "",
            classification: found?.classification ?? "",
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
        <div className="notation" ref={containerRef}>
            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    onClose={closeContextMenu}
                    items={[
                        ...(onRequestAnnotation || onSetAnnotation
                            ? [
                                  {
                                      label: "Annotate move…",
                                      onClick: () =>
                                          openAnnotationEditor(
                                              contextMenu.nodeId,
                                          ),
                                  },
                                  ...(hasAnnotation && onSetAnnotation
                                      ? [
                                            {
                                                label: "Delete annotation",
                                                onClick: () =>
                                                    onSetAnnotation(
                                                        contextMenu.nodeId,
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
                                          onTrainFromNode(contextMenu.nodeId),
                                  },
                              ]
                            : []),
                        ...(onPlayLine
                            ? [
                                  {
                                      label: "Play line vs Stockfish",
                                      onClick: () =>
                                          onPlayLine(contextMenu.nodeId),
                                  },
                              ]
                            : []),
                        ...((onTrainFromNode || onPlayLine)
                            ? [{ divider: true }]
                            : []),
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
            {notation.rows.map((row) => (
                <div key={row.number} className="notation-row-block">
                    <div className="notation-row">
                        <span className="notation-number">{row.number}.</span>
                        <span
                            className={
                                row.white.active
                                    ? "notation-move active"
                                    : "notation-move"
                            }
                            onClick={() => onSelectNode(row.white.id)}
                            onContextMenu={(e) =>
                                handleContextMenu(e, row.white.id)
                            }
                            title={row.white.annotation || undefined}
                        >
                            {row.white.san}
                            <MoveBadge
                                classification={row.white.classification}
                                annotation={row.white.annotation}
                            />
                        </span>
                        <span
                            className={
                                row.black?.active
                                    ? "notation-move active"
                                    : "notation-move"
                            }
                            onClick={() => row.black && onSelectNode(row.black.id)}
                            onContextMenu={(e) =>
                                row.black && handleContextMenu(e, row.black.id)
                            }
                            title={row.black?.annotation || undefined}
                        >
                            {row.black?.san}
                            <MoveBadge
                                classification={row.black?.classification}
                                annotation={row.black?.annotation}
                            />
                        </span>
                    </div>
                    {(row.white.annotation || row.black?.annotation) && (
                        <div className="notation-annotation-lines">
                            {row.white.annotation && (
                                <div>
                                    <strong>
                                        {row.number}. {row.white.san}:
                                    </strong>{" "}
                                    {row.white.annotation}
                                </div>
                            )}
                            {row.black?.annotation && (
                                <div>
                                    <strong>
                                        {row.number}... {row.black.san}:
                                    </strong>{" "}
                                    {row.black.annotation}
                                </div>
                            )}
                        </div>
                    )}
                    {row.white.variations.map((variation) => (
                        <div
                            key={`var-${variation.id}`}
                            className="notation-variation"
                        >
                            (
                            <VariationLine
                                node={variation}
                                onContextMenu={handleContextMenu}
                                onMoveClick={onSelectNode}
                            />
                            )
                        </div>
                    ))}
                    {row.black?.variations.map((variation) => (
                        <div
                            key={`var-${variation.id}`}
                            className="notation-variation"
                        >
                            (
                            <VariationLine
                                node={variation}
                                onMoveClick={onSelectNode}
                                onContextMenu={handleContextMenu}
                            />
                            )
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}

function VariationLine({ node, onMoveClick, onContextMenu }) {
    const elements = [];
    let current = node;
    let first = true;

    while (current) {
        const {
            id,
            ply,
            san,
            active,
            variations,
            next,
            annotation,
            classification,
        } = current;
        const moveNumber = Math.ceil(ply / 2);
        const isWhite = ply % 2 === 1;
        const showNumber = isWhite || first;

        elements.push(
            <span key={id}>
                {showNumber && (
                    <span className="notation-var-number">
                        {moveNumber}
                        {isWhite ? "." : "..."}{" "}
                    </span>
                )}
                <span
                    className={
                        active
                            ? "notation-var-move active"
                            : "notation-var-move"
                    }
                    onClick={() => onMoveClick(id)}
                    onContextMenu={(e) => onContextMenu(e, id)}
                >
                    {san}
                    <MoveBadge
                        classification={classification}
                        annotation={annotation}
                    />{" "}
                </span>
            </span>,
        );

        for (const variation of variations) {
            elements.push(
                <div
                    key={`var-${variation.id}`}
                    className="notation-variation nested"
                >
                    (
                    <VariationLine
                        node={variation}
                        onMoveClick={onMoveClick}
                        onContextMenu={onContextMenu}
                    />
                    )
                </div>,
            );
        }

        current = next;
        first = false;
    }

    return <>{elements}</>;
}

export default memo(Notation);

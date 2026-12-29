import "./Notation.css";
import ContextMenu from "../../ReusableComponents/ContextMenu";
import { useEffect, useRef, useState } from "react";

export default function Notation({
    notation,
    onSelectNode,
    onDeleteVariation,
    onPromoteVariation,
    onTrainFromNode,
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

    return (
        <div className="notation" ref={containerRef}>
            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    onClose={closeContextMenu}
                    items={[
                        ...(onTrainFromNode
                            ? [
                                  {
                                      label: "Train from here",
                                      onClick: () =>
                                          onTrainFromNode(contextMenu.nodeId),
                                  },
                                  { divider: true },
                              ]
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
                        >
                            {row.white.san}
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
                        >
                            {row.black?.san}
                        </span>
                    </div>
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
        const { id, ply, san, active, variations, next } = current;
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
                    {san}{" "}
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

import "./Notation.css";
import ContextMenu from "../../ReusableComponents/ContextMenu";
import { useState } from "react";

export default function Notation({
    notation,
    onSelectNode,
    onDeleteVariation,
    onPromoteVariation,
    onTrainFromNode,
}) {
    const [contextMenu, setContextMenu] = useState(null);

    const handleContextMenu = (e, nodeId) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
    };
    const closeContextMenu = () => setContextMenu(null);

    return (
        <div className="notation">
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
        const moveNumber = Math.ceil(current.ply / 2);
        const isWhite = current.ply % 2 === 1;
        const showNumber = isWhite || first;

        elements.push(
            <span key={current.id}>
                {showNumber && (
                    <span className="notation-var-number">
                        {moveNumber}
                        {isWhite ? "." : "..."}{" "}
                    </span>
                )}
                <span
                    className={
                        current.active
                            ? "notation-var-move active"
                            : "notation-var-move"
                    }
                    onClick={() => onMoveClick(current.id)}
                    onContextMenu={(e) => onContextMenu(e, current.id)}
                >
                    {current.san}{" "}
                </span>
            </span>,
        );

        for (const variation of current.variations) {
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

        current = current.next;
        first = false;
    }

    return <>{elements}</>;
}

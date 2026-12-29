import { useMemo, useState } from "react";
import "./RepertoireGraph.css";
import {
    buildPositionGraph,
    formatMoveList,
} from "../../Documents/Utils/PositionGraph";

export default function TranspositionsPanel({ repertoire, onSelectNode }) {
    const [query, setQuery] = useState("");
    const root = repertoire.root;
    const selectedNodeId = repertoire.selectedNodeId;

    const graph = useMemo(() => buildPositionGraph(root), [root]);

    const rows = useMemo(() => {
        return graph.transpositions.map((node) => {
            const ways = node.incoming.map((edge) => {
                const parent = graph.nodeByKey.get(edge.from);
                return formatMoveList([...(parent?.shortestPath ?? []), edge.san]);
            });
            return { node, ways };
        });
    }, [graph]);

    const selectedKey = graph.treeToNode.get(selectedNodeId)?.key ?? null;
    const term = query.trim().toLowerCase();

    const visible = useMemo(() => {
        if (!term) return rows;
        return rows.filter(({ node, ways }) => {
            const haystack = [node.numberedPath, ...ways].join(" ").toLowerCase();
            return haystack.includes(term);
        });
    }, [rows, term]);

    return (
        <div className="transpositions-panel">
            <div className="transpositions-panel-header">
                <span>
                    {rows.length} transposition{rows.length === 1 ? "" : "s"}
                </span>
                <span>ways into a position</span>
            </div>
            <input
                type="text"
                placeholder="Search moves, e.g. d4 Nf6 c4"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
            />
            <div className="transpositions-list">
                {rows.length === 0 && (
                    <div className="transpositions-empty">
                        No transpositions found. Positions reached by more
                        than one move order will appear here.
                    </div>
                )}
                {rows.length > 0 && visible.length === 0 && (
                    <div className="transpositions-empty">
                        No transpositions match this search.
                    </div>
                )}
                {visible.map(({ node, ways }) => (
                    <div
                        key={node.key}
                        className={`transposition-row${selectedKey === node.key ? " selected" : ""}`}
                        onClick={() => onSelectNode(node.treeNode.id)}
                        title={node.fen}
                    >
                        <div className="transposition-row-top">
                            <span className="transposition-row-path">
                                {node.numberedPath}
                            </span>
                            <span className="transposition-row-badge">
                                {node.incoming.length} ways in
                            </span>
                        </div>
                        <div className="transposition-row-ways">
                            {ways.join("  /  ")}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

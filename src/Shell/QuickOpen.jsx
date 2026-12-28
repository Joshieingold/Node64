import { useEffect, useMemo, useRef, useState } from "react";
import { backend } from "../Workbench/Services/backend";

function flattenFiles(node, acc = []) {
    if (!node) return acc;
    if (node.isDirectory) {
        for (const child of node.children) flattenFiles(child, acc);
    } else {
        acc.push(node);
    }
    return acc;
}

export default function QuickOpen({ state, workbench }) {
    const [query, setQuery] = useState("");
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [files, setFiles] = useState([]);
    const inputRef = useRef(null);

    useEffect(() => {
        let active = true;
        if (!state.workspaceRoot) return;
        backend
            .listDirectory(state.workspaceRoot)
            .then((tree) => {
                if (active) setFiles(flattenFiles(tree));
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [state.workspaceRoot, state.explorerRevision]);

    useEffect(() => {
        inputRef.current?.focus();
        setQuery("");
        setSelectedIndex(0);
    }, []);

    const matches = useMemo(() => {
        const term = query.trim().toLowerCase();
        if (!term) return files.slice(0, 30);
        return files.filter((f) => f.name.toLowerCase().includes(term)).slice(0, 30);
    }, [files, query]);

    const open = (file) => {
        if (!file) return;
        workbench.setQuickOpen(false);
        workbench.openFile(file.path);
    };

    return (
        <div className="quick-open-overlay" onClick={() => workbench.setQuickOpen(false)}>
            <div className="quick-open" onClick={(e) => e.stopPropagation()}>
                <input
                    ref={inputRef}
                    type="text"
                    placeholder="Type a file name to open (Ctrl+P)"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setSelectedIndex(0);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setSelectedIndex((i) => Math.min(i + 1, matches.length - 1));
                        } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setSelectedIndex((i) => Math.max(i - 1, 0));
                        } else if (e.key === "Enter") {
                            e.preventDefault();
                            open(matches[selectedIndex]);
                        } else if (e.key === "Escape") {
                            workbench.setQuickOpen(false);
                        }
                    }}
                />
                <div className="quick-open-list">
                    {matches.length === 0 && (
                        <div className="quick-open-empty">No matching files</div>
                    )}
                    {matches.map((file, i) => (
                        <div
                            key={file.path}
                            className={`quick-open-row ${i === selectedIndex ? "active" : ""}`}
                            onMouseEnter={() => setSelectedIndex(i)}
                            onClick={() => open(file)}
                        >
                            <span className="quick-open-name">{file.name}</span>
                            <span className="quick-open-path">
                                {file.path.replace(state.workspaceRoot, "").replace(/^\//, "")}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

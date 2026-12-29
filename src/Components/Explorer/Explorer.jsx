import { useCallback, useEffect, useMemo, useState } from "react";
import "./Explorer.css";
import { backend } from "../../Workbench/Services/backend";
import ContextMenu from "../../ReusableComponents/ContextMenu";

const ICONS = {
    pgn: "♟",
    rpgn: "❖",
    dbpgn: "▤",
};

function fileIcon(name) {
    const ext = (name.split(".").pop() || "").toLowerCase();
    return ICONS[ext] ?? "◇";
}

function filterTree(node, term) {
    if (!node.isDirectory) {
        return node.name.toLowerCase().includes(term) ? node : null;
    }
    const children = node.children
        .map((child) => filterTree(child, term))
        .filter(Boolean);
    if (children.length > 0) return { ...node, children };
    return node.name.toLowerCase().includes(term) ? { ...node, children: [] } : null;
}

function collectFilePaths(node, acc = []) {
    if (!node) return acc;
    if (node.isDirectory) {
        for (const child of node.children) collectFilePaths(child, acc);
    } else {
        acc.push(node);
    }
    return acc;
}

function classifyName(raw) {
    const trimmed = raw.trim();
    const ext = trimmed.includes(".") ? trimmed.split(".").pop().toLowerCase() : "";
    const fileType =
        ext === "rpgn" ? "Repertoire" : ext === "dbpgn" ? "Database" : "Analysis";
    const name =
        ext === "pgn" || ext === "rpgn" || ext === "dbpgn"
            ? trimmed.slice(0, -(ext.length + 1))
            : trimmed;
    return { name, fileType };
}

export default function Explorer({
    workbench,
    workspaceRoot = workbench.workspaceRoot,
    revision = 0,
    searchQuery = "",
}) {
    const [directoryTree, setDirectoryTree] = useState(null);
    const [expanded, setExpanded] = useState(() => new Set());
    const [contextMenu, setContextMenu] = useState(null);
    const [renamingPath, setRenamingPath] = useState(null);
    const [renameValue, setRenameValue] = useState("");
    const [creating, setCreating] = useState(null); // { destination, isDirectory }
    const [createValue, setCreateValue] = useState("");

    const reload = useCallback(async () => {
        if (!workspaceRoot) return;
        try {
            const tree = await backend.listDirectory(workspaceRoot);
            setDirectoryTree(tree);
            setExpanded((prev) => (prev.has(tree.path) ? prev : new Set([...prev, tree.path])));
        } catch (err) {
            workbench.setStatus(`Cannot list workspace: ${err.message ?? err}`, true);
        }
    }, [workbench, workspaceRoot]);

    useEffect(() => {
        reload();
    }, [reload, revision]);

    const term = searchQuery.trim().toLowerCase();
    const visibleTree = useMemo(() => {
        if (!directoryTree) return null;
        return term ? filterTree(directoryTree, term) : directoryTree;
    }, [directoryTree, term]);

    const allFiles = useMemo(
        () => collectFilePaths(directoryTree),
        [directoryTree],
    );

    const toggleFolder = (path) => {
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path);
            else next.add(path);
            return next;
        });
    };

    const startCreate = (destination, isDirectory = false) => {
        const root = workbench.workspaceRoot.replace(/\/$/, "");
        if (destination.startsWith(root)) {
            const relative = destination.slice(root.length).replace(/^\//, "");
            const parts = relative.split("/").filter(Boolean);
            setExpanded((prev) => {
                const next = new Set(prev);
                let current = root;
                for (const part of parts) {
                    current += "/" + part;
                    next.add(current);
                }
                return next;
            });
        }
        setCreating({ destination, isDirectory });
        setCreateValue("");
    };

    const submitCreate = async () => {
        const state = creating;
        const value = createValue.trim();
        setCreating(null);
        setCreateValue("");
        if (!state || !value) return;
        if (state.isDirectory) {
            await workbench.createDirectory(state.destination, value);
        } else {
            const { name, fileType } = classifyName(value);
            if (!name) return;
            await workbench.createFile(state.destination, name, fileType);
        }
    };

    const submitRename = async (item) => {
        const trimmed = renameValue.trim();
        setRenamingPath(null);
        setRenameValue("");
        if (!trimmed || trimmed === item.name) return;
        const parent = item.path.slice(0, item.path.lastIndexOf("/"));
        let newName = trimmed;
        if (!item.isDirectory && !newName.includes(".")) {
            const ext = item.name.split(".").pop();
            newName = `${newName}.${ext}`;
        }
        await workbench.renamePath(item.path, `${parent}/${newName}`);
    };

    const openContextMenu = (e, item) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY, item });
    };

    const contextItems = contextMenu
        ? [
              ...(!contextMenu.item.isDirectory &&
              ["pgn", "rpgn", "dbpgn"].includes(
                  (contextMenu.item.name.split(".").pop() || "").toLowerCase(),
              )
                  ? [
                        {
                            label: "Train",
                            onClick: async () => {
                                const controller = await workbench.openFile(
                                    contextMenu.item.path,
                                );
                                if (controller) {
                                    workbench.startTraining({
                                        source: controller,
                                        userColor: "w",
                                    });
                                }
                            },
                        },
                        { divider: true },
                    ]
                  : []),
              {
                  label: "New File...",
                  onClick: () =>
                      startCreate(
                          contextMenu.item.isDirectory
                              ? contextMenu.item.path
                              : contextMenu.item.path.slice(
                                    0,
                                    contextMenu.item.path.lastIndexOf("/"),
                                ),
                      ),
              },
              {
                  label: "New Folder...",
                  onClick: () =>
                      startCreate(
                          contextMenu.item.isDirectory
                              ? contextMenu.item.path
                              : contextMenu.item.path.slice(
                                    0,
                                    contextMenu.item.path.lastIndexOf("/"),
                                ),
                          true,
                      ),
              },
              { divider: true },
              {
                  label: "Rename",
                  onClick: () => {
                      setRenamingPath(contextMenu.item.path);
                      setRenameValue(contextMenu.item.name);
                  },
              },
              {
                  label: "Delete",
                  danger: true,
                  onClick: () => workbench.deletePath(contextMenu.item.path),
              },
          ]
        : [];

    const renderNode = (item, level) => {
        const isExpanded = term ? true : expanded.has(item.path);
        const isRenaming = renamingPath === item.path;
        const indent = { paddingLeft: `${8 + level * 12}px` };

        return (
            <div key={item.path}>
                <div
                    className={`tree-row ${item.isDirectory ? "folder" : "file"} ${isRenaming ? "renaming" : ""}`}
                    style={indent}
                    onClick={() =>
                        item.isDirectory ? toggleFolder(item.path) : workbench.openFile(item.path)
                    }
                    onContextMenu={(e) => openContextMenu(e, item)}
                    title={item.path}
                >
                    {item.isDirectory ? (
                        <span className="twisty">{isExpanded ? "▾" : "▸"}</span>
                    ) : (
                        <span className="twisty spacer" />
                    )}
                    <span className={`tree-icon ${item.isDirectory ? "folder-icon" : ""}`}>
                        {item.isDirectory
                            ? isExpanded
                                ? "▾"
                                : "▸"
                            : fileIcon(item.name)}
                    </span>
                    {isRenaming ? (
                        <input
                            className="tree-input"
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onBlur={() => submitRename(item)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                                if (e.key === "Escape") {
                                    setRenamingPath(null);
                                    setRenameValue("");
                                }
                            }}
                        />
                    ) : (
                        <span className="tree-label">
                            {item.isDirectory ? item.name : item.name}
                        </span>
                    )}
                </div>
                {creating?.destination === item.path && (
                    <div className="tree-row" style={{ paddingLeft: `${20 + (level + 1) * 12}px` }}>
                        <span className="tree-icon">{creating.isDirectory ? "▸" : "◇"}</span>
                        <input
                            className="tree-input"
                            autoFocus
                            placeholder={creating.isDirectory ? "Folder name" : "File name.pgn"}
                            value={createValue}
                            onChange={(e) => setCreateValue(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onBlur={submitCreate}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                                if (e.key === "Escape") {
                                    setCreating(null);
                                    setCreateValue("");
                                }
                            }}
                        />
                    </div>
                )}
                {isExpanded &&
                    item.children.map((child) => renderNode(child, level + 1))}
            </div>
        );
    };

    return (
        <div className="explorer">
            {!term && (
                <div className="explorer-head">
                    <span className="explorer-title">Explorer</span>
                    <div className="explorer-buttons-wrapper">
                        <button
                            title="New File..."
                            onClick={() => startCreate(workbench.workspaceRoot)}
                        >
                            +
                        </button>
                        <button
                            title="New Folder..."
                            onClick={() => startCreate(workbench.workspaceRoot, true)}
                        >
                            ▤
                        </button>
                        <button title="Refresh Explorer" onClick={reload}>
                            ⟳
                        </button>
                        <button
                            title="Collapse Folders"
                            onClick={() => setExpanded(new Set())}
                        >
                            ⤡
                        </button>
                    </div>
                </div>
            )}
            {term && (
                <div className="explorer-search-info">
                    {allFiles.filter((f) => f.name.toLowerCase().includes(term)).length}{" "}
                    matching files
                </div>
            )}
            {creating?.destination === workbench.workspaceRoot && !term && (
                <div className="tree-row" style={{ paddingLeft: "20px" }}>
                    <span className="tree-icon">{creating.isDirectory ? "▸" : "◇"}</span>
                    <input
                        className="tree-input"
                        autoFocus
                        placeholder={creating.isDirectory ? "Folder name" : "File name.pgn"}
                        value={createValue}
                        onChange={(e) => setCreateValue(e.target.value)}
                        onBlur={submitCreate}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") submitCreate();
                            if (e.key === "Escape") setCreating(null);
                        }}
                    />
                </div>
            )}
            <div className="filetree-content">
                {visibleTree ? (
                    <>
                        {!term && (
                            <div
                                className="workspace-root-row"
                                onClick={() =>
                                    setExpanded((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(visibleTree.path)) next.delete(visibleTree.path);
                                        else next.add(visibleTree.path);
                                        return next;
                                    })
                                }
                            >
                                <span className="twisty">
                                    {expanded.has(visibleTree.path) ? "▾" : "▸"}
                                </span>
                                <span className="workspace-root-name">
                                    {visibleTree.name.toUpperCase()}
                                </span>
                            </div>
                        )}
                        {(term ? visibleTree.children : visibleTree.children)?.map(
                            (child) =>
                                renderNode(
                                    child,
                                    term || expanded.has(visibleTree.path) ? 1 : 2,
                                ),
                        )}
                    </>
                ) : (
                    <div className="explorer-empty">Loading workspace…</div>
                )}
            </div>
            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    onClose={() => setContextMenu(null)}
                    items={contextItems}
                />
            )}
        </div>
    );
}

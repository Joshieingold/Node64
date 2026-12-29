import { useCallback, useEffect, useMemo, useState } from "react";
import "./Explorer.css";
import { backend } from "../../Workbench/Services/backend";
import ContextMenu from "../../ReusableComponents/ContextMenu";
import Modal from "../../Components/OptionsBar/Modal";

const ICONS = {
    pgn: "♟",
    rpgn: "❖",
    dbpgn: "▤",
};

function fileExtension(name) {
    return (name.split(".").pop() || "").toLowerCase();
}

function isChessFile(name) {
    return ["pgn", "rpgn", "dbpgn"].includes(fileExtension(name));
}

function isPgnFile(name) {
    return ["pgn", "dbpgn"].includes(fileExtension(name));
}

function fileIcon(name) {
    const ext = fileExtension(name);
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

function normalizeDirectory(path) {
    const text = String(path ?? "");
    if (text.length <= 1) return text;
    return text.replace(/\/+$/, "");
}

function joinPath(directory, name) {
    const base = normalizeDirectory(directory);
    return base.endsWith("/") ? `${base}${name}` : `${base}/${name}`;
}

function parentPath(path) {
    const text = String(path ?? "");
    const index = text.lastIndexOf("/");
    return index <= 0 ? "/" : text.slice(0, index);
}

function pathName(path) {
    const text = String(path ?? "");
    return text.slice(text.lastIndexOf("/") + 1);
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
    const [selectedPaths, setSelectedPaths] = useState(() => new Set());
    const [pendingConfirm, setPendingConfirm] = useState(null);
    const [draggingPaths, setDraggingPaths] = useState([]);
    const [dropTargetPath, setDropTargetPath] = useState(null);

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
    const rootPath = normalizeDirectory(directoryTree?.path || workspaceRoot);

    const toggleFolder = (path) => {
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path);
            else next.add(path);
            return next;
        });
    };

    const canMovePathTo = (sourcePath, targetDir) => {
        const normalizedTarget = normalizeDirectory(targetDir);
        const sourceDir = normalizeDirectory(parentPath(sourcePath));
        if (sourceDir === normalizedTarget) return false;
        if (
            normalizedTarget === sourcePath ||
            normalizedTarget.startsWith(`${sourcePath}/`)
        ) {
            return false;
        }
        return true;
    };

    const canDropInto = (targetDir) => {
        if (draggingPaths.length === 0) return false;
        return draggingPaths.some((path) => canMovePathTo(path, targetDir));
    };

    const handleDragStart = (e, item) => {
        if (renamingPath === item.path) {
            e.preventDefault();
            return;
        }
        const paths =
            !item.isDirectory &&
            selectedPaths.has(item.path) &&
            selectedPaths.size > 1
                ? [...selectedPaths]
                : [item.path];
        setDraggingPaths(paths);
        setDropTargetPath(null);
        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", paths.join("\n"));
        }
    };

    const handleDragEnd = () => {
        setDraggingPaths([]);
        setDropTargetPath(null);
    };

    const handleDragOver = (e, targetDir) => {
        if (!canDropInto(targetDir)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        const normalized = normalizeDirectory(targetDir);
        if (dropTargetPath !== normalized) setDropTargetPath(normalized);
    };

    const handleDragLeave = (e, targetDir) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        const normalized = normalizeDirectory(targetDir);
        setDropTargetPath((current) =>
            current === normalized ? null : current,
        );
    };

    const handleDrop = async (e, targetDir) => {
        e.preventDefault();
        e.stopPropagation();
        const normalizedTarget = normalizeDirectory(targetDir);
        let paths = draggingPaths;
        if (paths.length === 0 && e.dataTransfer) {
            paths = e.dataTransfer
                .getData("text/plain")
                .split(/\r?\n/)
                .filter(Boolean);
        }
        setDraggingPaths([]);
        setDropTargetPath(null);
        if (paths.length === 0) return;

        let moved = 0;
        for (const sourcePath of paths) {
            if (!canMovePathTo(sourcePath, normalizedTarget)) continue;
            const newPath = joinPath(normalizedTarget, pathName(sourcePath));
            if (newPath === sourcePath) continue;
            const result = await workbench.renamePath(sourcePath, newPath);
            if (result) moved++;
        }
        if (moved > 0) {
            setSelectedPaths(new Set());
            setExpanded((prev) => {
                const next = new Set(prev);
                next.add(normalizedTarget);
                return next;
            });
        }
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

    const handleItemClick = (e, item) => {
        if (item.isDirectory) {
            toggleFolder(item.path);
            return;
        }
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setSelectedPaths((prev) => {
                const next = new Set(prev);
                if (next.has(item.path)) next.delete(item.path);
                else next.add(item.path);
                return next;
            });
            return;
        }
        setSelectedPaths(new Set());
        workbench.openFile(item.path);
    };

    const openContextMenu = (e, item) => {
        e.preventDefault();
        e.stopPropagation();
        let targetPaths = [item.path];
        if (!item.isDirectory && selectedPaths.has(item.path)) {
            targetPaths = [...selectedPaths];
        } else if (!item.isDirectory && selectedPaths.size > 0) {
            setSelectedPaths(new Set());
        }
        setContextMenu({ x: e.clientX, y: e.clientY, item, targetPaths });
    };

    const confirmDestructiveAction = async () => {
        const pending = pendingConfirm;
        setPendingConfirm(null);
        if (!pending) return;
        setSelectedPaths(new Set());
        if (pending.type === "combine") {
            await workbench.combinePgnFiles(pending.paths, {
                deleteSources: true,
            });
        } else if (pending.type === "decouple") {
            await workbench.decouplePgnFile(pending.path, {
                deleteSource: true,
            });
        }
    };

    const buildContextItems = () => {
        if (!contextMenu) return [];
        const item = contextMenu.item;
        const items = [];
        const targetPgnPaths = contextMenu.targetPaths.filter((path) =>
            isPgnFile(path),
        );
        const folderPgnPaths = item.isDirectory
            ? collectFilePaths(item)
                  .filter((child) => isPgnFile(child.name))
                  .map((child) => child.path)
            : [];
        const combinePaths = item.isDirectory
            ? folderPgnPaths
            : targetPgnPaths;

        if (!item.isDirectory && isChessFile(item.name)) {
            items.push({
                label: "Train",
                onClick: async () => {
                    const controller = await workbench.openFile(item.path);
                    if (controller) {
                        workbench.startTraining({
                            source: controller,
                            userColor: "w",
                        });
                    }
                },
            });
            items.push({ divider: true });
        }

        if (combinePaths.length > 1) {
            items.push({
                label: `Combine ${combinePaths.length} PGNs (Copy)`,
                onClick: () =>
                    workbench.combinePgnFiles(combinePaths, {
                        deleteSources: false,
                    }),
            });
            items.push({
                label: `Combine ${combinePaths.length} PGNs (Move Originals)…`,
                danger: true,
                onClick: () =>
                    setPendingConfirm({
                        type: "combine",
                        paths: combinePaths,
                    }),
            });
            items.push({ divider: true });
        }

        if (!item.isDirectory && isPgnFile(item.name)) {
            items.push({
                label: "Decouple PGN (Copy)",
                onClick: () =>
                    workbench.decouplePgnFile(item.path, {
                        deleteSource: false,
                    }),
            });
            items.push({
                label: "Decouple PGN (Delete Original)…",
                danger: true,
                onClick: () =>
                    setPendingConfirm({
                        type: "decouple",
                        path: item.path,
                    }),
            });
            items.push({ divider: true });
        }

        const importPaths = item.isDirectory
            ? folderPgnPaths
            : targetPgnPaths;
        if (importPaths.length > 0 && workbench.selectedDatabase) {
            items.push({
                label:
                    importPaths.length === 1
                        ? `Add to Database (${workbench.selectedDatabase})`
                        : `Add ${importPaths.length} PGNs to Database (${workbench.selectedDatabase})`,
                onClick: () =>
                    workbench.importFilesToDatabase(importPaths),
            });
            items.push({ divider: true });
        }

        const destination = item.isDirectory
            ? item.path
            : item.path.slice(0, item.path.lastIndexOf("/"));
        items.push(
            {
                label: "New File...",
                onClick: () => startCreate(destination),
            },
            {
                label: "New Folder...",
                onClick: () => startCreate(destination, true),
            },
            { divider: true },
            {
                label: "Rename",
                onClick: () => {
                    setRenamingPath(item.path);
                    setRenameValue(item.name);
                },
            },
            {
                label: "Delete",
                danger: true,
                onClick: () => workbench.deletePath(item.path),
            },
        );
        return items;
    };

    const contextItems = buildContextItems();

    const renderNode = (item, level) => {
        const isExpanded = term ? true : expanded.has(item.path);
        const isRenaming = renamingPath === item.path;
        const indent = { paddingLeft: `${8 + level * 12}px` };

        return (
            <div key={item.path}>
                <div
                    className={`tree-row ${item.isDirectory ? "folder" : "file"} ${isRenaming ? "renaming" : ""} ${selectedPaths.has(item.path) ? "selected" : ""} ${draggingPaths.includes(item.path) ? "dragging" : ""} ${item.isDirectory && dropTargetPath === normalizeDirectory(item.path) ? "drag-over" : ""}`}
                    style={indent}
                    draggable={!isRenaming}
                    onClick={(e) => handleItemClick(e, item)}
                    onContextMenu={(e) => openContextMenu(e, item)}
                    onDragStart={(e) => handleDragStart(e, item)}
                    onDragEnd={handleDragEnd}
                    onDragOver={
                        item.isDirectory
                            ? (e) => handleDragOver(e, item.path)
                            : undefined
                    }
                    onDragLeave={
                        item.isDirectory
                            ? (e) => handleDragLeave(e, item.path)
                            : undefined
                    }
                    onDrop={
                        item.isDirectory
                            ? (e) => handleDrop(e, item.path)
                            : undefined
                    }
                    title={
                        item.isDirectory
                            ? `${item.path} (drop files here)`
                            : `${item.path} (Ctrl/Cmd-click to multi-select)`
                    }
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
            {selectedPaths.size > 1 && !term && (
                <div className="explorer-selection-bar">
                    <span>{selectedPaths.size} selected</span>
                    <button
                        type="button"
                        onClick={() => setSelectedPaths(new Set())}
                    >
                        Clear
                    </button>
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
            <div
                className={`filetree-content ${dropTargetPath === rootPath ? "drag-over-root" : ""}`}
                onDragOver={(e) => {
                    if (e.target !== e.currentTarget) return;
                    handleDragOver(e, rootPath);
                }}
                onDragLeave={(e) => {
                    if (e.target !== e.currentTarget) return;
                    handleDragLeave(e, rootPath);
                }}
                onDrop={(e) => {
                    if (e.target !== e.currentTarget) return;
                    handleDrop(e, rootPath);
                }}
            >
                {visibleTree ? (
                    <>
                        {!term && (
                            <div
                                className={`workspace-root-row ${dropTargetPath === rootPath ? "drag-over" : ""}`}
                                onClick={() =>
                                    setExpanded((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(visibleTree.path)) next.delete(visibleTree.path);
                                        else next.add(visibleTree.path);
                                        return next;
                                    })
                                }
                                onDragOver={(e) => handleDragOver(e, rootPath)}
                                onDragLeave={(e) => handleDragLeave(e, rootPath)}
                                onDrop={(e) => handleDrop(e, rootPath)}
                                title="Drop files here to move them to the workspace root"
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
            <Modal
                open={!!pendingConfirm}
                onClose={() => setPendingConfirm(null)}
                title={
                    pendingConfirm?.type === "combine"
                        ? "Combine PGNs and delete originals?"
                        : "Decouple PGN and delete original?"
                }
                footer={
                    <div className="confirm-modal-actions">
                        <button
                            type="button"
                            className="modal-btn secondary"
                            onClick={() => setPendingConfirm(null)}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="modal-btn danger"
                            onClick={confirmDestructiveAction}
                        >
                            {pendingConfirm?.type === "combine"
                                ? "Combine & Delete Originals"
                                : "Decouple & Delete Original"}
                        </button>
                    </div>
                }
            >
                {pendingConfirm?.type === "combine" ? (
                    <div className="confirm-warning">
                        <p>
                            This creates one combined PGN in the same folder and
                            permanently deletes these{" "}
                            {pendingConfirm.paths.length} original files:
                        </p>
                        <ul className="confirm-file-list">
                            {pendingConfirm.paths.map((path) => (
                                <li key={path}>{path}</li>
                            ))}
                        </ul>
                        <p>
                            Any open tabs for those files will be closed. This
                            cannot be undone.
                        </p>
                    </div>
                ) : (
                    <div className="confirm-warning">
                        <p>
                            This splits{" "}
                            <strong>{pendingConfirm?.path}</strong> into
                            separate single-game PGN files named after the
                            players and permanently deletes the original file.
                        </p>
                        <p>
                            Any open tab for the file will be closed. This
                            cannot be undone.
                        </p>
                    </div>
                )}
            </Modal>
        </div>
    );
}

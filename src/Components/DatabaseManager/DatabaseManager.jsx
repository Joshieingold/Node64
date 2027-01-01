import { useState } from "react";
import Modal from "../OptionsBar/Modal";
import "./DatabaseManager.css";

function formatBytes(bytes) {
    const value = Number(bytes ?? 0);
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    if (value < 1024 * 1024 * 1024) {
        return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export default function DatabaseManager({
    open,
    onClose,
    workbench,
    databases = [],
    selectedDatabase = "",
    importing = false,
}) {
    const [newName, setNewName] = useState("");
    const [creating, setCreating] = useState(false);
    const [renamingName, setRenamingName] = useState(null);
    const [renameValue, setRenameValue] = useState("");
    const [pendingDelete, setPendingDelete] = useState(null);
    const [error, setError] = useState("");

    const handleCreate = async (event) => {
        event.preventDefault();
        const name = newName.trim();
        if (!name || creating) return;
        setError("");
        setCreating(true);
        const created = await workbench.createDatabase(name);
        setCreating(false);
        if (created) {
            setNewName("");
        } else {
            setError(
                "Cannot create database. Check the name and see the status bar for details.",
            );
        }
    };

    const startRename = (database) => {
        setPendingDelete(null);
        setRenamingName(database.name);
        setRenameValue(database.name);
        setError("");
    };

    const submitRename = async (database) => {
        const name = renameValue.trim();
        if (!name || name === database.name) {
            setRenamingName(null);
            return;
        }
        setError("");
        const renamed = await workbench.renameDatabase(database.name, name);
        if (renamed) {
            setRenamingName(null);
            setRenameValue("");
        } else {
            setError("Cannot rename database. See the status bar for details.");
        }
    };

    const confirmDelete = async (database) => {
        setError("");
        const deleted = await workbench.deleteDatabase(database.name);
        if (deleted) {
            setPendingDelete(null);
        } else {
            setError("Cannot delete database. See the status bar for details.");
        }
    };

    const selectDatabase = async (database) => {
        setError("");
        const selected = await workbench.setDefaultDatabase(database.name);
        if (!selected) {
            setError("Cannot open database. See the status bar for details.");
        }
    };

    const importFiles = async (database) => {
        setError("");
        await workbench.importFilesToDatabaseWithDialog(database.name);
    };

    return (
        <Modal open={open} onClose={onClose} title="Chess Databases">
            <div className="db-manager">
                <p className="db-manager-hint">
                    Persistent SQLite-backed game databases. The selected
                    database powers the opening explorer in analysis and
                    repertoire views, and can be changed as the default in
                    Settings.
                </p>

                <form className="db-manager-create" onSubmit={handleCreate}>
                    <input
                        type="text"
                        placeholder="New database name"
                        value={newName}
                        onChange={(event) => setNewName(event.target.value)}
                        aria-label="New database name"
                    />
                    <button
                        type="submit"
                        disabled={!newName.trim() || creating}
                    >
                        {creating ? "Creating…" : "Create"}
                    </button>
                </form>

                {error && <div className="db-manager-error">{error}</div>}
                {importing && (
                    <div className="db-manager-note">
                        Importing games into the database…
                    </div>
                )}

                {databases.length === 0 ? (
                    <div className="db-manager-empty">
                        No databases yet. Create one above, then add PGN files
                        to index their games and positions.
                    </div>
                ) : (
                    <div className="db-manager-list">
                        {databases.map((database) => {
                            const active =
                                database.name === selectedDatabase;
                            const isRenaming =
                                renamingName === database.name;
                            const isDeleting =
                                pendingDelete === database.name;
                            return (
                                <div
                                    key={database.name}
                                    className={`db-manager-row ${
                                        active ? "active" : ""
                                    }`}
                                    title={database.path}
                                >
                                    <div className="db-manager-row-head">
                                        {isRenaming ? (
                                            <input
                                                className="db-manager-rename"
                                                autoFocus
                                                value={renameValue}
                                                onChange={(event) =>
                                                    setRenameValue(
                                                        event.target.value,
                                                    )
                                                }
                                                onKeyDown={(event) => {
                                                    if (
                                                        event.key === "Enter"
                                                    ) {
                                                        submitRename(database);
                                                    }
                                                    if (
                                                        event.key === "Escape"
                                                    ) {
                                                        setRenamingName(null);
                                                    }
                                                }}
                                            />
                                        ) : (
                                            <span className="db-manager-name">
                                                {database.name}
                                            </span>
                                        )}
                                        {active && (
                                            <span className="db-manager-badge">
                                                Selected
                                            </span>
                                        )}
                                    </div>
                                    <div className="db-manager-meta">
                                        {database.gameCount ?? 0} games ·{" "}
                                        {database.positionCount ?? 0} positions
                                        {" · "}
                                        {formatBytes(database.sizeBytes)}
                                    </div>

                                    {isDeleting ? (
                                        <div className="db-manager-confirm">
                                            <span>
                                                Delete this database and all{" "}
                                                {database.gameCount ?? 0}{" "}
                                                games?
                                            </span>
                                            <div className="db-manager-actions">
                                                <button
                                                    type="button"
                                                    className="danger"
                                                    onClick={() =>
                                                        confirmDelete(database)
                                                    }
                                                >
                                                    Delete
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setPendingDelete(null)
                                                    }
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </div>
                                    ) : isRenaming ? (
                                        <div className="db-manager-actions">
                                            <button
                                                type="button"
                                                className="primary"
                                                onClick={() =>
                                                    submitRename(database)
                                                }
                                            >
                                                Save
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setRenamingName(null);
                                                    setRenameValue("");
                                                }}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="db-manager-actions">
                                            <button
                                                type="button"
                                                className={
                                                    active ? "primary" : ""
                                                }
                                                disabled={active || importing}
                                                onClick={() =>
                                                    selectDatabase(database)
                                                }
                                            >
                                                {active ? "Selected" : "Use"}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={importing}
                                                onClick={() =>
                                                    importFiles(database)
                                                }
                                            >
                                                Add PGNs…
                                            </button>
                                            <button
                                                type="button"
                                                disabled={importing}
                                                onClick={() =>
                                                    startRename(database)
                                                }
                                            >
                                                Rename
                                            </button>
                                            <button
                                                type="button"
                                                className="danger-outline"
                                                disabled={importing}
                                                onClick={() => {
                                                    setRenamingName(null);
                                                    setPendingDelete(
                                                        database.name,
                                                    );
                                                }}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                <div className="db-manager-footer">
                    <span>
                        Add PGN files from the Explorer context menu, use
                        “Add PGNs…” above, or import games from Chess.com /
                        Lichess.
                    </span>
                    <div className="db-manager-footer-actions">
                        <button
                            type="button"
                            onClick={() =>
                                workbench.setExternalImportOpen(true)
                            }
                        >
                            Import from web…
                        </button>
                        <button type="button" onClick={onClose}>
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}

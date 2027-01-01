import { useEffect, useState } from "react";
import Modal from "../OptionsBar/Modal";
import {
    EXTERNAL_GAME_SOURCES,
    normalizeGameLimit,
} from "../../Workbench/Services/gameImport";
import "./ExternalGameImportModal.css";

const DEFAULT_LIMIT = "20";

function initialTarget(databases, selectedDatabase) {
    if (
        selectedDatabase &&
        databases.some((database) => database.name === selectedDatabase)
    ) {
        return selectedDatabase;
    }
    return databases[0]?.name ?? "__new__";
}

export default function ExternalGameImportModal({
    open,
    onClose,
    workbench,
    databases = [],
    selectedDatabase = "",
}) {
    const [site, setSite] = useState("lichess");
    const [username, setUsername] = useState("");
    const [limit, setLimit] = useState(DEFAULT_LIMIT);
    const [destination, setDestination] = useState("database");
    const [databaseTarget, setDatabaseTarget] = useState(() =>
        initialTarget(databases, selectedDatabase),
    );
    const [newDatabaseName, setNewDatabaseName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const databaseKey = databases
        .map((database) => database.name)
        .join("\u0000");

    useEffect(() => {
        if (!open) return;
        setError("");
        setSuccess("");
        setBusy(false);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        setDatabaseTarget((current) => {
            if (
                current &&
                current !== "__new__" &&
                databases.some((database) => database.name === current)
            ) {
                return current;
            }
            return initialTarget(databases, selectedDatabase);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, databaseKey, selectedDatabase]);

    const sourceConfig =
        EXTERNAL_GAME_SOURCES[site] ?? EXTERNAL_GAME_SOURCES.lichess;
    const creatingDatabase =
        destination === "database" && databaseTarget === "__new__";
    const numericLimit = normalizeGameLimit(limit, site);
    const canSubmit =
        !busy &&
        username.trim().length > 0 &&
        numericLimit !== null &&
        (destination !== "database" ||
            (databaseTarget === "__new__"
                ? newDatabaseName.trim().length > 0
                : Boolean(databaseTarget)));

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!canSubmit) return;
        setBusy(true);
        setError("");
        setSuccess("");
        try {
            const result = await workbench.importExternalGames({
                site,
                username,
                limit: numericLimit,
                destination,
                databaseName: databaseTarget,
                newDatabaseName,
            });
            if (!result || result.cancelled) {
                setBusy(false);
                return;
            }
            setSuccess(result.message ?? "Done.");
            if (destination === "analysis") {
                onClose();
            }
        } catch (err) {
            setError(err?.message ?? String(err));
        } finally {
            setBusy(false);
        }
    };

    const buttonLabel = busy
        ? "Fetching games…"
        : destination === "database"
          ? "Import into database"
          : destination === "pgn"
            ? "Save PGN…"
            : "Open random analysis";

    return (
        <Modal open={open} onClose={onClose} title="Import Games from Chess.com / Lichess">
            <form className="external-import" onSubmit={handleSubmit}>
                <p className="external-import-hint">
                    Fetch a user&apos;s public games and choose what to do with
                    them. Only the most recent games up to your limit are
                    requested.
                </p>

                <div className="external-import-grid">
                    <label>
                        <span>Website</span>
                        <select
                            value={site}
                            onChange={(event) => {
                                setSite(event.target.value);
                                setSuccess("");
                                setError("");
                            }}
                            disabled={busy}
                        >
                            <option value="lichess">Lichess</option>
                            <option value="chesscom">Chess.com</option>
                        </select>
                    </label>
                    <label>
                        <span>Username</span>
                        <input
                            type="text"
                            value={username}
                            onChange={(event) => {
                                setUsername(event.target.value);
                                setSuccess("");
                                setError("");
                            }}
                            placeholder={
                                site === "lichess"
                                    ? "e.g. thibault"
                                    : "e.g. hikaru"
                            }
                            autoFocus
                            disabled={busy}
                        />
                    </label>
                    <label>
                        <span>Maximum games to fetch</span>
                        <input
                            type="number"
                            min={sourceConfig.minLimit}
                            max={sourceConfig.maxLimit}
                            step="1"
                            value={limit}
                            onChange={(event) => {
                                setLimit(event.target.value);
                                setSuccess("");
                                setError("");
                            }}
                            disabled={busy}
                        />
                        <small>
                            Whole number from {sourceConfig.minLimit} to{" "}
                            {sourceConfig.maxLimit}. Newest games first.
                        </small>
                    </label>
                </div>

                <fieldset className="external-import-output" disabled={busy}>
                    <legend>What should happen to the games?</legend>
                    <label className="external-import-option">
                        <input
                            type="radio"
                            name="external-import-destination"
                            value="database"
                            checked={destination === "database"}
                            onChange={(event) =>
                                setDestination(event.target.value)
                            }
                        />
                        <span>
                            <strong>Import into a database</strong>
                            <small>
                                Add the games to a Node64 database so they can
                                be searched and reviewed.
                            </small>
                        </span>
                    </label>
                    {destination === "database" && (
                        <div className="external-import-subfields">
                            <label>
                                <span>Database</span>
                                <select
                                    value={databaseTarget}
                                    onChange={(event) =>
                                        setDatabaseTarget(event.target.value)
                                    }
                                >
                                    {databases.map((database) => (
                                        <option
                                            key={database.name}
                                            value={database.name}
                                        >
                                            {database.name}
                                            {database.name === selectedDatabase
                                                ? " (selected)"
                                                : ""}
                                        </option>
                                    ))}
                                    <option value="__new__">
                                        New database…
                                    </option>
                                </select>
                            </label>
                            {creatingDatabase && (
                                <label>
                                    <span>New database name</span>
                                    <input
                                        type="text"
                                        value={newDatabaseName}
                                        onChange={(event) =>
                                            setNewDatabaseName(
                                                event.target.value,
                                            )
                                        }
                                        placeholder="e.g. Lichess Games"
                                    />
                                </label>
                            )}
                        </div>
                    )}

                    <label className="external-import-option">
                        <input
                            type="radio"
                            name="external-import-destination"
                            value="pgn"
                            checked={destination === "pgn"}
                            onChange={(event) =>
                                setDestination(event.target.value)
                            }
                        />
                        <span>
                            <strong>Save to a PGN file</strong>
                            <small>
                                Combine the fetched games into one .pgn file
                                and choose where to save it.
                            </small>
                        </span>
                    </label>

                    <label className="external-import-option">
                        <input
                            type="radio"
                            name="external-import-destination"
                            value="analysis"
                            checked={destination === "analysis"}
                            onChange={(event) =>
                                setDestination(event.target.value)
                            }
                        />
                        <span>
                            <strong>Open a random game in Analysis</strong>
                            <small>
                                Pick one of the fetched games at random and
                                open it in a new analysis tab.
                            </small>
                        </span>
                    </label>
                </fieldset>

                {error && (
                    <div className="external-import-message error" role="alert">
                        {error}
                    </div>
                )}
                {success && (
                    <div className="external-import-message success">
                        {success}
                    </div>
                )}

                <div className="external-import-actions">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                    >
                        Close
                    </button>
                    <button
                        type="submit"
                        className="primary"
                        disabled={!canSubmit}
                    >
                        {buttonLabel}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

import { useEffect, useMemo, useState } from "react";
import Modal from "../OptionsBar/Modal";
import "./PuzzleCreateModal.css";

export default function PuzzleCreateModal({
    open,
    onClose,
    workbench,
    puzzleCreate,
}) {
    const sources = puzzleCreate?.sources ?? [];
    const sets = puzzleCreate?.sets ?? [];
    const [sourceId, setSourceId] = useState("");
    const [solutionInput, setSolutionInput] = useState("");
    const [title, setTitle] = useState("");
    const [themes, setThemes] = useState("");
    const [setName, setSetName] = useState("My Puzzles");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setError("");
        setSaving(false);
        setSourceId((current) => {
            if (
                current &&
                sources.some((source) => source.id === current)
            ) {
                return current;
            }
            if (
                puzzleCreate?.sourceTabId &&
                sources.some(
                    (source) => source.id === puzzleCreate.sourceTabId,
                )
            ) {
                return puzzleCreate.sourceTabId;
            }
            return sources[0]?.id ?? "";
        });
    }, [open, puzzleCreate?.sourceTabId, sources]);

    useEffect(() => {
        if (!open) return;
        setSetName((current) => {
            const names = sets.map((set) => set.name);
            if (current && names.includes(current)) return current;
            return names.includes("My Puzzles") ? "My Puzzles" : names[0] ?? "My Puzzles";
        });
    }, [open, sets]);

    const selectedSource = useMemo(
        () => sources.find((source) => source.id === sourceId) ?? sources[0] ?? null,
        [sources, sourceId],
    );

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (saving) return;
        if (!selectedSource) {
            setError("Open an analysis tab with a position first.");
            return;
        }
        if (!solutionInput.trim()) {
            setError("Enter at least one solution move (SAN or UCI).");
            return;
        }
        setSaving(true);
        setError("");
        const result = await workbench.createPuzzleFromPosition({
            fen: selectedSource.fen,
            solutionInput,
            title,
            themes,
            setName,
        });
        setSaving(false);
        if (!result) {
            setError("Could not save the puzzle. Check the solution moves.");
            return;
        }
        setSolutionInput("");
        setTitle("");
        setThemes("");
        onClose();
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Create Puzzle from Position"
            className="puzzle-create-modal"
        >
            <form className="puzzle-create" onSubmit={handleSubmit}>
                {sources.length === 0 ? (
                    <div className="puzzle-create-empty">
                        Open an analysis tab with a position to create a puzzle
                        from it.
                    </div>
                ) : (
                    <label>
                        <span>Analysis position</span>
                        <select
                            value={selectedSource?.id ?? ""}
                            onChange={(event) =>
                                setSourceId(event.target.value)
                            }
                            disabled={saving}
                        >
                            {sources.map((source) => (
                                <option key={source.id} value={source.id}>
                                    {source.title}
                                    {source.sideToMove
                                        ? ` · ${
                                              source.sideToMove === "b"
                                                  ? "Black"
                                                  : "White"
                                          } to move`
                                        : ""}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                {selectedSource && (
                    <div className="puzzle-create-fen">
                        <span>FEN</span>
                        <code>{selectedSource.fen}</code>
                    </div>
                )}
                <label>
                    <span>Solution moves (SAN or UCI, space separated)</span>
                    <input
                        type="text"
                        value={solutionInput}
                        onChange={(event) =>
                            setSolutionInput(event.target.value)
                        }
                        placeholder="e.g. Qh5+ Nf6 Qxf7# or h5f7"
                        disabled={saving || sources.length === 0}
                        autoFocus
                    />
                </label>
                <div className="puzzle-create-grid">
                    <label>
                        <span>Title (optional)</span>
                        <input
                            type="text"
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            placeholder="Generated from title"
                            disabled={saving}
                        />
                    </label>
                    <label>
                        <span>Themes (optional)</span>
                        <input
                            type="text"
                            value={themes}
                            onChange={(event) => setThemes(event.target.value)}
                            placeholder="fork, mateIn1"
                            disabled={saving}
                        />
                    </label>
                </div>
                <label>
                    <span>Save to set</span>
                    <select
                        value={setName}
                        onChange={(event) => setSetName(event.target.value)}
                        disabled={saving}
                    >
                        {sets.map((set) => (
                            <option key={set.id} value={set.name}>
                                {set.name}
                            </option>
                        ))}
                    </select>
                </label>
                {error && (
                    <div className="puzzle-create-message error" role="alert">
                        {error}
                    </div>
                )}
                <div className="puzzle-create-actions">
                    <button type="button" onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className="primary"
                        disabled={saving || !selectedSource}
                    >
                        {saving ? "Saving…" : "Save puzzle"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

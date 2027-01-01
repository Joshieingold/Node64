import Modal from "../../Components/OptionsBar/Modal";
import {
    BOARD_COLOR_PRESETS,
    BOARD_SIZE_MAX,
    BOARD_SIZE_MIN,
    BOARD_SIZE_STEP,
    PIECE_THEMES,
    findBoardColorPreset,
    getPieceSrc,
    useBoardPreferences,
} from "../../Components/ChessBoard/boardPreferences";
import "./SettingsModal.css";
import EngineSettings from "../../Components/StockFish/EngineSettings";
import CollapsibleSection from "../CollapsibleSection";

const PIECE_PREVIEWS = [
    { color: "w", type: "k" },
    { color: "w", type: "q" },
    { color: "w", type: "n" },
    { color: "b", type: "k" },
    { color: "b", type: "q" },
    { color: "b", type: "n" },
];

export default function SettingsModal({
    open,
    onClose,
    workbench,
    databases = [],
    selectedDatabase = "",
}) {
    const { preferences, updatePreferences, resetPreferences } =
        useBoardPreferences();
    const colorPreset = findBoardColorPreset(
        preferences.lightSquare,
        preferences.darkSquare,
    );

    const handleSquareSvgUpload = (field) => async (event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        input.value = "";
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            workbench?.setStatus("SVG is too large (max 2 MB)", true);
            return;
        }
        try {
            const text = await file.text();
            if (!/<svg[\s>]/i.test(text)) {
                workbench?.setStatus("File is not a valid SVG", true);
                return;
            }
            const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
            updatePreferences({ [field]: dataUrl });
        } catch (err) {
            workbench?.setStatus(
                `Cannot read SVG: ${err?.message ?? err}`,
                true,
            );
        }
    };

    return (
        <Modal open={open} onClose={onClose} title="Settings">
            <div className="settings-panel">
                <CollapsibleSection
                    title="Default Database"
                    className="settings-section"
                    headingLevel="h4"
                >
                    <div className="settings-database-row">
                        <select
                            aria-label="Default chess database"
                            value={selectedDatabase}
                            onChange={(event) =>
                                workbench?.setDefaultDatabase(
                                    event.target.value,
                                )
                            }
                        >
                            <option value="">None</option>
                            {databases.map((database) => (
                                <option
                                    key={database.name}
                                    value={database.name}
                                >
                                    {database.name} ({database.gameCount ?? 0}{" "}
                                    games)
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={() =>
                                workbench?.setDatabaseManagerOpen(true)
                            }
                        >
                            Manage…
                        </button>
                    </div>
                    <p className="settings-hint">
                        Used by the opening explorer in analysis and repertoire
                        views. The selection is remembered between sessions.
                    </p>
                </CollapsibleSection>

                <CollapsibleSection
                    title="Board Size"
                    className="settings-section"
                    headingLevel="h4"
                >
                    <div className="settings-size-row">
                        <input
                            id="settings-board-size"
                            type="range"
                            min={BOARD_SIZE_MIN}
                            max={BOARD_SIZE_MAX}
                            step={BOARD_SIZE_STEP}
                            value={preferences.size}
                            onChange={(e) =>
                                updatePreferences({
                                    size: Number(e.target.value),
                                })
                            }
                        />
                        <span className="settings-size-value">
                            {preferences.size}px
                        </span>
                    </div>
                    <p className="settings-hint">
                        Drag the bottom-right corner of any board to resize it.
                        The size is shared across all tabs and remembered
                        between sessions.
                    </p>
                </CollapsibleSection>

                <CollapsibleSection
                    title="Pieces"
                    className="settings-section"
                    headingLevel="h4"
                >
                    <div className="settings-piece-row">
                        <div className="settings-piece-preview">
                            {PIECE_PREVIEWS.map((piece) => (
                                <img
                                    key={`${piece.color}${piece.type}`}
                                    src={getPieceSrc(
                                        piece,
                                        preferences.pieceSet,
                                    )}
                                    alt=""
                                />
                            ))}
                        </div>
                        <select
                            aria-label="Piece set"
                            value={preferences.pieceSet}
                            onChange={(e) =>
                                updatePreferences({
                                    pieceSet: e.target.value,
                                })
                            }
                        >
                            {PIECE_THEMES.map((theme) => (
                                <option key={theme.id} value={theme.id}>
                                    {theme.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </CollapsibleSection>

                <CollapsibleSection
                    title="Board Colors"
                    className="settings-section"
                    headingLevel="h4"
                    defaultOpen={false}
                >
                    <div className="settings-preset-grid">
                        {BOARD_COLOR_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                className={`settings-color-preset ${
                                    colorPreset?.id === preset.id ? "active" : ""
                                }`}
                                onClick={() =>
                                    updatePreferences({
                                        lightSquare: preset.light,
                                        darkSquare: preset.dark,
                                    })
                                }
                            >
                                <span className="settings-swatch">
                                    <span
                                        style={{ background: preset.light }}
                                    />
                                    <span style={{ background: preset.dark }} />
                                </span>
                                <span>{preset.label}</span>
                            </button>
                        ))}
                    </div>
                    <div className="settings-color-inputs">
                        <label htmlFor="settings-light-square">
                            <span>Light square</span>
                            <input
                                id="settings-light-square"
                                type="color"
                                value={preferences.lightSquare}
                                onChange={(e) =>
                                    updatePreferences({
                                        lightSquare: e.target.value,
                                    })
                                }
                            />
                        </label>
                        <label htmlFor="settings-dark-square">
                            <span>Dark square</span>
                            <input
                                id="settings-dark-square"
                                type="color"
                                value={preferences.darkSquare}
                                onChange={(e) =>
                                    updatePreferences({
                                        darkSquare: e.target.value,
                                    })
                                }
                            />
                        </label>
                    </div>
                    <div className="settings-svg-squares">
                        <p className="settings-hint">
                            Optionally use custom SVG images for light and dark
                            squares.
                        </p>
                        {[
                            {
                                field: "lightSquareSvg",
                                label: "Light square SVG",
                                fallback: preferences.lightSquare,
                            },
                            {
                                field: "darkSquareSvg",
                                label: "Dark square SVG",
                                fallback: preferences.darkSquare,
                            },
                        ].map(({ field, label, fallback }) => {
                            const svg = preferences[field];
                            return (
                                <div className="settings-svg-row" key={field}>
                                    <span
                                        className="settings-svg-preview"
                                        style={
                                            svg
                                                ? {
                                                      backgroundImage: `url("${svg}")`,
                                                      backgroundSize:
                                                          "100% 100%",
                                                  }
                                                : { background: fallback }
                                        }
                                    />
                                    <span className="settings-svg-label">
                                        {label}
                                    </span>
                                    <label className="settings-svg-upload">
                                        Choose SVG…
                                        <input
                                            type="file"
                                            accept=".svg,image/svg+xml"
                                            onChange={handleSquareSvgUpload(
                                                field,
                                            )}
                                        />
                                    </label>
                                    {svg && (
                                        <button
                                            type="button"
                                            className="settings-svg-clear"
                                            onClick={() =>
                                                updatePreferences({
                                                    [field]: "",
                                                })
                                            }
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </CollapsibleSection>

                <CollapsibleSection
                    title="Stockfish Engine"
                    className="settings-section"
                    headingLevel="h4"
                    defaultOpen={false}
                >
                    <EngineSettings />
                </CollapsibleSection>

                <div className="settings-actions">
                    <button
                        type="button"
                        className="settings-reset"
                        onClick={resetPreferences}
                    >
                        Reset to defaults
                    </button>
                    <button
                        type="button"
                        className="settings-done"
                        onClick={onClose}
                    >
                        Done
                    </button>
                </div>
            </div>
        </Modal>
    );
}

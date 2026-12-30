import "./EngineSettings.css";
import {
    ENGINE_DEPTH_MAX,
    ENGINE_DEPTH_MIN,
    ENGINE_HASH_OPTIONS,
    ENGINE_MOVE_TIME_MAX,
    ENGINE_MOVE_TIME_MIN,
    ENGINE_MULTIPV_MAX,
    ENGINE_MULTIPV_MIN,
    ENGINE_REVIEW_DEPTH_OPTIONS,
    ENGINE_SKILL_MAX,
    ENGINE_SKILL_MIN,
    useEnginePreferences,
} from "../../Workbench/enginePreferences";

function formatSeconds(ms) {
    return `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)}s`;
}

export default function EngineSettings({ compact = false }) {
    const { preferences, updatePreferences, resetPreferences } =
        useEnginePreferences();

    return (
        <div
            className={`engine-settings ${compact ? "compact" : ""}`}
            onClick={(event) => event.stopPropagation()}
        >
            <div className="engine-setting-row">
                <span className="engine-setting-label">Search mode</span>
                <div
                    className="engine-segmented"
                    role="group"
                    aria-label="Engine search mode"
                >
                    <button
                        type="button"
                        className={preferences.mode === "depth" ? "active" : ""}
                        onClick={() =>
                            updatePreferences({ mode: "depth" })
                        }
                    >
                        Depth
                    </button>
                    <button
                        type="button"
                        className={preferences.mode === "time" ? "active" : ""}
                        onClick={() => updatePreferences({ mode: "time" })}
                    >
                        Time
                    </button>
                </div>
            </div>

            {preferences.mode === "depth" ? (
                <label className="engine-setting-row">
                    <span className="engine-setting-label">
                        Analysis depth
                    </span>
                    <input
                        type="range"
                        min={ENGINE_DEPTH_MIN}
                        max={ENGINE_DEPTH_MAX}
                        step={1}
                        value={preferences.depth}
                        onChange={(event) =>
                            updatePreferences({
                                depth: Number(event.target.value),
                            })
                        }
                    />
                    <span className="engine-setting-value">
                        {preferences.depth}
                    </span>
                </label>
            ) : (
                <label className="engine-setting-row">
                    <span className="engine-setting-label">
                        Move time
                    </span>
                    <input
                        type="range"
                        min={ENGINE_MOVE_TIME_MIN}
                        max={ENGINE_MOVE_TIME_MAX}
                        step={100}
                        value={preferences.moveTimeMs}
                        onChange={(event) =>
                            updatePreferences({
                                moveTimeMs: Number(event.target.value),
                            })
                        }
                    />
                    <span className="engine-setting-value">
                        {formatSeconds(preferences.moveTimeMs)}
                    </span>
                </label>
            )}

            <div className="engine-setting-grid">
                <label className="engine-setting-field">
                    <span className="engine-setting-label">Lines (MultiPV)</span>
                    <select
                        aria-label="Engine multi-PV lines"
                        value={preferences.multiPv}
                        onChange={(event) =>
                            updatePreferences({
                                multiPv: Number(event.target.value),
                            })
                        }
                    >
                        {Array.from(
                            {
                                length:
                                    ENGINE_MULTIPV_MAX - ENGINE_MULTIPV_MIN + 1,
                            },
                            (_, index) => ENGINE_MULTIPV_MIN + index,
                        ).map((value) => (
                            <option key={value} value={value}>
                                {value}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="engine-setting-field">
                    <span className="engine-setting-label">Hash (MB)</span>
                    <select
                        aria-label="Engine hash size in megabytes"
                        value={preferences.hashMb}
                        onChange={(event) =>
                            updatePreferences({
                                hashMb: Number(event.target.value),
                            })
                        }
                    >
                        {ENGINE_HASH_OPTIONS.map((value) => (
                            <option key={value} value={value}>
                                {value}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="engine-setting-field">
                    <span className="engine-setting-label">Skill level</span>
                    <input
                        type="range"
                        min={ENGINE_SKILL_MIN}
                        max={ENGINE_SKILL_MAX}
                        step={1}
                        value={preferences.skillLevel}
                        onChange={(event) =>
                            updatePreferences({
                                skillLevel: Number(event.target.value),
                            })
                        }
                    />
                    <span className="engine-setting-value">
                        {preferences.skillLevel}
                    </span>
                </label>

                <label className="engine-setting-field">
                    <span className="engine-setting-label">Review depth</span>
                    <select
                        aria-label="Game review depth"
                        value={preferences.reviewDepth}
                        onChange={(event) =>
                            updatePreferences({
                                reviewDepth: Number(event.target.value),
                            })
                        }
                    >
                        {ENGINE_REVIEW_DEPTH_OPTIONS.map((value) => (
                            <option key={value} value={value}>
                                {value}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <div className="engine-setting-checks">
                <label className="engine-check">
                    <input
                        type="checkbox"
                        checked={preferences.showEvalBar}
                        onChange={(event) =>
                            updatePreferences({
                                showEvalBar: event.target.checked,
                            })
                        }
                    />
                    <span>Show evaluation bar</span>
                </label>
                <label className="engine-check">
                    <input
                        type="checkbox"
                        checked={preferences.showBestMoveArrow}
                        onChange={(event) =>
                            updatePreferences({
                                showBestMoveArrow: event.target.checked,
                            })
                        }
                    />
                    <span>Show best move arrow</span>
                </label>
            </div>

            <div className="engine-settings-footer">
                <span className="engine-settings-note">
                    Changes apply to every enabled board immediately.
                </span>
                <button
                    type="button"
                    className="engine-reset-button"
                    onClick={resetPreferences}
                >
                    Reset engine defaults
                </button>
            </div>
        </div>
    );
}

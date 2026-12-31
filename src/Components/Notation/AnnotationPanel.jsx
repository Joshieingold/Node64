import { useEffect, useState } from "react";
import "./AnnotationPanel.css";
import {
    CLASSIFICATION_META,
    CLASSIFICATION_ORDER,
} from "../../Engine/analysis";
import {
    ANNOTATION_DESCRIPTIONS,
    ANNOTATION_SYMBOLS,
} from "../../Documents/Utils/AnnotationHelpers";

export default function AnnotationPanel({ editor, onSave, onCancel }) {
    const [classification, setClassification] = useState(
        editor?.classification ?? "",
    );
    const [annotation, setAnnotation] = useState(editor?.annotation ?? "");

    useEffect(() => {
        setClassification(editor?.classification ?? "");
        setAnnotation(editor?.annotation ?? "");
    }, [editor?.nodeId, editor?.classification, editor?.annotation]);

    const save = () => {
        if (!editor) return;
        onSave?.({
            nodeId: editor.nodeId,
            annotation,
            classification: classification || null,
        });
    };

    useEffect(() => {
        if (!editor) return;
        const handleKeyDown = (event) => {
            if (
                (event.metaKey || event.ctrlKey) &&
                event.key === "Enter"
            ) {
                event.preventDefault();
                save();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [editor, annotation, classification, onSave]);

    if (!editor) return null;

    const selectedDescription = classification
        ? ANNOTATION_DESCRIPTIONS[classification]
        : "";

    return (
        <div className="annotation-panel">
            <div className="annotation-panel-head">
                <h4>
                    Annotate{" "}
                    <span className="annotation-panel-move">
                        {editor.san || "move"}
                    </span>
                    <span className="annotation-panel-hint">
                        Pick a determination and/or add a note
                    </span>
                </h4>
                <kbd className="annotation-panel-shortcut">Ctrl/⌘+Enter to save</kbd>
            </div>

            <div
                className="annotation-panel-options"
                role="radiogroup"
                aria-label="Move determination"
            >
                {CLASSIFICATION_ORDER.map((key) => {
                    const selected = classification === key;
                    const label = CLASSIFICATION_META[key]?.label ?? key;
                    const description =
                        ANNOTATION_DESCRIPTIONS[key] ?? "";
                    return (
                        <button
                            type="button"
                            key={key}
                            role="radio"
                            aria-checked={selected}
                            className={`annotation-option ${key} ${
                                selected ? "selected" : ""
                            }`}
                            title={`${ANNOTATION_SYMBOLS[key]} ${label} — ${description}`}
                            onClick={() =>
                                setClassification((current) =>
                                    current === key ? "" : key,
                                )
                            }
                        >
                            <span className="annotation-option-symbol">
                                {ANNOTATION_SYMBOLS[key] ?? "●"}
                            </span>
                            <span className="annotation-option-label">
                                {label}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="annotation-panel-note">
                <label htmlFor="annotation-panel-text">
                    Note
                    {selectedDescription && (
                        <span className="annotation-panel-selected-hint">
                            {selectedDescription}
                        </span>
                    )}
                </label>
                <textarea
                    id="annotation-panel-text"
                    rows={2}
                    value={annotation}
                    placeholder="Write your notes about this move…"
                    onChange={(event) => setAnnotation(event.target.value)}
                />
            </div>

            <div className="annotation-panel-actions">
                {classification ? (
                    <button
                        type="button"
                        className="annotation-panel-clear"
                        onClick={() => setClassification("")}
                    >
                        Clear determination
                    </button>
                ) : (
                    <span className="annotation-panel-spacer" />
                )}
                <button
                    type="button"
                    className="annotation-panel-cancel"
                    onClick={onCancel}
                >
                    Cancel
                </button>
                <button
                    type="button"
                    className="annotation-panel-save"
                    onClick={save}
                >
                    Save annotation
                </button>
            </div>
        </div>
    );
}

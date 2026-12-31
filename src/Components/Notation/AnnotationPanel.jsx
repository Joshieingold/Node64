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

    if (!editor) return null;

    const save = () => {
        onSave?.({
            nodeId: editor.nodeId,
            annotation,
            classification: classification || null,
        });
    };

    return (
        <div className="annotation-panel">
            <div className="annotation-panel-head">
                <div>
                    <h4>
                        Annotate{" "}
                        <span className="annotation-panel-move">
                            {editor.san || "move"}
                        </span>
                    </h4>
                    <p>
                        Pick a move determination and add a note. Saved to the
                        PGN comments without covering the board.
                    </p>
                </div>
                <button
                    type="button"
                    className="annotation-panel-cancel"
                    onClick={onCancel}
                >
                    Cancel
                </button>
            </div>

            <div
                className="annotation-panel-options"
                role="radiogroup"
                aria-label="Move determination"
            >
                {CLASSIFICATION_ORDER.map((key) => {
                    const selected = classification === key;
                    return (
                        <button
                            type="button"
                            key={key}
                            role="radio"
                            aria-checked={selected}
                            className={`annotation-option ${key} ${
                                selected ? "selected" : ""
                            }`}
                            title={`${ANNOTATION_SYMBOLS[key]} ${
                                CLASSIFICATION_META[key]?.label ?? key
                            } — ${
                                ANNOTATION_DESCRIPTIONS[key] ?? ""
                            }`}
                            onClick={() =>
                                setClassification((current) =>
                                    current === key ? "" : key,
                                )
                            }
                        >
                            <span className="annotation-option-symbol">
                                {ANNOTATION_SYMBOLS[key] ?? "●"}
                            </span>
                            <span className="annotation-option-text">
                                <strong>
                                    {CLASSIFICATION_META[key]?.label ?? key}
                                </strong>
                                <span>
                                    {ANNOTATION_DESCRIPTIONS[key] ?? ""}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="annotation-panel-note">
                <label htmlFor="annotation-panel-text">Note</label>
                <textarea
                    id="annotation-panel-text"
                    rows={2}
                    value={annotation}
                    placeholder="Write your notes about this move…"
                    onChange={(event) => setAnnotation(event.target.value)}
                />
            </div>

            <div className="annotation-panel-actions">
                {classification && (
                    <button
                        type="button"
                        className="annotation-panel-clear"
                        onClick={() => setClassification("")}
                    >
                        Clear determination
                    </button>
                )}
                <span className="annotation-panel-spacer" />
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

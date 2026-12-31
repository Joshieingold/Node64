import { useEffect, useState } from "react";
import "../Components/OptionsBar/OptionsBar.css";
import Modal from "../Components/OptionsBar/Modal.jsx";
import PgnDocument from "../Documents/PgnDocument.jsx";
import PgnFields, { TERMINATIONS_BY_RESULT } from "./PgnFields";

function SaveModal({
    saveOpen,
    closeSave,
    pgn,
    set,
    fileName,
    setFileName,
    selectedFileType,
    setSelectedFileType,
    handleModalSave,
    terminationOptions,
    hasReviewAnalysis,
    workbench,
}) {
    return (
        <Modal
            className="long"
            open={saveOpen}
            onClose={closeSave}
            title="Save PGN"
            footer={
                <div className="save-modal-footer">
                    <div className="file-options-container">
                        <div className="input-wrapper">
                            <label htmlFor="file-name-input">Name</label>
                            <input
                                id="file-name-input"
                                type="text"
                                value={fileName}
                                onChange={(e) => setFileName(e.target.value)}
                            />
                        </div>
                        <div className="input-wrapper">
                            <label htmlFor="file-type-picker">Type</label>
                            <select
                                id="file-type-picker"
                                value={selectedFileType}
                                onChange={(e) =>
                                    setSelectedFileType(e.target.value)
                                }
                            >
                                <option value="Analysis">Analysis</option>
                                <option value="Database">Database</option>
                                <option value="Repertoire">Repertoire</option>
                            </select>
                        </div>
                    </div>
                    <div className="modal-button-container">
                        <button
                            className="modal-btn secondary"
                            onClick={closeSave}
                        >
                            Cancel
                        </button>
                        <button
                            className="modal-btn primary"
                            onClick={handleModalSave}
                        >
                            Save PGN
                        </button>
                    </div>
                </div>
            }
        >
            {hasReviewAnalysis && (
                <div className="save-analysis-note">
                    Stockfish review annotations will be saved in this PGN.
                </div>
            )}
            <PgnFields
                pgn={pgn}
                set={set}
                workbench={workbench}
                terminationOptions={terminationOptions}
            />
        </Modal>
    );
}

export function SaveButton({ view, workbench, mode = "save" }) {
    const [saveOpen, setSaveOpen] = useState(false);
    const [pgn, setPgn] = useState(() => {
        const doc = new PgnDocument();
        doc.setHeaders(view?.headers);
        return doc;
    });
    const [fileName, setFileName] = useState(view?.file?.fileName || "Untitled");
    const [selectedFileType, setSelectedFileType] = useState(
        view?.file?.fileType || "Analysis",
    );

    const headersKey = JSON.stringify(view?.headers ?? {});

    useEffect(() => {
        const doc = new PgnDocument();
        doc.setHeaders(view?.headers);
        setPgn(doc);
        setFileName(view?.file?.fileName || view?.title || "Untitled");
        setSelectedFileType(view?.file?.fileType || "Analysis");
        // Re-sync the form when switching documents/games, when the metadata
        // changes elsewhere, or when the dialog opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view?.id, view?.games?.index, headersKey, saveOpen]);

    const set = (field) => (value) =>
        setPgn((prev) => {
            const next = prev.clone();
            next[field] = value;
            return next;
        });

    const handleModalSave = async () => {
        await workbench.saveActive({
            headers: pgn.toHeaders(),
            name: fileName.trim() || "Untitled",
            fileType: selectedFileType,
            asNew: mode === "saveAs" || !view?.path,
        });
        setSaveOpen(false);
    };

    const handleQuickSave = async () => {
        if (!view?.path || mode === "saveAs") {
            setSaveOpen(true);
            return;
        }
        await workbench.saveActive();
    };

    return (
        <>
            <div className="option save" onClick={handleQuickSave}>
                {mode === "saveAs" ? "Save As" : "Save"}
            </div>
            <SaveModal
                saveOpen={saveOpen}
                closeSave={() => setSaveOpen(false)}
                pgn={pgn}
                set={set}
                fileName={fileName}
                setFileName={setFileName}
                selectedFileType={selectedFileType}
                setSelectedFileType={setSelectedFileType}
                handleModalSave={handleModalSave}
                terminationOptions={
                    TERMINATIONS_BY_RESULT[pgn.result] || TERMINATIONS_BY_RESULT[""]
                }
                hasReviewAnalysis={(view?.review?.moves?.length ?? 0) > 0}
                workbench={workbench}
            />
        </>
    );
}

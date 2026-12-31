import { useEffect, useState } from "react";
import Modal from "../Components/OptionsBar/Modal.jsx";
import PgnDocument from "../Documents/PgnDocument.jsx";
import PgnFields, { TERMINATIONS_BY_RESULT } from "./PgnFields";

export default function GameInfoModal({
    open,
    onClose,
    view,
    workbench,
    onApply,
}) {
    const [pgn, setPgn] = useState(() => {
        const doc = new PgnDocument();
        doc.setHeaders(view?.headers);
        return doc;
    });

    const headersKey = JSON.stringify(view?.headers ?? {});

    useEffect(() => {
        if (!open) return;
        const doc = new PgnDocument();
        doc.setHeaders(view?.headers);
        setPgn(doc);
        // Only resync when the dialog opens or the active game changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, view?.id, view?.games?.index, headersKey]);

    const set = (field) => (value) =>
        setPgn((prev) => {
            const next = prev.clone();
            next[field] = value;
            return next;
        });

    const handleApply = () => {
        onApply?.(pgn.toHeaders());
        onClose?.();
    };

    return (
        <Modal
            className="long"
            open={open}
            onClose={onClose}
            title="Game Information"
            footer={
                <div className="modal-footer-actions">
                    <button
                        type="button"
                        className="modal-btn secondary"
                        onClick={onClose}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="modal-btn primary"
                        onClick={handleApply}
                    >
                        Apply Changes
                    </button>
                </div>
            }
        >
            <PgnFields
                pgn={pgn}
                set={set}
                workbench={workbench}
                terminationOptions={
                    TERMINATIONS_BY_RESULT[pgn.result] ??
                    TERMINATIONS_BY_RESULT[""]
                }
            />
        </Modal>
    );
}

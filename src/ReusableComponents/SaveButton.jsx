import { useEffect, useRef, useState } from "react";
import "../Components/OptionsBar/OptionsBar.css";
import Modal from "../Components/OptionsBar/Modal.jsx";
import PgnDocument from "../Documents/PgnDocument.jsx";
import Field from "./Field";
import TextField from "./TextField";
import SelectField from "./SelectField";

function SuggestionField({
    label,
    id,
    value,
    onChange,
    workbench,
    field,
    type = "text",
}) {
    const [suggestions, setSuggestions] = useState([]);
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const requestRef = useRef(0);
    const timerRef = useRef(null);

    useEffect(() => {
        const close = (event) => {
            if (wrapRef.current && !wrapRef.current.contains(event.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", close);
        return () => {
            document.removeEventListener("mousedown", close);
            window.clearTimeout(timerRef.current);
        };
    }, []);

    const loadSuggestions = (text, delay = 0) => {
        if (!workbench?.selectedDatabase) {
            setSuggestions([]);
            return;
        }
        const requestId = ++requestRef.current;
        window.clearTimeout(timerRef.current);
        const run = async () => {
            const results = await workbench.fieldSuggestions(field, text, 15);
            if (requestId !== requestRef.current) return;
            setSuggestions(Array.isArray(results) ? results : []);
        };
        if (delay > 0) {
            timerRef.current = window.setTimeout(run, delay);
        } else {
            void run();
        }
    };

    const handleFocus = () => {
        setOpen(true);
        loadSuggestions(value ?? "");
    };

    const handleChange = (event) => {
        const next = event.target.value;
        onChange(next);
        setOpen(true);
        loadSuggestions(next, 180);
    };

    const choose = (suggestion) => {
        requestRef.current++;
        window.clearTimeout(timerRef.current);
        onChange(suggestion);
        setSuggestions([]);
        setOpen(false);
    };

    return (
        <div className="suggestion-field" ref={wrapRef}>
            <Field label={label} id={id}>
                <div className="suggestion-input-wrap">
                    <input
                        type={type}
                        id={id}
                        value={value ?? ""}
                        onChange={handleChange}
                        onFocus={handleFocus}
                        onKeyDown={(event) => {
                            if (event.key === "Escape") setOpen(false);
                        }}
                        autoComplete="off"
                        {...(type === "number" ? { min: 1 } : {})}
                    />
                    {open && suggestions.length > 0 && (
                        <div className="suggestion-list" role="listbox">
                            {suggestions.map((suggestion) => (
                                <button
                                    type="button"
                                    key={suggestion}
                                    className="suggestion-item"
                                    role="option"
                                    onMouseDown={(event) =>
                                        event.preventDefault()
                                    }
                                    onClick={() => choose(suggestion)}
                                >
                                    {suggestion}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </Field>
        </div>
    );
}

const TITLES = [
    "None",
    "GM",
    "IM",
    "NM",
    "FM",
    "CM",
    "WGM",
    "WIM",
    "WFM",
    "WCM",
];

const TERMINATIONS_BY_RESULT = {
    "1-0": ["Checkmate", "Resignation", "Timeout / Forfeit", "Abortion"],
    "0-1": ["Checkmate", "Resignation", "Timeout / Forfeit", "Abortion"],
    "½-½": [
        "Stalemate",
        "Dead Position",
        "Mutual Agreement",
        "Threefold Repetition",
        "50 Move Rule",
    ],
    "": [
        "Checkmate",
        "Resignation",
        "Timeout / Forfeit",
        "Abortion",
        "Stalemate",
        "Dead Position",
        "Mutual Agreement",
        "Threefold Repetition",
        "50 Move Rule",
    ],
};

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
                <>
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
                </>
            }
        >
            {hasReviewAnalysis && (
                <div className="save-analysis-note">
                    Stockfish review annotations will be saved in this PGN.
                </div>
            )}
            <div className="form-section">
                <h4>Players</h4>
                <div className="player-data-container">
                    <div className="white-data">
                        <SuggestionField label="White Name" id="white-name" value={pgn.whiteName} onChange={set("whiteName")} workbench={workbench} field="white" />
                        <TextField label="Elo" id="white-elo" value={pgn.whiteElo} onChange={set("whiteElo")} />
                        <SelectField label="Title" id="white-title" value={pgn.whiteTitle} onChange={set("whiteTitle")} options={TITLES} />
                        <TextField label="FIDE ID" id="white-fide-id" value={pgn.whiteFideId} onChange={set("whiteFideId")} />
                        <TextField label="National ID" id="white-national-id" value={pgn.whiteNationalId} onChange={set("whiteNationalId")} />
                    </div>
                    <div className="black-data">
                        <SuggestionField label="Black Name" id="black-name" value={pgn.blackName} onChange={set("blackName")} workbench={workbench} field="black" />
                        <TextField label="Elo" id="black-elo" value={pgn.blackElo} onChange={set("blackElo")} />
                        <SelectField label="Title" id="black-title" value={pgn.blackTitle} onChange={set("blackTitle")} options={TITLES} />
                        <TextField label="FIDE ID" id="black-fide-id" value={pgn.blackFideId} onChange={set("blackFideId")} />
                        <TextField label="National ID" id="black-national-id" value={pgn.blackNationalId} onChange={set("blackNationalId")} />
                    </div>
                </div>
            </div>
            <div className="form-section">
                <h4>Game Info</h4>
                <div className="general-data-container">
                    <TextField label="Time Control" id="time-control" value={pgn.timeControl} onChange={set("timeControl")} />
                    <TextField label="Date Played" id="date-played" type="date" value={pgn.date} onChange={set("date")} />
                    <SelectField label="Result" id="result" value={pgn.result} onChange={set("result")} options={["1-0", "0-1", "½-½"]} />
                    <SelectField label="Termination" id="termination" value={pgn.termination} onChange={set("termination")} options={terminationOptions} />
                    <SuggestionField label="Site" id="site" value={pgn.site} onChange={set("site")} workbench={workbench} field="site" />
                    <SuggestionField label="Event" id="event" value={pgn.event} onChange={set("event")} workbench={workbench} field="event" />
                    <SuggestionField label="ECO" id="eco" value={pgn.eco} onChange={set("eco")} workbench={workbench} field="eco" />
                    <SuggestionField label="Opening" id="opening" value={pgn.opening} onChange={set("opening")} workbench={workbench} field="opening" />
                    <TextField label="Round" id="round" type="number" value={pgn.round} onChange={set("round")} />
                    <TextField label="Board #" id="board" type="number" value={pgn.board} onChange={set("board")} />
                    <TextField label="Annotator" id="annotator" value={pgn.annotator} onChange={set("annotator")} />
                    <TextField label="Game ID" id="game-id" value={pgn.gameId} onChange={set("gameId")} />
                </div>
            </div>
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

    useEffect(() => {
        const doc = new PgnDocument();
        doc.setHeaders(view?.headers);
        setPgn(doc);
        setFileName(view?.file?.fileName || view?.title || "Untitled");
        setSelectedFileType(view?.file?.fileType || "Analysis");
        // Re-sync the form when switching documents or games within a PGN.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view?.id, view?.games?.index]);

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
        await workbench.saveActive({ headers: pgn.toHeaders() });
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

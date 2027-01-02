import { useEffect, useMemo, useRef, useState } from "react";
import { backend } from "../Workbench/Services/backend";
import { Commands } from "../Workbench/Commands";
import {
    FAILED_PUZZLE_SET_ID,
    getPuzzleSetList,
    usePuzzleLibraryStore,
} from "../Documents/PuzzleStore";

function flattenFiles(node, acc = []) {
    if (!node) return acc;
    if (node.isDirectory) {
        for (const child of node.children) flattenFiles(child, acc);
    } else {
        acc.push(node);
    }
    return acc;
}

function scoreMatch(item, term, tokens) {
    if (!term) return 1;
    const label = item.label.toLowerCase();
    const haystack = item.searchText;
    for (const token of tokens) {
        if (!haystack.includes(token)) return 0;
    }
    if (label === term) return 100;
    if (label.startsWith(term)) return 80;
    if (label.includes(term)) return 60;
    return 30;
}

export default function QuickOpen({ state, workbench }) {
    const [query, setQuery] = useState("");
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [files, setFiles] = useState([]);
    const inputRef = useRef(null);
    const puzzleLibrary = usePuzzleLibraryStore();

    useEffect(() => {
        let active = true;
        if (!state.workspaceRoot) return;
        backend
            .listDirectory(state.workspaceRoot)
            .then((tree) => {
                if (active) setFiles(flattenFiles(tree));
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [state.workspaceRoot, state.explorerRevision]);

    useEffect(() => {
        inputRef.current?.focus();
        setQuery("");
        setSelectedIndex(0);
    }, []);

    const commands = useMemo(() => {
        const view = state.view;
        const hasBoard = !!view?.board;
        const editableBoard = hasBoard && view?.type !== "training";
        const training = view?.type === "training" ? view.training : null;
        const mode = training?.mode;
        const trainColor =
            view?.type === "repertoire"
                ? view.colorChoice ?? "w"
                : view?.board?.orientation === "b"
                  ? "b"
                  : "w";
        const dispatch = (type, payload) => workbench.dispatch(type, payload);
        const list = [
            {
                id: "file.new-analysis",
                category: "File",
                label: "New Analysis Tab",
                keywords: "board document pgn",
                run: () => workbench.newAnalysisTab(),
            },
            {
                id: "file.new-repertoire",
                category: "File",
                label: "New Repertoire Tab",
                keywords: "opening training",
                run: () => workbench.newRepertoireTab(),
            },
            {
                id: "file.open",
                category: "File",
                label: "Open File...",
                keywords: "pgn rpgn dbpgn browse",
                shortcut: "Ctrl+O",
                run: () => workbench.openWithDialog(),
            },
            {
                id: "file.save",
                category: "File",
                label: "Save",
                keywords: "write document",
                shortcut: "Ctrl+S",
                disabled: !hasBoard,
                run: () => workbench.saveActive(),
            },
            {
                id: "file.save-as",
                category: "File",
                label: "Save As...",
                keywords: "write export document",
                disabled: !hasBoard,
                run: () => workbench.saveAsWithDialog(),
            },
            {
                id: "file.close",
                category: "File",
                label: "Close Editor",
                keywords: "tab close",
                shortcut: "Ctrl+W",
                disabled: !state.activeTabId,
                run: () =>
                    state.activeTabId && workbench.closeTab(state.activeTabId),
            },
            {
                id: "file.import-external",
                category: "Import",
                label: "Import Games from Chess.com / Lichess...",
                keywords: "online fetch download external",
                run: () => workbench.setExternalImportOpen(true),
            },
            {
                id: "file.databases",
                category: "Database",
                label: "Databases...",
                keywords: "manager sqlite n64db create open",
                run: () => workbench.setDatabaseManagerOpen(true),
            },
            {
                id: "edit.copy-pgn",
                category: "Edit",
                label: "Copy PGN",
                keywords: "clipboard export",
                disabled: !hasBoard,
                run: () => workbench.copyActivePgn(),
            },
            {
                id: "edit.copy-fen",
                category: "Edit",
                label: "Copy FEN",
                keywords: "clipboard position",
                disabled: !hasBoard,
                run: () => workbench.copyActiveFen(),
            },
            {
                id: "edit.paste-pgn",
                category: "Edit",
                label: "Paste PGN into Current Analysis",
                keywords: "clipboard import games",
                disabled:
                    view?.type !== "analysis" && view?.type !== "review",
                run: () => workbench.pastePgnToActive(),
            },
            {
                id: "feature.puzzle",
                category: "Training",
                label: "New Puzzle Trainer",
                keywords: "tactics puzzle solve",
                run: () => workbench.startPuzzle(),
            },
            {
                id: "puzzle.create-from-analysis",
                category: "Puzzle",
                label: "Create Puzzle from Analysis Position...",
                keywords: "tactics add custom new",
                run: () => workbench.openPuzzleCreateModal(),
            },
            {
                id: "puzzle.lichess-next",
                category: "Puzzle",
                label: "Fetch Next Lichess Puzzle",
                keywords: "online api next tactics",
                run: () => workbench.fetchNextLichessPuzzle(),
            },
            {
                id: "puzzle.lichess-batch",
                category: "Puzzle",
                label: "Download Lichess Puzzle Batch (Mixed)",
                keywords: "online api download bulk",
                run: () =>
                    workbench.downloadLichessPuzzleBatch({ angle: "mix" }),
            },
            {
                id: "puzzle.review-failed",
                category: "Puzzle",
                label: "Review Failed Puzzles",
                keywords: "mistakes missed retry",
                run: () => workbench.reviewFailedPuzzles(),
            },
            ...getPuzzleSetList(puzzleLibrary).map((set) => ({
                id: `puzzle.set.${set.id}`,
                category: "Puzzle Sets",
                label: `Puzzle Set: ${set.name}`,
                keywords: `puzzle set ${set.id} ${set.kind}`,
                run: () => {
                    if (mode === "puzzle") {
                        workbench.setPuzzleSet(set.id);
                    } else {
                        workbench.startPuzzle({ setId: set.id });
                    }
                },
            })),
            {
                id: "feature.square-drill",
                category: "Training",
                label: "New Square Click Drill",
                keywords: "board coordinates speed drill",
                run: () => workbench.startSquareDrill(),
            },
            {
                id: "feature.blindfold-story",
                category: "Training",
                label: "New Blindfold Story (Random Database Game)",
                keywords: "memory listen narration",
                run: () => workbench.startBlindfoldStory({ random: true }),
            },
            {
                id: "feature.train-dialog",
                category: "Training",
                label: "Train from File...",
                keywords: "repertoire open document",
                run: () => workbench.startTrainingFromDialog(),
            },
            {
                id: "feature.train-current",
                category: "Training",
                label: "Train Current Position",
                keywords: "repertoire practice line",
                disabled: !hasBoard || !!training,
                run: () =>
                    dispatch(Commands.REQUEST_TRAINING, {
                        userColor: trainColor,
                    }),
            },
            {
                id: "feature.play-engine",
                category: "Training",
                label: "Play vs Stockfish",
                keywords: "engine game computer play",
                disabled: !editableBoard,
                run: () => workbench.startPlayVsEngine(),
            },
            {
                id: "feature.play-line",
                category: "Training",
                label: "Play Current Line vs Stockfish",
                keywords: "engine game line practice",
                disabled: !editableBoard,
                run: () => workbench.startPlayLineFromNode(),
            },
            {
                id: "feature.review",
                category: "Analysis",
                label: "Open Game Review",
                keywords: "engine evaluate accuracy blunder",
                disabled: !editableBoard,
                run: () => workbench.openReview(),
            },
            {
                id: "analysis.toggle-engine",
                category: "Analysis",
                label: "Toggle Stockfish Analysis",
                keywords: "engine evaluate stockfish",
                disabled: !hasBoard,
                run: () => dispatch(Commands.ENGINE_TOGGLE),
            },
            {
                id: "view.sidebar",
                category: "View",
                label: "Toggle Primary Side Bar",
                keywords: "hide show sidebar",
                shortcut: "Ctrl+B",
                run: () => workbench.toggleSidebar(),
            },
            {
                id: "view.explorer",
                category: "View",
                label: "Show Explorer",
                keywords: "files sidebar workspace",
                run: () => workbench.setSidebarView("explorer"),
            },
            {
                id: "view.search",
                category: "View",
                label: "Show Search",
                keywords: "find files sidebar",
                run: () => workbench.setSidebarView("search"),
            },
            {
                id: "view.database-search",
                category: "View",
                label: "Show Database Search",
                keywords: "games sqlite sidebar",
                run: () => workbench.setSidebarView("database"),
            },
            {
                id: "view.editors",
                category: "View",
                label: "Show Open Editors",
                keywords: "tabs sidebar",
                run: () => workbench.setSidebarView("editors"),
            },
            {
                id: "view.panel",
                category: "View",
                label: "Toggle Output Panel",
                keywords: "logs bottom",
                shortcut: "Ctrl+J",
                run: () => workbench.togglePanel(),
            },
            {
                id: "view.panel-output",
                category: "View",
                label: "Show Output Panel",
                keywords: "logs bottom",
                run: () => workbench.setPanelView("output"),
            },
            {
                id: "view.settings",
                category: "View",
                label: "Settings...",
                keywords: "preferences board engine",
                shortcut: "Ctrl+,",
                run: () => workbench.setSettingsOpen(true),
            },
            {
                id: "nav.previous",
                category: "Navigate",
                label: "Previous Move",
                keywords: "back left",
                disabled: !hasBoard,
                run: () => dispatch(Commands.NAV_PREVIOUS),
            },
            {
                id: "nav.next",
                category: "Navigate",
                label: "Next Move",
                keywords: "forward right",
                disabled: !hasBoard,
                run: () => dispatch(Commands.NAV_NEXT),
            },
            {
                id: "nav.start",
                category: "Navigate",
                label: "Go to Start Position",
                keywords: "first home",
                disabled: !hasBoard,
                run: () => dispatch(Commands.NAV_START),
            },
            {
                id: "nav.end",
                category: "Navigate",
                label: "Go to Last Position",
                keywords: "final end",
                disabled: !hasBoard,
                run: () => dispatch(Commands.NAV_END),
            },
            {
                id: "nav.undo",
                category: "Navigate",
                label: "Undo Move",
                keywords: "back",
                disabled: !hasBoard || !!training,
                run: () => dispatch(Commands.NAV_UNDO),
            },
            {
                id: "nav.flip",
                category: "Navigate",
                label: "Flip Board",
                keywords: "rotate orientation",
                shortcut: "F",
                disabled: !hasBoard,
                run: () => dispatch(Commands.FLIP_BOARD),
            },
        ];

        if (training) {
            list.push(
                {
                    id: "training.restart",
                    category: "Training",
                    label: "Restart Training Session",
                    keywords: "reset",
                    run: () => dispatch(Commands.TRAIN_RESTART),
                },
                {
                    id: "training.flip",
                    category: "Training",
                    label: "Flip Training Board",
                    keywords: "rotate orientation",
                    run: () => dispatch(Commands.FLIP_BOARD),
                },
            );
        }
        if (mode === "puzzle") {
            list.push(
                {
                    id: "puzzle.hint",
                    category: "Puzzle",
                    label: "Show Puzzle Hint",
                    keywords: "help",
                    run: () => dispatch(Commands.TRAIN_HINT),
                },
                {
                    id: "puzzle.solution",
                    category: "Puzzle",
                    label: "Show Puzzle Solution",
                    keywords: "answer",
                    run: () => dispatch(Commands.TRAIN_PUZZLE_SOLUTION),
                },
                {
                    id: "puzzle.previous",
                    category: "Puzzle",
                    label: "Previous Puzzle",
                    keywords: "back",
                    run: () => dispatch(Commands.TRAIN_PUZZLE_PREVIOUS),
                },
                {
                    id: "puzzle.restart",
                    category: "Puzzle",
                    label: "Restart Puzzle",
                    keywords: "reset",
                    run: () => dispatch(Commands.TRAIN_PUZZLE_RESTART),
                },
                {
                    id: "puzzle.next",
                    category: "Puzzle",
                    label: "Next Puzzle",
                    keywords: "forward",
                    run: () => dispatch(Commands.TRAIN_PUZZLE_NEXT),
                },
                {
                    id: "puzzle.open-analysis",
                    category: "Puzzle",
                    label: "Open Puzzle Line in Analysis Board",
                    keywords: "board study position",
                    run: () => workbench.openPuzzleInAnalysis(),
                },
            );
        } else if (mode === "blindfold-story") {
            list.push(
                {
                    id: "story.submit",
                    category: "Blindfold Story",
                    label: "Submit Story Answer",
                    keywords: "quiz check",
                    run: () => dispatch(Commands.TRAIN_STORY_SUBMIT),
                },
                {
                    id: "story.continue",
                    category: "Blindfold Story",
                    label: "Continue Story",
                    keywords: "next part play",
                    run: () => dispatch(Commands.TRAIN_STORY_CONTINUE),
                },
                {
                    id: "story.play-pause",
                    category: "Blindfold Story",
                    label: "Play / Pause Story",
                    keywords: "narrate audio",
                    run: () => dispatch(Commands.TRAIN_STORY_PLAY_PAUSE),
                },
                {
                    id: "story.step",
                    category: "Blindfold Story",
                    label: "Step Story Forward",
                    keywords: "next move",
                    run: () => dispatch(Commands.TRAIN_STORY_STEP),
                },
                {
                    id: "story.replay",
                    category: "Blindfold Story",
                    label: "Replay Last Story Move",
                    keywords: "repeat listen",
                    run: () => dispatch(Commands.TRAIN_STORY_REPLAY),
                },
            );
        } else if (mode === "engine-play") {
            list.push({
                id: "play.color-white",
                category: "Play vs Stockfish",
                label: "Play as White",
                keywords: "color side",
                run: () => dispatch(Commands.TRAIN_PLAY_SET_COLOR, { color: "w" }),
            });
            list.push({
                id: "play.color-black",
                category: "Play vs Stockfish",
                label: "Play as Black",
                keywords: "color side",
                run: () => dispatch(Commands.TRAIN_PLAY_SET_COLOR, { color: "b" }),
            });
        } else if (mode === "repertoire") {
            list.push(
                {
                    id: "repertoire.color-white",
                    category: "Repertoire Training",
                    label: "Train as White",
                    keywords: "color side",
                    run: () => dispatch(Commands.TRAIN_SET_COLOR, { color: "w" }),
                },
                {
                    id: "repertoire.color-black",
                    category: "Repertoire Training",
                    label: "Train as Black",
                    keywords: "color side",
                    run: () => dispatch(Commands.TRAIN_SET_COLOR, { color: "b" }),
                },
                {
                    id: "repertoire.color-both",
                    category: "Repertoire Training",
                    label: "Train Both Sides",
                    keywords: "color side",
                    run: () => dispatch(Commands.TRAIN_SET_COLOR, { color: "both" }),
                },
                {
                    id: "repertoire.hint",
                    category: "Repertoire Training",
                    label: "Show Training Hint",
                    keywords: "help",
                    run: () => dispatch(Commands.TRAIN_HINT),
                },
                {
                    id: "repertoire.next-line",
                    category: "Repertoire Training",
                    label: "Next Training Line",
                    keywords: "forward skip",
                    run: () => dispatch(Commands.TRAIN_NEXT_LINE),
                },
                {
                    id: "repertoire.restart-line",
                    category: "Repertoire Training",
                    label: "Restart Current Line",
                    keywords: "reset",
                    run: () => dispatch(Commands.TRAIN_RESTART_LINE),
                },
                {
                    id: "repertoire.skip-line",
                    category: "Repertoire Training",
                    label: "Skip Training Line",
                    keywords: "next",
                    run: () => dispatch(Commands.TRAIN_SKIP_LINE),
                },
            );
        } else if (mode === "square-drill") {
            list.push(
                {
                    id: "drill.start",
                    category: "Square Drill",
                    label: "Start Square Drill",
                    keywords: "begin play",
                    run: () => dispatch(Commands.TRAIN_DRILL_START),
                },
                {
                    id: "drill.reset",
                    category: "Square Drill",
                    label: "Reset Square Drill",
                    keywords: "stop restart",
                    run: () => dispatch(Commands.TRAIN_DRILL_RESET),
                },
            );
        }

        return list.map((command) => ({
            ...command,
            kind: "command",
            searchText: [
                command.label,
                command.category,
                command.keywords,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase(),
        }));
    }, [state.view, state.activeTabId, workbench]);

    const items = useMemo(() => {
        const term = query.trim().toLowerCase();
        const tokens = term.split(/\s+/).filter(Boolean);

        const scoredCommands = commands
            .map((command, index) => ({
                item: command,
                score: scoreMatch(command, term, tokens),
                index,
            }))
            .filter((entry) => entry.score > 0);

        const fileItems = files.map((file) => ({
            id: `file:${file.path}`,
            kind: "file",
            label: file.name,
            category: "File",
            path: file.path.replace(state.workspaceRoot, "").replace(/^\//, ""),
            file,
            searchText: `${file.name} ${file.path}`.toLowerCase(),
        }));
        const scoredFiles = fileItems
            .map((item, index) => ({
                item,
                score: scoreMatch(item, term, tokens),
                index,
            }))
            .filter((entry) => entry.score > 0)
            .slice(0, 40);

        let entries;
        if (!term) {
            entries = [
                ...scoredCommands,
                ...scoredFiles.map((entry) => ({ ...entry, score: 0 })),
            ];
        } else {
            entries = [...scoredCommands, ...scoredFiles].sort(
                (a, b) =>
                    b.score - a.score ||
                    (a.item.kind === b.item.kind
                        ? a.index - b.index
                        : a.item.kind === "command"
                          ? -1
                          : 1),
            );
        }
        return entries.slice(0, 80).map((entry) => entry.item);
    }, [commands, files, query, state.workspaceRoot]);

    const run = (item) => {
        if (!item || item.disabled) return;
        workbench.setQuickOpen(false);
        try {
            if (item.kind === "file") {
                workbench.openFile(item.file.path);
            } else {
                const result = item.run();
                if (result && typeof result.catch === "function") {
                    result.catch(() => {});
                }
            }
        } catch {
            // Actions report their own errors through the workbench.
        }
    };

    const safeIndex = Math.min(selectedIndex, Math.max(items.length - 1, 0));

    return (
        <div
            className="quick-open-overlay"
            onClick={() => workbench.setQuickOpen(false)}
        >
            <div className="quick-open" onClick={(e) => e.stopPropagation()}>
                <input
                    ref={inputRef}
                    type="text"
                    placeholder="Type a command or file name (Ctrl+P)"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setSelectedIndex(0);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setSelectedIndex((i) =>
                                Math.min(i + 1, Math.max(items.length - 1, 0)),
                            );
                        } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setSelectedIndex((i) => Math.max(i - 1, 0));
                        } else if (e.key === "Enter") {
                            e.preventDefault();
                            run(items[safeIndex]);
                        } else if (e.key === "Escape") {
                            workbench.setQuickOpen(false);
                        }
                    }}
                />
                <div className="quick-open-list">
                    {items.length === 0 && (
                        <div className="quick-open-empty">
                            No matching commands or files
                        </div>
                    )}
                    {items.map((item, i) => (
                        <div
                            key={item.id}
                            className={`quick-open-row ${i === safeIndex ? "active" : ""} ${item.disabled ? "disabled" : ""}`}
                            onMouseEnter={() => setSelectedIndex(i)}
                            onClick={() => run(item)}
                        >
                            <span className="quick-open-primary">
                                <span className="quick-open-kind">
                                    {item.kind === "file"
                                        ? "File"
                                        : item.category}
                                </span>
                                <span className="quick-open-name">
                                    {item.label}
                                </span>
                            </span>
                            <span className="quick-open-path">
                                {item.kind === "file"
                                    ? item.path
                                    : item.shortcut || ""}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

import { useEffect, useRef, useState } from "react";
import Icon from "./Icons";
import { Commands } from "../Workbench/Commands";

export default function TitleBar({ state, workbench, dispatch }) {
    const [openMenu, setOpenMenu] = useState(null);
    const barRef = useRef(null);

    useEffect(() => {
        const close = (e) => {
            if (barRef.current && !barRef.current.contains(e.target)) {
                setOpenMenu(null);
            }
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, []);

    const run = (fn) => {
        setOpenMenu(null);
        fn();
    };

    const menus = [
        {
            key: "file",
            label: "File",
            items: [
                { label: "New Analysis Tab", shortcut: "", action: () => workbench.newAnalysisTab() },
                { label: "New Repertoire Tab", shortcut: "", action: () => workbench.newRepertoireTab() },
                { divider: true },
                { label: "Open File...", shortcut: "Ctrl+O", action: () => workbench.openWithDialog() },
                { label: "Save", shortcut: "Ctrl+S", action: () => workbench.saveActive(), disabled: !state.view?.board },
                { label: "Save As...", shortcut: "", action: () => workbench.saveAsWithDialog(), disabled: !state.view?.board },
                { divider: true },
                { label: "Import Games from Chess.com / Lichess…", shortcut: "", action: () => workbench.setExternalImportOpen(true) },
                { label: "Databases...", shortcut: "", action: () => workbench.setDatabaseManagerOpen(true) },
                { label: "Settings...", shortcut: "Ctrl+,", action: () => workbench.setSettingsOpen(true) },
                { divider: true },
                {
                    label: "Close Editor",
                    shortcut: "Ctrl+W",
                    action: () => state.activeTabId && workbench.closeTab(state.activeTabId),
                    disabled: !state.activeTabId,
                },
            ],
        },
        {
            key: "edit",
            label: "Edit",
            items: [
                {
                    label: "Copy PGN",
                    shortcut: "",
                    action: () => workbench.copyActivePgn(),
                    disabled: !state.view?.board,
                },
                {
                    label: "Copy FEN",
                    shortcut: "",
                    action: () => workbench.copyActiveFen(),
                    disabled: !state.view?.board,
                },
                { divider: true },
                {
                    label: "Paste PGN into Current Analysis",
                    shortcut: "",
                    action: () => workbench.pastePgnToActive(),
                    disabled:
                        state.view?.type !== "analysis" &&
                        state.view?.type !== "review",
                },
            ],
        },
        {
            key: "view",
            label: "View",
            items: [
                { label: "Command Palette / Quick Open...", shortcut: "Ctrl+P", action: () => workbench.setQuickOpen(true) },
                { divider: true },
                { label: "Explorer", shortcut: "", action: () => workbench.setSidebarView("explorer") },
                { label: "Search", shortcut: "", action: () => workbench.setSidebarView("search") },
                { label: "Database Search", shortcut: "", action: () => workbench.setSidebarView("database") },
                { label: "Open Editors", shortcut: "", action: () => workbench.setSidebarView("editors") },
                { divider: true },
                { label: "Toggle Primary Side Bar", shortcut: "Ctrl+B", action: () => workbench.toggleSidebar() },
                { label: "Toggle Panel", shortcut: "Ctrl+J", action: () => workbench.togglePanel() },
            ],
        },
        {
            key: "go",
            label: "Go",
            items: [
                { label: "Previous Move", shortcut: "←", action: () => dispatch(Commands.NAV_PREVIOUS) },
                { label: "Next Move", shortcut: "→", action: () => dispatch(Commands.NAV_NEXT) },
                { divider: true },
                { label: "Start Position", shortcut: "Home", action: () => dispatch(Commands.NAV_START) },
                { label: "Last Position", shortcut: "End", action: () => dispatch(Commands.NAV_END) },
                { divider: true },
                { label: "Flip Board", shortcut: "F", action: () => dispatch(Commands.FLIP_BOARD) },
            ],
        },
        {
            key: "train",
            label: "Train",
            items: [
                { label: "New Puzzle Trainer", shortcut: "", action: () => workbench.startPuzzle() },
                { label: "New Square Click Drill", shortcut: "", action: () => workbench.startSquareDrill() },
                { label: "New Blindfold Story (Random DB Game)", shortcut: "", action: () => workbench.startBlindfoldStory({ random: true }) },
                { divider: true },
                { label: "Train from File...", shortcut: "", action: () => workbench.startTrainingFromDialog() },
                {
                    label: "Train Current Position",
                    shortcut: "",
                    action: () =>
                        dispatch(Commands.REQUEST_TRAINING, {
                            userColor:
                                state.view?.type === "repertoire"
                                    ? state.view?.colorChoice ?? "w"
                                    : state.view?.board?.orientation === "b"
                                      ? "b"
                                      : "w",
                        }),
                    disabled: !state.view?.board || state.view?.type === "training",
                },
                { label: "Play vs Stockfish", shortcut: "", action: () => workbench.startPlayVsEngine(), disabled: !state.view?.board || state.view?.type === "training" },
                { label: "Play Current Line vs Stockfish", shortcut: "", action: () => workbench.startPlayLineFromNode(), disabled: !state.view?.board || state.view?.type === "training" },
                { divider: true },
                { label: "Open Game Review", shortcut: "", action: () => workbench.openReview(), disabled: !state.view?.board || state.view?.type === "training" },
            ],
        },
        {
            key: "help",
            label: "Help",
            items: [
                {
                    label: "Keyboard Shortcuts",
                    action: () => {
                        workbench.setPanelView("output");
                        workbench.log(
                            "Shortcuts: Ctrl+P Quick Open, Ctrl+S Save, Ctrl+W Close Tab, Ctrl+B Sidebar, Ctrl+J Panel, ←/→ Moves, ↑/↓ Variations, Home/End Start/End, F Flip, Ctrl+Z Undo",
                        );
                    },
                },
            ],
        },
    ];

    const windowControl = async (action) => {
        try {
            const { getCurrentWindow } = await import("@tauri-apps/api/window");
            const win = getCurrentWindow();
            if (action === "minimize") await win.minimize();
            if (action === "maximize") await win.toggleMaximize();
            if (action === "close") await win.close();
        } catch {
            // Running outside the Tauri shell (e.g. plain Vite dev server).
        }
    };

    return (
        <div className="title-bar" ref={barRef} data-tauri-drag-region>
            <div className="title-bar-left">
                <div className="app-mark" title="Node64">♞</div>
                {menus.map((menu) => (
                    <div className="menu-host" key={menu.key}>
                        <div
                            className={`menu-trigger ${openMenu === menu.key ? "open" : ""}`}
                            onClick={() =>
                                setOpenMenu((prev) => (prev === menu.key ? null : menu.key))
                            }
                        >
                            {menu.label}
                        </div>
                        {openMenu === menu.key && (
                            <div className="menu-dropdown">
                                {menu.items.map((item, i) =>
                                    item.divider ? (
                                        <div key={i} className="menu-divider" />
                                    ) : (
                                        <div
                                            key={i}
                                            className={`menu-item ${item.disabled ? "disabled" : ""}`}
                                            onClick={() => !item.disabled && run(item.action)}
                                        >
                                            <span>{item.label}</span>
                                            {item.shortcut && (
                                                <span className="menu-shortcut">
                                                    {item.shortcut}
                                                </span>
                                            )}
                                        </div>
                                    ),
                                )}
                            </div>
                        )}
                    </div>
                ))}
            </div>
            <div className="title-bar-center">
                Node64{state.activeTabId ? ` — ${state.view?.title ?? ""}` : ""}
            </div>
            <div className="title-bar-right">
                <div className="window-btn" title="Minimize" onClick={() => windowControl("minimize")}>
                    <span className="win-glyph">─</span>
                </div>
                <div className="window-btn" title="Maximize" onClick={() => windowControl("maximize")}>
                    <span className="win-glyph">□</span>
                </div>
                <div className="window-btn close" title="Close" onClick={() => windowControl("close")}>
                    <Icon name="close" size={12} />
                </div>
            </div>
        </div>
    );
}

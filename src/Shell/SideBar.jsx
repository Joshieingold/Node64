import { useCallback, useEffect, useRef, useState } from "react";
import Explorer from "../Components/Explorer/Explorer";
import DatabaseSearch from "../Components/DatabaseSearch/DatabaseSearch";
import Icon from "./Icons";

const TITLES = {
    explorer: "Explorer",
    search: "Search",
    database: "Database Search",
    editors: "Open Editors",
};

const MIN_WIDTH = 180;
const MAX_WIDTH = 600;

export default function SideBar({ state, workbench }) {
    const [query, setQuery] = useState("");
    const width = state.sidebar.width ?? 250;
    const dragRef = useRef(null);
    const view = state.sidebar.view;

    const onResizeStart = useCallback(
        (event) => {
            if (event.button !== undefined && event.button !== 0) return;
            event.preventDefault();
            const startX = event.clientX;
            const startWidth = width;
            dragRef.current = { startX, startWidth };
            document.body.classList.add("resizing-sidebar");

            const onMove = (moveEvent) => {
                const drag = dragRef.current;
                if (!drag) return;
                const next = Math.min(
                    MAX_WIDTH,
                    Math.max(MIN_WIDTH, drag.startWidth + moveEvent.clientX - drag.startX),
                );
                workbench.setSidebarWidth(next);
            };
            const onUp = () => {
                dragRef.current = null;
                document.body.classList.remove("resizing-sidebar");
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
                window.removeEventListener("pointercancel", onUp);
            };
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
            window.addEventListener("pointercancel", onUp);
        },
        [width, workbench],
    );

    useEffect(
        () => () => document.body.classList.remove("resizing-sidebar"),
        [],
    );

    return (
        <div className="side-bar" style={{ width: `${width}px`, flexBasis: `${width}px` }}>
            <div className="side-bar-header">
                <span>{TITLES[view]?.toUpperCase()}</span>
                <div className="side-bar-actions">
                    <div title="Hide Side Bar" onClick={() => workbench.toggleSidebar()}>
                        <Icon name="close" size={14} />
                    </div>
                </div>
            </div>
            {view === "explorer" && (
                <Explorer
                    workbench={workbench}
                    workspaceRoot={state.workspaceRoot}
                    revision={state.explorerRevision}
                />
            )}
            {view === "search" && (
                <div className="sidebar-search">
                    <input
                        type="text"
                        placeholder="Search files by name"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        autoFocus
                    />
                    <Explorer
                        workbench={workbench}
                        workspaceRoot={state.workspaceRoot}
                        revision={state.explorerRevision}
                        searchQuery={query}
                    />
                </div>
            )}
            {view === "database" && (
                <DatabaseSearch state={state} workbench={workbench} />
            )}
            <div
                className="side-bar-resizer"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize side bar"
                title="Drag to resize side bar"
                onPointerDown={onResizeStart}
            />
            {view === "editors" && (
                <div className="open-editors-list">
                    {state.tabs.length === 0 && (
                        <div className="explorer-empty">No open editors</div>
                    )}
                    {state.tabs.map((tab) => (
                        <div
                            key={tab.id}
                            className={`open-editor-row ${state.activeTabId === tab.id ? "active" : ""}`}
                            onClick={() => workbench.activateTab(tab.id)}
                        >
                            <Icon
                                name={tab.type === "training" ? "terminal" : "files"}
                                size={14}
                            />
                            <span className="open-editor-name">{tab.title}</span>
                            {tab.dirty && <span className="dirty-dot" />}
                            <span
                                className="open-editor-close"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    workbench.closeTab(tab.id);
                                }}
                            >
                                <Icon name="close" size={12} />
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

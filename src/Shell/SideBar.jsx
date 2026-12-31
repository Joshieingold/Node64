import { useState } from "react";
import Explorer from "../Components/Explorer/Explorer";
import DatabaseSearch from "../Components/DatabaseSearch/DatabaseSearch";
import Icon from "./Icons";

const TITLES = {
    explorer: "Explorer",
    search: "Search",
    database: "Database Search",
    editors: "Open Editors",
};

export default function SideBar({ state, workbench }) {
    const [query, setQuery] = useState("");
    const view = state.sidebar.view;

    return (
        <div className="side-bar">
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

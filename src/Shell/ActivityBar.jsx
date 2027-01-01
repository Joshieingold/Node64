import Icon from "./Icons";

const VIEWS = [
    { key: "explorer", icon: "files", label: "Explorer" },
    { key: "search", icon: "search", label: "Search" },
    { key: "database", icon: "database", label: "Database Search" },
    { key: "editors", icon: "editors", label: "Open Editors" },
];

export default function ActivityBar({ state, workbench }) {
    return (
        <div className="activity-bar">
            <div className="activity-top">
                {VIEWS.map((view) => {
                    const active =
                        state.sidebar.visible && state.sidebar.view === view.key;
                    return (
                        <div
                            key={view.key}
                            className={`activity-item ${active ? "active" : ""}`}
                            title={view.label}
                            onClick={() => workbench.setSidebarView(view.key)}
                        >
                            <Icon name={view.icon} size={22} />
                        </div>
                    );
                })}
            </div>
            <div className="activity-bottom">
                <div
                    className={`activity-item ${state.panel.visible ? "active" : ""}`}
                    title="Output Panel (Ctrl+J)"
                    onClick={() => workbench.togglePanel()}
                >
                    <Icon name="terminal" size={22} />
                </div>
                <div
                    className="activity-item"
                    title="Command Palette / Quick Open (Ctrl+P)"
                    onClick={() => workbench.setQuickOpen(true)}
                >
                    <Icon name="search" size={22} />
                </div>
                <div
                    className="activity-item"
                    title="Chess Databases"
                    onClick={() => workbench.setDatabaseManagerOpen(true)}
                >
                    <Icon name="database" size={22} />
                </div>
                <div
                    className="activity-item"
                    title="Settings (Ctrl+,)"
                    onClick={() => workbench.setSettingsOpen(true)}
                >
                    <Icon name="settings" size={22} />
                </div>
            </div>
        </div>
    );
}

import { NavBar } from "./Components/Navbar/NavBar";
// PNGS
import Compass from "/Compass.png";
import DbLogo from "/Database.png";
// COMPONENETS
import ShellPanel from "./Components/ShellPanel/ShellPanel";
import "./Shell.css";
import TabBar from "./Components/TabBar/TabBar";
import { useState } from "react";
import { Tab } from "../Documents/TabManager.jsx";
import TabContent from "./Components/TabContent/TabContent";
import Explorer from "./Components/ShellPanel/Componenets/Explorer/Explorer";
import DatabaseDocument from "../Documents/DatabaseDocument.jsx";
export default function NewShell({ themeSwitch }) {
    // TAB MANAGEMENT //
    const [activeTab, setActiveTab] = useState(null);
    const [databaseConnection, setDatabaseConnection] = useState(
        new DatabaseDocument(),
    );
    let [tabs, setTabs] = useState([]);
    const createBookTab = (pageUrl) => {
        let newTab = new Tab();
        newTab.createDefault("Book");
        newTab.databaseRef = databaseConnection;
        newTab.setDatabaseReference();
        setActiveTab(newTab);
        setTabs((prev) => [...prev, newTab]);
        if (pageUrl) newTab.loadBook(pageUrl);
    };
    const createBlankTab = (type) => {
        let newTab = new Tab();
        newTab.createDefault(type);
        newTab.databaseRef = databaseConnection;
        newTab.setDatabaseReference();
        setActiveTab(newTab);
        setTabs((prev) => [...prev, newTab]);
    };
    const createAnalysisTabFromFile = (filePath) => {
        let newTab = new Tab();
        newTab.createDefault("Analysis");
        newTab.databaseRef = databaseConnection;
        newTab.setDatabaseReference();
        newTab.chessDocument.loadPgn(filePath);
        newTab.title = GetTabNameFromPath(filePath);
        setActiveTab(newTab);
        setTabs((prev) => [...prev, newTab]);
    };
    const killTab = (tabRef) => {
        setTabs((prev) => {
            const remaining = prev.filter((tab) => tab !== tabRef);
            if (activeTab === tabRef) {
                if (remaining.length > 0) {
                    setActiveTab(remaining[remaining.length - 1]);
                } else {
                    setActiveTab(null);
                }
            } else {
                if (remaining.length > 0) {
                    setActiveTab(remaining[0]);
                } else {
                    setActiveTab(null);
                }
            }
            return remaining;
        });
    };

    // DEFAULT CONSTRUCTIONS //
    const navItems = [
        {
            id: 1,
            label: "Analysis",
            clickFunc: () => createBlankTab("Analysis"),
        },
        {
            id: 2,
            label: "Repertoires",
            clickFunc: () => createBlankTab("Repertoire"),
        },
        {
            id: 3,
            label: "Database Temp",
            clickFunc: () => createBlankTab("Database"),
        },
        {
            id: 4,
            label: "Book",
            clickFunc: () =>
                createBookTab(
                    "/home/josh/Documents/repos/Node64/ChessData/Books/FirstBook.json",
                ),
        },
    ];
    const explorerRefs = {
        analysis_callback: createAnalysisTabFromFile,
    };

    const panelItems = [
        {
            id: 1,
            logo: Compass,
            content: <Explorer callbackObj={explorerRefs} />,
            toolTip: "File Explorer",
        },
        { id: 2, logo: DbLogo, toolTip: "Database Connections" },
    ];
    return (
        <div className="shell">
            <NavBar navItems={navItems} themeSwitch={themeSwitch} />
            <div className="shell-content">
                <ShellPanel panelItems={panelItems} />
                <div className="tab-data-wrapper">
                    <TabBar
                        tabArray={tabs}
                        setRef={setActiveTab}
                        activeRef={activeTab}
                        killRef={killTab}
                    />
                    <TabContent
                        activeTabRef={activeTab}
                        explorerObj={explorerRefs}
                    />
                </div>
            </div>
        </div>
    );
}
function GetTabNameFromPath(pathToFile) {
    let array = pathToFile.split("/");
    return array[array.length - 1].split(".")[0];
}

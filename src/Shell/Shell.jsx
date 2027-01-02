import "./Shell.css";
import { useWorkbench } from "../Workbench/WorkbenchContext";
import TitleBar from "./TitleBar";
import ActivityBar from "./ActivityBar";
import SideBar from "./SideBar";
import EditorArea from "./EditorArea";
import BottomPanel from "./BottomPanel";
import StatusBar from "./StatusBar";
import QuickOpen from "./QuickOpen";
import SettingsModal from "../ReusableComponents/SettingsModal/SettingsModal";
import DatabaseManager from "../Components/DatabaseManager/DatabaseManager";
import ExternalGameImportModal from "../Components/ExternalGameImport/ExternalGameImportModal";
import PuzzleCreateModal from "../Components/PuzzleCreate/PuzzleCreateModal";

export default function Shell() {
    const state = useWorkbench();
    const { workbench, dispatch } = state;

    return (
        <div className="workbench">
            <TitleBar state={state} workbench={workbench} dispatch={dispatch} />
            <div className="workbench-body">
                <ActivityBar state={state} workbench={workbench} />
                {state.sidebar.visible && (
                    <SideBar state={state} workbench={workbench} />
                )}
                <div className="workbench-center">
                    <EditorArea
                        state={state}
                        workbench={workbench}
                        dispatch={dispatch}
                    />
                    {state.panel.visible && (
                        <BottomPanel state={state} workbench={workbench} />
                    )}
                </div>
            </div>
            <StatusBar state={state} workbench={workbench} />
            {state.quickOpen && (
                <QuickOpen state={state} workbench={workbench} />
            )}
            <SettingsModal
                open={state.settingsOpen}
                onClose={() => workbench.setSettingsOpen(false)}
                workbench={workbench}
                databases={state.databases}
                selectedDatabase={state.selectedDatabase}
            />
            <DatabaseManager
                open={state.databaseManagerOpen}
                onClose={() => workbench.setDatabaseManagerOpen(false)}
                workbench={workbench}
                databases={state.databases}
                selectedDatabase={state.selectedDatabase}
                importing={state.databaseImporting}
            />
            <ExternalGameImportModal
                open={state.externalImportOpen}
                onClose={() => workbench.setExternalImportOpen(false)}
                workbench={workbench}
                databases={state.databases}
                selectedDatabase={state.selectedDatabase}
            />
            <PuzzleCreateModal
                open={state.puzzleCreateOpen}
                onClose={() => workbench.setPuzzleCreateOpen(false)}
                workbench={workbench}
                puzzleCreate={state.puzzleCreate}
            />
        </div>
    );
}

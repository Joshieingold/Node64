import {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useSyncExternalStore,
} from "react";
import { Workbench } from "./Workbench";
import { useWorkbenchShortcuts } from "./useWorkbenchShortcuts";

const WorkbenchContext = createContext(null);

export function WorkbenchProvider({ children }) {
    const workbench = useMemo(() => new Workbench(), []);
    useEffect(() => {
        workbench.initialize();
    }, [workbench]);
    useWorkbenchShortcuts(workbench);
    return (
        <WorkbenchContext.Provider value={workbench}>
            {children}
        </WorkbenchContext.Provider>
    );
}

export function useWorkbench() {
    const workbench = useContext(WorkbenchContext);
    if (!workbench) {
        throw new Error("useWorkbench must be used inside WorkbenchProvider");
    }
    const state = useSyncExternalStore(
        workbench.subscribe,
        workbench.getSnapshot,
    );
    return {
        ...state,
        workbench,
        dispatch: workbench.dispatch,
    };
}

import { useEffect } from "react";
import { Commands } from "./Commands";
import { updateTrainingPreferences } from "./trainingPreferences";

export function useWorkbenchShortcuts(workbench) {
    useEffect(() => {
        const handleKeyDown = (event) => {
            const target = event.target;
            const isEditing =
                target instanceof HTMLElement &&
                (target.isContentEditable ||
                    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
            const mod = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();

            if (event.key === "Escape") {
                if (workbench.quickOpen) workbench.setQuickOpen(false);
                if (workbench.settingsOpen) workbench.setSettingsOpen(false);
                if (workbench.databaseManagerOpen) {
                    workbench.setDatabaseManagerOpen(false);
                }
                if (workbench.externalImportOpen) {
                    workbench.setExternalImportOpen(false);
                }
                return;
            }
            if (isEditing) return;

            if (mod && key === "p") {
                event.preventDefault();
                workbench.setQuickOpen(true);
                return;
            }
            if (mod && key === "s") {
                event.preventDefault();
                workbench.saveActive();
                return;
            }
            if (mod && key === "w") {
                event.preventDefault();
                if (workbench.activeTabId) workbench.closeTab(workbench.activeTabId);
                return;
            }
            if (mod && key === "b") {
                event.preventDefault();
                workbench.toggleSidebar();
                return;
            }
            if (mod && key === "j") {
                event.preventDefault();
                workbench.togglePanel();
                return;
            }
            if (mod && key === ",") {
                event.preventDefault();
                workbench.setSettingsOpen(true);
                return;
            }
            if (!mod && key === "t") {
                event.preventDefault();
                updateTrainingPreferences({ typingMoves: true });
                requestAnimationFrame(() => {
                    window.dispatchEvent(
                        new CustomEvent("node64:focus-move-input"),
                    );
                });
                return;
            }
            if (mod && key === "z") {
                event.preventDefault();
                workbench.dispatch(Commands.NAV_UNDO);
                return;
            }

            switch (event.key) {
                case "ArrowLeft":
                    workbench.dispatch(Commands.NAV_PREVIOUS);
                    break;
                case "ArrowRight":
                    workbench.dispatch(Commands.NAV_NEXT);
                    break;
                case "ArrowUp":
                    event.preventDefault();
                    workbench.dispatch(Commands.NAV_CYCLE_VARIATION, { direction: -1 });
                    break;
                case "ArrowDown":
                    event.preventDefault();
                    workbench.dispatch(Commands.NAV_CYCLE_VARIATION, { direction: 1 });
                    break;
                case "Home":
                    workbench.dispatch(Commands.NAV_START);
                    break;
                case "End":
                    workbench.dispatch(Commands.NAV_END);
                    break;
                case "f":
                case "F":
                    workbench.dispatch(Commands.FLIP_BOARD);
                    break;
                default:
                    break;
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [workbench]);
}

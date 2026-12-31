import { useEffect } from "react";
import "./App.css";
import Shell from "./Shell/Shell";
import { WorkbenchProvider } from "./Workbench/WorkbenchContext";
import { unlockMoveAudio } from "./Documents/Utils/MoveSounds";

export default function App() {
    useEffect(() => {
        const unlock = () => unlockMoveAudio();
        const events = ["pointerdown", "mousedown", "touchstart", "keydown"];
        for (const eventName of events) {
            window.addEventListener(eventName, unlock, true);
        }
        return () => {
            for (const eventName of events) {
                window.removeEventListener(eventName, unlock, true);
            }
        };
    }, []);

    return (
        <WorkbenchProvider>
            <Shell />
        </WorkbenchProvider>
    );
}

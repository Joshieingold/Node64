import "./App.css";
import Shell from "./Shell/Shell";
import { WorkbenchProvider } from "./Workbench/WorkbenchContext";

export default function App() {
    return (
        <WorkbenchProvider>
            <Shell />
        </WorkbenchProvider>
    );
}

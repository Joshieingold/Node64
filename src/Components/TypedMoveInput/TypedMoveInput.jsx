import { useEffect, useRef } from "react";
import "./TypedMoveInput.css";
import { useTrainingPreferences } from "../../Workbench/trainingPreferences";

/**
 * Compact move textbox shared by every board view. The feature is disabled by
 * default and can be toggled in Settings (or via the command palette). Press
 * Enter to submit; there is deliberately no Play button. Pressing T focuses
 * the input from anywhere in the active view.
 */
export default function TypedMoveInput({
    onSubmit,
    disabled = false,
    error = "",
    placeholder = "Type a move (SAN or coordinates)",
    focusKey = "typed-move-input",
}) {
    const { preferences } = useTrainingPreferences();
    const inputRef = useRef(null);
    const enabled = preferences.typingMoves;
    const actuallyDisabled = !enabled || disabled;

    useEffect(() => {
        const handleFocus = (event) => {
            if (event.detail && event.detail !== focusKey) return;
            const input = inputRef.current;
            if (!input || input.disabled) return;
            input.focus();
            input.select();
        };
        window.addEventListener("node64:focus-move-input", handleFocus);
        return () =>
            window.removeEventListener("node64:focus-move-input", handleFocus);
    }, [focusKey]);

    const handleSubmit = (event) => {
        event.preventDefault();
        if (actuallyDisabled) return;
        const value = inputRef.current?.value?.trim() ?? "";
        if (!value) return;
        onSubmit?.(value);
        if (inputRef.current) inputRef.current.value = "";
    };

    return (
        <form
            className="typed-move-input-row"
            onSubmit={handleSubmit}
            aria-label="Typed move input"
        >
            <input
                ref={inputRef}
                type="text"
                className="typed-move-input"
                aria-label="Type a move"
                placeholder={
                    enabled
                        ? placeholder
                        : "Typed moves off — enable in Settings or command palette"
                }
                disabled={actuallyDisabled}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        event.currentTarget.blur();
                    }
                }}
            />
            <span
                className={`typed-move-status${error ? " error" : ""}`}
                role={error ? "alert" : undefined}
                title={error || undefined}
            >
                {error || (enabled ? "Enter ↵" : "T")}
            </span>
        </form>
    );
}

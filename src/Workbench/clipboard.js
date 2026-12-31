/**
 * Clipboard helpers that work in the Tauri webview and fall back to a hidden
 * textarea when the async Clipboard API is unavailable.
 */

export async function copyText(text) {
    const value = String(text ?? "");
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(value);
            return true;
        } catch {
            // Fall through to the legacy path.
        }
    }
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
        ok = document.execCommand("copy");
    } catch {
        ok = false;
    }
    document.body.removeChild(textarea);
    if (!ok) throw new Error("Clipboard copy is not available");
    return true;
}

export async function readText() {
    if (navigator.clipboard?.readText) {
        return await navigator.clipboard.readText();
    }
    throw new Error("Clipboard paste is not available");
}

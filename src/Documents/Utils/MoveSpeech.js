import { backend } from "../../Workbench/Services/backend";

const PIECE_NAMES = {
    K: "King",
    Q: "Queen",
    R: "Rook",
    B: "Bishop",
    N: "Knight",
};

/** Convert a SAN move into a short phrase suitable for text-to-speech. */
export function moveSpeechText({ san, color } = {}) {
    const raw = String(san ?? "").trim();
    if (!raw) return "";
    const colorLabel = color === "b" ? "Black" : color === "w" ? "White" : "";
    const clean = raw.replace(/[+#]/g, "");

    let phrase;
    if (/^O-O-O$/i.test(clean)) {
        phrase = "castles queenside";
    } else if (/^O-O$/i.test(clean)) {
        phrase = "castles kingside";
    } else {
        const promotion = clean.match(/=([QRBN])/);
        const withoutPromo = clean.replace(/=[QRBN]/, "");
        const destination = withoutPromo.match(/[a-h][1-8](?!.*[a-h][1-8])/)?.[0]
            ?? withoutPromo.slice(-2);
        const capture = withoutPromo.includes("x");
        const pieceLetter = /^[KQRBN]/.test(withoutPromo)
            ? withoutPromo[0]
            : null;
        const pieceName = pieceLetter ? PIECE_NAMES[pieceLetter] : "Pawn";
        if (capture) {
            phrase = `${pieceName} takes ${destination}`;
        } else {
            phrase = `${pieceName} to ${destination}`;
        }
        if (promotion) {
            phrase += `, promotes to ${PIECE_NAMES[promotion[1]] ?? "queen"}`;
        }
    }

    return colorLabel ? `${colorLabel}: ${phrase}` : phrase;
}

function isTauriRuntime() {
    return (
        typeof window !== "undefined" &&
        typeof window.__TAURI_INTERNALS__?.invoke === "function"
    );
}

function webSpeechAvailable() {
    return (
        typeof window !== "undefined" &&
        typeof window.speechSynthesis !== "undefined" &&
        typeof window.SpeechSynthesisUtterance !== "undefined"
    );
}

export function speechAvailable() {
    return isTauriRuntime() || webSpeechAvailable();
}

let speechGeneration = 0;

function speakWithWebSpeech(text) {
    if (!webSpeechAvailable()) return false;
    try {
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.rate = 1.05;
        utterance.pitch = 1;
        window.speechSynthesis.speak(utterance);
        return true;
    } catch {
        return false;
    }
}

export function speakText(text) {
    if (!text) return false;
    const generation = ++speechGeneration;

    if (isTauriRuntime()) {
        // Tauri webviews often have no Web Speech voices, so speak natively
        // through the Rust backend and only fall back to Web Speech on error.
        backend
            .n64SpeakText(text)
            .then(() => true)
            .catch(() => {
                if (generation === speechGeneration) {
                    speakWithWebSpeech(text);
                }
            });
        return true;
    }

    return speakWithWebSpeech(text);
}

export function stopSpeech() {
    speechGeneration++;
    if (isTauriRuntime()) {
        backend.n64StopSpeech().catch(() => {});
    }
    if (webSpeechAvailable()) {
        try {
            window.speechSynthesis.cancel();
        } catch {
            // Ignore speech cancellation failures.
        }
    }
}

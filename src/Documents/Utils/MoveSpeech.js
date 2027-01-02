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
let audioContext = null;
let currentSource = null;

function decodeBase64(base64) {
    if (typeof atob === "function") {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
    }
    if (typeof Buffer !== "undefined") {
        const buffer = Buffer.from(base64, "base64");
        return buffer.buffer.slice(
            buffer.byteOffset,
            buffer.byteOffset + buffer.byteLength,
        );
    }
    throw new Error("No base64 decoder available");
}

function getAudioContext() {
    const Ctor =
        typeof window !== "undefined"
            ? window.AudioContext ?? window.webkitAudioContext
            : null;
    if (!Ctor) return null;
    if (!audioContext || audioContext.state === "closed") {
        audioContext = new Ctor();
    }
    return audioContext;
}

function stopWebAudio() {
    if (currentSource) {
        try {
            currentSource.stop();
        } catch {
            // Source may already have ended.
        }
        currentSource = null;
    }
}

async function speakWavBase64(base64, generation) {
    if (!base64 || generation !== speechGeneration) return;
    const context = getAudioContext();
    if (!context) {
        throw new Error("Web Audio is unavailable");
    }
    if (context.state === "suspended") {
        await context.resume().catch(() => {});
    }
    const bytes = decodeBase64(base64);
    const audioBuffer = await context.decodeAudioData(bytes);
    if (generation !== speechGeneration) return;
    stopWebAudio();
    const source = context.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(context.destination);
    source.onended = () => {
        if (currentSource === source) currentSource = null;
    };
    currentSource = source;
    source.start();
}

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
        // The Rust backend embeds the eSpeak NG engine and returns WAV audio
        // that is played through Web Audio. Fall back to Web Speech only when
        // synthesis or decoding fails.
        stopWebAudio();
        backend
            .n64SpeakText(text)
            .then((wav) => speakWavBase64(wav, generation))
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
    stopWebAudio();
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

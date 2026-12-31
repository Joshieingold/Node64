const SOUND_URLS = {
    move: "/Move.mp3",
    capture: "/Capture.mp3",
    notify: "/GenericNotify.mp3",
};

const audioElements = new Map();

function getAudio(kind) {
    if (typeof window === "undefined" || typeof window.Audio !== "function") {
        return null;
    }
    if (!audioElements.has(kind)) {
        const audio = new window.Audio(SOUND_URLS[kind]);
        audio.preload = "auto";
        audioElements.set(kind, audio);
    }
    return audioElements.get(kind);
}

/**
 * Preload the sound files on the first user gesture so they are ready as
 * soon as a move is committed at the end of a drag or click.
 */
export function unlockMoveAudio() {
    for (const kind of Object.keys(SOUND_URLS)) {
        getAudio(kind);
    }
}

function playSound(kind) {
    const audio = getAudio(kind);
    if (!audio) return;
    try {
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise?.catch) promise.catch(() => {});
    } catch {
        // Audio is best-effort; never interrupt play.
    }
}

export function isCaptureMove(move) {
    if (!move) return false;
    if (move.captured) return true;
    const flags = String(move.flags ?? "");
    return flags.includes("c") || flags.includes("e");
}

export function isMateMove(move) {
    if (!move) return false;
    return String(move.san ?? "").includes("#");
}

export function playMoveSound({ capture = false, mate = false } = {}) {
    if (mate) {
        playSound("notify");
        return;
    }
    playSound(capture ? "capture" : "move");
}

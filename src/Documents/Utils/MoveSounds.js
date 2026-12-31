let audioContext = null;
let fallbackPlayers = null;

function getAudioContext() {
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctor) return null;
    if (!audioContext) {
        try {
            audioContext = new Ctor();
        } catch {
            return null;
        }
    }
    return audioContext;
}

/**
 * Browsers and webviews only allow audio to start from a user gesture.
 * Boards finish a drag on pointerup, so unlock the context earlier on
 * pointerdown/keydown to make sure it is already running by the time a
 * move is committed.
 */
export function unlockMoveAudio() {
    const context = getAudioContext();
    if (!context) return;
    if (context.state !== "running") {
        context.resume().catch(() => {});
    }
}

function playOscillator(context, { type, from, to, duration, gain }) {
    const now = context.currentTime;
    const osc = context.createOscillator();
    const envelope = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(envelope);
    envelope.connect(context.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
}

function playNoise(context, { duration, frequency, q, gain }) {
    const now = context.currentTime;
    const frameCount = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(context.destination);
    source.start(now);
    source.stop(now + duration + 0.03);
}

function scheduleMoveSound(context, capture) {
    if (capture) {
        playNoise(context, {
            duration: 0.09,
            frequency: 1450,
            q: 0.9,
            gain: 0.22,
        });
        playOscillator(context, {
            type: "triangle",
            from: 310,
            to: 85,
            duration: 0.16,
            gain: 0.3,
        });
        playOscillator(context, {
            type: "sine",
            from: 780,
            to: 420,
            duration: 0.045,
            gain: 0.16,
        });
        return;
    }
    playNoise(context, {
        duration: 0.036,
        frequency: 2400,
        q: 1.4,
        gain: 0.09,
    });
    playOscillator(context, {
        type: "triangle",
        from: 520,
        to: 235,
        duration: 0.09,
        gain: 0.22,
    });
    playOscillator(context, {
        type: "sine",
        from: 190,
        to: 120,
        duration: 0.06,
        gain: 0.09,
    });
}

function encodeWav(samples, sampleRate) {
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    const writeString = (offset, text) => {
        for (let i = 0; i < text.length; i++) {
            view.setUint8(offset + i, text.charCodeAt(i));
        }
    };
    writeString(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
        const clamped = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return `data:audio/wav;base64,${btoa(binary)}`;
}

function buildFallbackPlayer(capture) {
    if (typeof window === "undefined" || typeof window.Audio !== "function") {
        return null;
    }
    const sampleRate = 22050;
    const duration = capture ? 0.16 : 0.09;
    const sampleCount = Math.floor(sampleRate * duration);
    const samples = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
        const t = i / sampleRate;
        const progress = i / sampleCount;
        const decay = Math.exp(-progress * (capture ? 8 : 12));
        if (capture) {
            const value =
                Math.sin(2 * Math.PI * (300 - progress * 200) * t) * 0.55 +
                Math.sin(2 * Math.PI * (720 - progress * 300) * t) * 0.25 +
                (Math.random() * 2 - 1) * 0.2 * Math.exp(-progress * 22);
            samples[i] = value * decay;
        } else {
            const value =
                Math.sin(2 * Math.PI * (520 - progress * 280) * t) * 0.5 +
                (Math.random() * 2 - 1) * 0.16 * Math.exp(-progress * 30);
            samples[i] = value * decay;
        }
    }
    try {
        const audio = new window.Audio(encodeWav(samples, sampleRate));
        audio.preload = "auto";
        audio.volume = capture ? 0.7 : 0.55;
        return audio;
    } catch {
        return null;
    }
}

function getFallbackPlayer(capture) {
    if (!fallbackPlayers) fallbackPlayers = {};
    const key = capture ? "capture" : "move";
    if (!fallbackPlayers[key]) {
        fallbackPlayers[key] = buildFallbackPlayer(capture);
    }
    return fallbackPlayers[key];
}

function playFallback(capture) {
    const player = getFallbackPlayer(capture);
    if (!player) return;
    try {
        player.currentTime = 0;
        const promise = player.play();
        if (promise?.catch) promise.catch(() => {});
    } catch {
        // Audio is best-effort; never interrupt play.
    }
}

/**
 * Synthesize a short move or capture sound. Uses the Web Audio API so no
 * external audio assets need to be bundled, with a tiny generated WAV
 * fallback for environments without Web Audio support.
 */
export function playMoveSound({ capture = false } = {}) {
    const context = getAudioContext();
    if (!context) {
        playFallback(capture);
        return;
    }

    const play = () => {
        try {
            scheduleMoveSound(context, capture);
        } catch {
            playFallback(capture);
        }
    };

    if (context.state === "running") {
        play();
        return;
    }

    try {
        const resumed = context.resume();
        if (resumed?.then) {
            resumed
                .then(() => {
                    if (context.state === "running") play();
                    else playFallback(capture);
                })
                .catch(() => playFallback(capture));
            return;
        }
    } catch {
        // Fall through to the fallback player.
    }
    playFallback(capture);
}

export function isCaptureMove(move) {
    if (!move) return false;
    if (move.captured) return true;
    const flags = String(move.flags ?? "");
    return flags.includes("c") || flags.includes("e");
}

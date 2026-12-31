let audioContext = null;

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

function unlockContext(context) {
    if (context.state === "suspended") {
        context.resume().catch(() => {});
    }
}

function playOscillator(context, { type, from, to, duration, gain }) {
    const now = context.currentTime;
    const osc = context.createOscillator();
    const envelope = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + duration);
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(envelope);
    envelope.connect(context.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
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
    source.stop(now + duration + 0.02);
}

/**
 * Synthesize a short move or capture sound. Uses the Web Audio API so no
 * external audio assets need to be bundled.
 */
export function playMoveSound({ capture = false } = {}) {
    const context = getAudioContext();
    if (!context) return;
    try {
        unlockContext(context);
        if (capture) {
            playNoise(context, {
                duration: 0.08,
                frequency: 1100,
                q: 0.7,
                gain: 0.22,
            });
            playOscillator(context, {
                type: "triangle",
                from: 175,
                to: 55,
                duration: 0.13,
                gain: 0.28,
            });
        } else {
            playOscillator(context, {
                type: "triangle",
                from: 240,
                to: 105,
                duration: 0.075,
                gain: 0.18,
            });
            playNoise(context, {
                duration: 0.035,
                frequency: 1800,
                q: 1.2,
                gain: 0.07,
            });
        }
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

let audioCtx: AudioContext | null = null;
let sweepTimer: number | null = null;
let oscPrimary: OscillatorNode | null = null;
let oscHarmonic: OscillatorNode | null = null;
let masterGain: GainNode | null = null;
let playing = false;
let burstTimer: number | null = null;

const MUTE_KEY = "suldaan:alarm-muted";
let muted: boolean | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function subscribeSiren(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isSirenPlaying(): boolean {
  return playing;
}

/** The master switch is a per-device preference, so it lives in browser storage. */
export function isSirenMuted(): boolean {
  if (muted === null) {
    if (typeof window === "undefined") return false;
    try {
      muted = window.localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      muted = false;
    }
  }
  return muted;
}

/** Muting silences a ringing alarm at once and blocks new ones until it is switched back on. */
export function setSirenMuted(next: boolean): void {
  muted = next;
  try {
    if (next) window.localStorage.setItem(MUTE_KEY, "1");
    else window.localStorage.removeItem(MUTE_KEY);
  } catch {
    // Storage may be blocked; the switch still holds until the page is closed.
  }
  if (next) stopSirenAlarm();
  notify();
}

export function startSirenAlarm(): void {
  if (typeof window === "undefined") return;
  stopSirenAlarm();
  if (isSirenMuted()) return;

  const AudioContextCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return;

  try {
    audioCtx = new AudioContextCtor();
    if (audioCtx.state === "suspended") {
      void audioCtx.resume();
    }

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.85, audioCtx.currentTime);
    masterGain.connect(audioCtx.destination);

    oscPrimary = audioCtx.createOscillator();
    oscPrimary.type = "sawtooth";
    oscPrimary.frequency.setValueAtTime(680, audioCtx.currentTime);
    oscPrimary.connect(masterGain);

    oscHarmonic = audioCtx.createOscillator();
    oscHarmonic.type = "triangle";
    oscHarmonic.frequency.setValueAtTime(1020, audioCtx.currentTime);
    oscHarmonic.connect(masterGain);

    oscPrimary.start();
    oscHarmonic.start();
    playing = true;
    notify();

    let high = false;
    const pulse = () => {
      if (!audioCtx || !oscPrimary || !oscHarmonic || !playing) return;
      const now = audioCtx.currentTime;
      high = !high;
      oscPrimary.frequency.exponentialRampToValueAtTime(high ? 1240 : 640, now + 0.35);
      oscHarmonic.frequency.exponentialRampToValueAtTime(high ? 1860 : 960, now + 0.35);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate?.([280, 120, 280]);
      }
    };

    pulse();
    sweepTimer = window.setInterval(pulse, 420);
  } catch {
    playing = false;
  }
}

/** Plays the siren for a few seconds, e.g. when a low-balance alert arrives. */
export function playSirenBurst(durationMs = 6000): void {
  if (typeof window === "undefined") return;
  startSirenAlarm();
  if (!playing) return;
  burstTimer = window.setTimeout(() => {
    burstTimer = null;
    stopSirenAlarm();
  }, durationMs);
}

export function stopSirenAlarm(): void {
  const wasPlaying = playing;
  playing = false;
  if (burstTimer !== null) {
    window.clearTimeout(burstTimer);
    burstTimer = null;
  }
  if (sweepTimer !== null) {
    window.clearInterval(sweepTimer);
    sweepTimer = null;
  }
  try {
    oscPrimary?.stop();
    oscHarmonic?.stop();
    oscPrimary?.disconnect();
    oscHarmonic?.disconnect();
    masterGain?.disconnect();
    void audioCtx?.close();
  } catch {
    // ignore already-stopped audio nodes
  }
  oscPrimary = null;
  oscHarmonic = null;
  masterGain = null;
  audioCtx = null;
  if (wasPlaying) notify();
}

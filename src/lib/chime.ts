/** Short two-tone alert for a new incoming message. Browser-only, best effort. */
export function playMessageChime(): void {
  if (typeof window === "undefined") return;
  const AudioContextCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return;
  try {
    const ctx = new AudioContextCtor();
    if (ctx.state === "suspended") void ctx.resume();
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.5, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1320, now + 0.16);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.52);
    osc.onended = () => {
      void ctx.close();
    };
    if ("vibrate" in navigator) navigator.vibrate?.(180);
  } catch {
    // sound is optional
  }
}

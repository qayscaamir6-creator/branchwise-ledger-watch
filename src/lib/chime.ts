/** Soft three-note bell for a new message or transaction while the app is open. Browser-only, best effort. */
export function playMessageChime(): void {
  if (typeof window === "undefined") return;
  const AudioContextCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return;
  try {
    const ctx = new AudioContextCtor();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    // Rising major chord (C6, E6, G6), each note a bell-like sine with a soft overtone.
    const notes = [1046.5, 1318.5, 1568];
    notes.forEach((frequency, index) => {
      const start = now + index * 0.14;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.4, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
      for (const [multiple, level] of [[1, 1], [2, 0.25]] as const) {
        const osc = ctx.createOscillator();
        const mix = ctx.createGain();
        mix.gain.value = level;
        osc.type = "sine";
        osc.frequency.setValueAtTime(frequency * multiple, start);
        osc.connect(mix);
        mix.connect(gain);
        osc.start(start);
        osc.stop(start + 0.72);
        if (index === notes.length - 1 && multiple === 1) {
          osc.onended = () => {
            void ctx.close();
          };
        }
      }
    });
    if ("vibrate" in navigator) navigator.vibrate?.([300, 100, 300]);
  } catch {
    // sound is optional
  }
}

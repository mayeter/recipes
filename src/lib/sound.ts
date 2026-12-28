let ctx: AudioContext | null = null;

/** Browsers only allow audio after a tap; called from the start button */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume();
  } catch { /* no audio support; the visual alert still works */ }
}

export function playBeep() {
  navigator.vibrate?.([300, 150, 300]);
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  for (const [i, pitch] of [880, 1175, 880].entries()) {
    const t = ctx.currentTime + i * 0.28;
    const osc = ctx.createOscillator();
    const volume = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, t);
    volume.gain.exponentialRampToValueAtTime(0.6, t + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(volume).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }
}

'use client';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function ensureAudioContext(): AudioContext | null {
  try {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Call inside a direct user gesture (e.g., button onClick) so mobile browsers
 * like iOS Safari unlock audio playback for subsequent async scan callbacks.
 */
export function unlockScannerAudio(): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio errors in restricted environments
  }
}

function playTone(frequency: number, durationMs: number, peakGain: number): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const durationSec = durationMs / 1000;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);

    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.exponentialRampToValueAtTime(peakGain, now + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + durationSec + 0.01);
  } catch {
    // Ignore audio errors in restricted environments
  }
}

export function playScanSuccessBeep(): void {
  playTone(1200, 70, 0.08);
}

export function playScanErrorBeep(): void {
  playTone(320, 120, 0.1);
}

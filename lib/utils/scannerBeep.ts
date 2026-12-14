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

interface ToneOptions {
  frequency: number;
  durationMs: number;
  peakGain: number;
  holdMs?: number;
  startDelaySec?: number;
  type?: OscillatorType;
}

function playTone({
  frequency,
  durationMs,
  peakGain,
  holdMs = 0,
  startDelaySec = 0,
  type = 'triangle',
}: ToneOptions): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const start = ctx.currentTime + startDelaySec;
    const attackSec = 0.008;
    const holdSec = holdMs / 1000;
    const durationSec = durationMs / 1000;
    const holdEnd = Math.min(start + attackSec + holdSec, start + durationSec - 0.01);

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);

    gainNode.gain.setValueAtTime(0.001, start);
    gainNode.gain.exponentialRampToValueAtTime(peakGain, start + attackSec);
    gainNode.gain.setValueAtTime(peakGain, holdEnd);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(start);
    oscillator.stop(start + durationSec + 0.01);
  } catch {
    // Ignore audio errors in restricted environments
  }
}

export function playScanSuccessBeep(): void {
  playTone({
    frequency: 2300,
    durationMs: 108,
    holdMs: 45,
    peakGain: 0.65,
    type: 'triangle',
  });
}

export function playScanErrorBeep(): void {
  playTone({
    frequency: 440,
    durationMs: 75,
    holdMs: 35,
    peakGain: 0.55,
    startDelaySec: 0,
    type: 'triangle',
  });
  playTone({
    frequency: 300,
    durationMs: 95,
    holdMs: 45,
    peakGain: 0.55,
    startDelaySec: 0.08,
    type: 'triangle',
  });
}

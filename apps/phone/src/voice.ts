import { VOICE_MIN_GAP_S, VOICE_SPEED_STEP_MPH } from './config';
import type { Cue } from '@slink/core';

export interface SpokenState {
  cue: Cue;
  /** Advised speed rounded to whole mph, or null with no data. */
  mph: number | null;
}

/**
 * Decide whether to speak. `prev` is the last state we SPOKE (null if nothing yet),
 * so a change suppressed by the rate limit is retried on a later tick.
 */
export function shouldSpeak(
  prev: SpokenState | null,
  next: SpokenState,
  lastSpokenAt: number,
  now: number,
  minGapS = VOICE_MIN_GAP_S,
  speedStepMph = VOICE_SPEED_STEP_MPH,
): boolean {
  if (now - lastSpokenAt < minGapS) return false;
  if (next.cue === 'none') return prev !== null && prev.cue !== 'none'; // "lost" only once
  if (prev === null || prev.cue === 'none') return true;
  if (next.cue !== prev.cue) return true;
  return next.mph !== null && prev.mph !== null && Math.abs(next.mph - prev.mph) >= speedStepMph;
}

export function buildPhrase(next: SpokenState): string {
  if (next.cue === 'none' || next.mph === null) return 'Traffic data lost';
  const verb =
    next.cue === 'easeOff' ? 'Ease off to' : next.cue === 'speedUp' ? 'Speed up to' : 'Hold';
  return `${verb} ${next.mph}`;
}

export class Voice {
  enabled = true;
  private last: SpokenState | null = null;
  private lastAt = -Infinity;

  reset(): void {
    if (this.last && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    this.last = null;
    this.lastAt = -Infinity;
  }

  /** Call from a user gesture: iOS only allows speech after one. */
  prime(): void {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }

  update(next: SpokenState, now: number): void {
    if (!this.enabled || !('speechSynthesis' in window)) return;
    if (!shouldSpeak(this.last, next, this.lastAt, now)) return;
    this.last = next;
    this.lastAt = now;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(buildPhrase(next)));
  }
}

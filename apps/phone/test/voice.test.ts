import { describe, expect, it } from 'vitest';
import { buildPhrase, shouldSpeak } from '../src/voice';

const S = (cue: any, mph: number | null) => ({ cue, mph });

describe('voice', () => {
  it('speaks first advice, not first none', () => {
    expect(shouldSpeak(null, S('hold', 30), -Infinity, 0)).toBe(true);
    expect(shouldSpeak(null, S('none', null), -Infinity, 0)).toBe(false);
  });
  it('speaks on cue change or >= 3 mph change', () => {
    expect(shouldSpeak(S('hold', 30), S('easeOff', 30), 0, 20)).toBe(true);
    expect(shouldSpeak(S('hold', 30), S('hold', 32), 0, 20)).toBe(false);
    expect(shouldSpeak(S('hold', 30), S('hold', 33), 0, 20)).toBe(true);
  });
  it('rate limits to once per 8 s', () => {
    expect(shouldSpeak(S('hold', 30), S('easeOff', 25), 10, 17)).toBe(false);
    expect(shouldSpeak(S('hold', 30), S('easeOff', 25), 10, 18)).toBe(true);
  });
  it('says data lost only once', () => {
    expect(shouldSpeak(S('hold', 30), S('none', null), 0, 20)).toBe(true);
    expect(shouldSpeak(S('none', null), S('none', null), 0, 40)).toBe(false);
  });
  it('phrases', () => {
    expect(buildPhrase(S('easeOff', 25))).toBe('Ease off to 25');
    expect(buildPhrase(S('speedUp', 40))).toBe('Speed up to 40');
    expect(buildPhrase(S('hold', 30))).toBe('Hold 30');
    expect(buildPhrase(S('none', null))).toBe('Traffic data lost');
  });
});

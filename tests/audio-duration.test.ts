import { describe, expect, it } from 'bun:test';
import { formatAudioTime, recordingDuration, fixRecordedAudio } from '../src/lib/audio-duration';

describe('audio duration', () => {
  it('uses recording elapsed milliseconds, not device uptime', () => {
    expect(recordingDuration(3_335_000, 3_342_500)).toBe(7500);
    expect(formatAudioTime(7.5)).toBe('0:07');
  });
  it('does not mix milliseconds and seconds in the display', () => {
    expect(formatAudioTime(recordingDuration(1000, 61000) / 1000)).toBe('1:00');
  });
  it('does not present unknown or invalid metadata as a real duration', () => {
    expect(formatAudioTime(Infinity)).toBe('--:--');
    expect(formatAudioTime(NaN)).toBe('--:--');
    expect(formatAudioTime(-1)).toBe('--:--');
  });
  it('leaves non-WebM recordings unchanged', async () => {
    const blob = new Blob(['mp4'], { type: 'audio/mp4' });
    expect(await fixRecordedAudio(blob, 7500)).toBe(blob);
  });
});
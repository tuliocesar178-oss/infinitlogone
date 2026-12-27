/** Seconds in the UI; MediaRecorder/WebM metadata uses milliseconds. */
export function recordingDuration(startedAt: number, stoppedAt: number): number {
  return Math.max(0, stoppedAt - startedAt);
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export async function fixRecordedAudio(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob.type.includes('webm') || durationMs <= 0) return blob;
  const { default: fixDuration } = await import('fix-webm-duration');
  return fixDuration(blob, durationMs, { logger: false });
}

/** Decode only on explicit playback, never all the messages in a conversation. */
export async function decodedAudioDuration(blob: Blob): Promise<number> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) throw new Error('Áudio sem duração válida.');
    return decoded.duration;
  } finally { await context.close(); }
}
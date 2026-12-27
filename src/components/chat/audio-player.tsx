import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { decodedAudioDuration, fixRecordedAudio, formatAudioTime } from '@/lib/audio-duration';

export interface AudioPlayerProps { src: string; label: string; }
export function AudioPlayer({ src, label }: AudioPlayerProps) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const loaded = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState<number>(NaN);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = new Audio();
    const abort = new AbortController();
    request.current = abort;
    audio.current = element; loaded.current = false;
    setDuration(NaN); setPosition(0); setPlaying(false); setLoading(false); setError('');
    element.ontimeupdate = () => setPosition(element.currentTime);
    element.onplay = () => setPlaying(true);
    element.onpause = () => setPlaying(false);
    element.onended = () => { setPlaying(false); setPosition(0); element.currentTime = 0; };
    return () => {
      abort.abort(); element.pause();
      if (element.src.startsWith('blob:')) URL.revokeObjectURL(element.src);
      element.removeAttribute('src'); element.load(); audio.current = null;
    };
  }, [src]);

  async function toggle() {
    const element = audio.current;
    if (!element || loading) return;
    if (!element.paused) { element.pause(); return; }
    setError(''); setLoading(true);
    try {
      if (!loaded.current) {
        const response = await fetch(src, { signal: request.current?.signal });
        if (!response.ok) throw new Error('Falha ao carregar áudio.');
        const blob = await response.blob();
        if (audio.current !== element) return;
        if (!blob.size || blob.size > 10 * 1024 * 1024) throw new Error('Arquivo de áudio inválido ou muito grande.');
        const seconds = await decodedAudioDuration(blob);
        const fixed = await fixRecordedAudio(blob, seconds * 1000);
        if (audio.current !== element) return;
        element.src = URL.createObjectURL(fixed); loaded.current = true; setDuration(seconds);
      }
      if (audio.current === element) await element.play();
    } catch {
      if (audio.current === element) setError('Não foi possível reproduzir. Toque para tentar novamente.');
    } finally { if (audio.current === element) setLoading(false); }
  }
  return <div className="w-56 max-w-full" role="group" aria-label={label}>
    <div className="flex items-center gap-2 rounded-xl bg-background px-2 py-1 text-foreground">
      <Button variant="ghost" size="icon" aria-label={playing ? 'Pausar áudio' : 'Ouvir áudio'} disabled={loading} onClick={() => void toggle()}>{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</Button>
      <div className="min-w-0 flex-1">
        <span className="text-xs tabular-nums" role="status">{loading ? 'Carregando áudio...' : `${formatAudioTime(position)} / ${formatAudioTime(duration)}`}</span>
        <input aria-label="Posição do áudio" type="range" min={0} max={Number.isFinite(duration) ? duration : 0} step={0.1} value={Math.min(position, Number.isFinite(duration) ? duration : 0)} disabled={!Number.isFinite(duration)} className="block w-full accent-primary" onChange={event => { const value = Number(event.target.value); if (audio.current) { audio.current.currentTime = value; setPosition(value); } }} />
      </div>
    </div>
    {error && <p role="alert" className="mt-1 text-xs">{error}</p>}
  </div>;
}
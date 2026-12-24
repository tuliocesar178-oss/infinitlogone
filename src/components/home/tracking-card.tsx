import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, LocateFixed, Search, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { homeTrackingCode } from '@/lib/home-tracking';

export function TrackingCard() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = homeTrackingCode(code);
    if (!normalized) { setError('Confira o código informado pela equipe. Use de 4 a 40 letras, números ou hífens.'); return; }
    setError('');
    void navigate({ to: '/rastreio/$code', params: { code: normalized } });
  }
  return <section id="rastrear" aria-labelledby="tracking-title" className="home-tracking scroll-mt-24 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-elevated sm:p-7">
    <div className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-brand"><LocateFixed className="size-6" /></span>
      <div><h2 id="tracking-title" className="text-xl font-semibold">Rastreie sua carga</h2><p className="mt-1 text-sm text-muted-foreground">Consulte o andamento da sua entrega em tempo real.</p></div>
    </div>
    <form onSubmit={submit} noValidate className="mt-5">
      <label htmlFor="home-freight-code" className="mb-2 block text-xs font-semibold">Código do frete</label>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative min-w-0"><Search aria-hidden className="absolute left-3.5 top-4 size-4 text-muted-foreground" /><Input id="home-freight-code" value={code} onChange={e => { setCode(e.target.value); setError(''); }} placeholder="Digite o código do frete" autoCapitalize="characters" spellCheck={false} aria-invalid={Boolean(error)} aria-describedby={error ? 'tracking-error' : 'tracking-help'} className="h-12 rounded-xl bg-background pl-10 text-base" /></div>
        <Button type="submit" className="h-12 rounded-xl bg-home-action px-6 text-home-action-foreground hover:bg-home-action/90">Rastrear carga <ArrowRight className="size-4" /></Button>
      </div>
      {error && <p id="tracking-error" role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <p id="tracking-help" className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-3.5 shrink-0" />Consulta por código. Não é necessário entrar.</p>
    </form>
  </section>;
}

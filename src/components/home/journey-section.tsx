import { CheckCheck, ClipboardList, MapPin, Package, Route, Truck } from 'lucide-react';
const steps = [
  { title: 'Frete registrado', icon: ClipboardList }, { title: 'Motorista definido', icon: Truck },
  { title: 'Coleta realizada', icon: Package }, { title: 'Carga em trânsito', icon: Route },
  { title: 'Próximo ao destino', icon: MapPin }, { title: 'Entrega concluída', icon: CheckCheck },
];
export function JourneySection() {
  return <section id="jornada" className="scroll-mt-24 rounded-2xl border border-border bg-accent/40 p-5 sm:p-8" aria-labelledby="journey-title">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="home-eyebrow">Do início à entrega</p><h2 id="journey-title" className="mt-2 text-2xl sm:text-3xl">Cada etapa, mais visibilidade.</h2></div><span className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">Jornada ilustrativa</span></div>
    <ol className="home-journey mt-7 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">{steps.map(({ title, icon: Icon }, index) => <li key={title} className="relative flex items-center gap-3 lg:block"><span className="relative z-10 grid size-10 shrink-0 place-items-center rounded-full border border-brand/20 bg-card text-brand"><Icon className="size-4" /></span><div className="lg:mt-3"><span className="text-[10px] font-semibold tracking-widest text-muted-foreground">ETAPA {String(index + 1).padStart(2, '0')}</span><p className="mt-0.5 text-sm font-medium">{title}</p></div></li>)}</ol>
    <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">Demonstração do fluxo logístico. Não representa fretes, motoristas ou localizações reais.</p>
  </section>;
}

import { MapPin, Navigation, PackageCheck, Truck } from 'lucide-react';
import { Logo } from '@/components/logo';

/** Decorative illustration only: no shipment, driver or GPS data is queried. */
export function LogisticsVisual() {
  return <div className="home-route-art relative mx-auto hidden h-[330px] w-full max-w-lg lg:block" aria-label="Ilustração de uma rota logística, sem dados reais" role="img">
    <div aria-hidden className="absolute inset-8 rounded-full border border-home-ink/10" />
    <div aria-hidden className="absolute inset-16 rounded-full border border-home-ink/10" />
    <svg aria-hidden viewBox="0 0 500 330" className="absolute inset-0 size-full fill-none">
      <path d="M55 245C110 245 94 77 182 83S300 292 363 213S399 65 453 75" className="stroke-cyan/50" strokeWidth="2" strokeDasharray="6 7" />
      <circle cx="55" cy="245" r="6" className="fill-cyan" /><circle cx="453" cy="75" r="6" className="fill-cyan" />
    </svg>
    <div className="absolute left-8 top-11 flex items-center gap-2 rounded-xl border border-home-ink/15 bg-home-navy/80 px-4 py-3 text-xs text-home-ink"><MapPin className="size-4 text-cyan" />Da origem ao destino</div>
    <div className="absolute left-14 right-14 top-28 rounded-2xl border border-home-ink/20 bg-home-panel p-6 shadow-elevated">
      <div className="flex items-center justify-between"><span className="text-xs font-medium uppercase tracking-widest text-cyan">Logística conectada</span><Navigation className="size-4 text-cyan" /></div>
      <div className="mt-5 flex items-center justify-between gap-5"><div className="rounded-lg bg-surface p-3"><Logo size={170} /></div><Truck className="size-16 shrink-0 text-home-ink" strokeWidth={1} /></div>
      <div className="mt-5 h-px bg-home-ink/15" /><div className="mt-4 flex items-center gap-2 text-xs text-home-ink/75"><PackageCheck className="size-4 text-cyan" />Tecnologia em cada etapa</div>
    </div>
    <span className="absolute bottom-1 right-10 text-[10px] uppercase tracking-widest text-home-ink/45">Visual ilustrativo</span>
  </div>;
}

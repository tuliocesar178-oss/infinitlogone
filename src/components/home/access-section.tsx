import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Building2, Truck, Users, type LucideIcon } from 'lucide-react';

const profiles: { title: string; body: string; icon: LucideIcon }[] = [
  { title: 'Equipe Logística', body: 'Gerencie fretes e acompanhe a operação.', icon: Users },
  { title: 'Motorista', body: 'Acesse seus fretes, reservas e entregas.', icon: Truck },
  { title: 'Cliente', body: 'Acompanhe suas cargas e consulte seu histórico.', icon: Building2 },
];
export function AccessSection() {
  return <section id="acessos" aria-labelledby="access-title" className="scroll-mt-24">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-2"><div><p className="home-eyebrow">Um sistema. Sua operação.</p><h2 id="access-title" className="mt-2 text-2xl sm:text-3xl">Acesse sua área</h2></div><p className="text-xs text-muted-foreground">Seu acesso, suas permissões.</p></div>
    <div className="grid gap-3 md:grid-cols-3">{profiles.map(({ title, body, icon: Icon }) => <Link key={title} to="/auth" aria-label={`Acessar área: ${title}`} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border border-border bg-card p-5 text-card-foreground transition-colors hover:border-brand/50 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <span className="grid size-11 place-items-center rounded-xl bg-accent text-brand"><Icon className="size-5" /></span><div className="min-w-0"><h3 className="text-base font-semibold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p></div><ArrowUpRight className="size-4 text-muted-foreground group-hover:text-brand" />
    </Link>)}</div>
  </section>;
}

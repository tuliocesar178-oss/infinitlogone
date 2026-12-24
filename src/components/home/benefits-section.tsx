import { Eye, LocateFixed, PanelsTopLeft, Workflow } from 'lucide-react';
const benefits = [
  { title: 'Rastreamento em tempo real', body: 'Acompanhe a movimentação da sua carga.', icon: LocateFixed },
  { title: 'Controle operacional', body: 'Gestão centralizada de fretes e entregas.', icon: PanelsTopLeft },
  { title: 'Transparência', body: 'Mais visibilidade sobre o andamento da operação.', icon: Eye },
  { title: 'Tecnologia logística', body: 'Informações organizadas e acessíveis em um único sistema.', icon: Workflow },
];
export function BenefitsSection() {
  return <section id="servicos" className="scroll-mt-24 border-t border-border pt-9 sm:pt-12">
    <div className="max-w-2xl"><p className="home-eyebrow">Tecnologia que aproxima</p><h2 className="mt-2 text-2xl sm:text-3xl">Mais controle. Menos incerteza.</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Da gestão do frete ao acompanhamento da entrega, tudo conectado em uma única plataforma.</p></div>
    <div id="solucoes" className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{benefits.map(({ title, body, icon: Icon }) => <article key={title} className="rounded-2xl border border-border bg-card p-5 transition-colors hover:border-brand/40"><Icon className="size-6 text-brand" strokeWidth={1.7} /><h3 className="mt-4 text-base font-semibold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p></article>)}</div>
  </section>;
}

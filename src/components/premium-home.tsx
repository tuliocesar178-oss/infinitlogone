import { Link } from '@tanstack/react-router';
import { ArrowRight, MapPin, MessageCircle, ShieldCheck, Truck } from 'lucide-react';
import { Logo } from '@/components/logo';
import { InstallAppButton } from '@/components/install-app-button';
import { TrackingCard } from '@/components/home/tracking-card';
import { AccessSection } from '@/components/home/access-section';
import { BenefitsSection } from '@/components/home/benefits-section';
import { JourneySection } from '@/components/home/journey-section';
import { LogisticsVisual } from '@/components/home/logistics-visual';

export function PremiumHome() {
  return <div className="home-public min-h-screen bg-background text-foreground">
    <a href="#rastrear" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-20 focus:z-50 focus:rounded-xl focus:bg-card focus:p-4">Ir para rastreamento</a>
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
      <div className="mx-auto grid min-h-16 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-2 sm:flex sm:justify-between sm:px-6">
        <Link to="/" aria-label="InfinitLog — início" className="min-w-0 shrink-0"><Logo size={116} /></Link>
        <nav aria-label="Navegação principal" className="hidden items-center gap-6 text-sm text-muted-foreground lg:flex"><a href="#servicos" className="hover:text-brand">Soluções</a><a href="#jornada" className="hover:text-brand">Como funciona</a><a href="#contato" className="hover:text-brand">Contato</a></nav>
        <div className="flex items-center gap-2"><InstallAppButton className="home-install h-10 gap-1.5 rounded-xl px-2 text-[10px] sm:px-3 sm:text-xs" /><Link to="/auth" className="inline-flex h-10 items-center gap-2 rounded-xl bg-home-navy px-4 text-sm font-semibold text-home-ink hover:opacity-90">Entrar <ArrowRight className="size-3.5" /></Link></div>
      </div>
    </header>
    <main>
      <section className="home-hero relative overflow-hidden bg-home-navy text-home-ink">
        <div className="relative mx-auto grid max-w-6xl items-center gap-5 px-5 pb-24 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-14">
          <div className="max-w-xl"><span className="inline-flex items-center gap-2 rounded-full border border-cyan/25 bg-cyan/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-cyan"><ShieldCheck className="size-3.5" />Tecnologia & logística</span>
            <h1 className="mt-5 text-[2.55rem] font-semibold leading-[1.08] tracking-tight sm:text-6xl">Sua carga em<br /><span className="text-cyan">boas mãos.</span></h1>
            <p className="mt-5 max-w-lg text-sm leading-7 text-home-ink/75 sm:text-base">Tecnologia, rastreamento e controle logístico para acompanhar sua operação do início à entrega.</p>
            <a href="#acessos" className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-home-ink hover:text-cyan">Conheça sua área <ArrowRight className="size-4" /></a>
            <div aria-hidden className="mt-3 flex items-center gap-3 text-cyan/70 lg:hidden"><Truck className="size-5" strokeWidth={1.5} /><span className="w-20 border-t border-dashed border-cyan/30" /><MapPin className="size-4" strokeWidth={1.5} /></div>
          </div><LogisticsVisual />
        </div>
      </section>
      <div className="relative mx-auto -mt-16 max-w-6xl space-y-9 px-4 pb-10 sm:space-y-12 sm:px-6 sm:pb-14"><TrackingCard /><AccessSection /><BenefitsSection /><JourneySection /></div>
      <section id="contato" className="scroll-mt-24 bg-home-navy text-home-ink">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-5 px-5 py-8 sm:flex-row sm:items-center sm:px-6 sm:py-10"><div className="flex items-start gap-3"><MessageCircle className="mt-1 size-6 shrink-0 text-cyan" /><div><h2 className="text-xl font-semibold">Fale com a Infinitlog</h2><p className="mt-2 max-w-lg text-sm leading-relaxed text-home-ink/70">Já utiliza a plataforma? Entre na sua área para acessar a comunicação com a equipe.</p></div></div><Link to="/auth" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-home-ink/25 px-5 text-sm font-semibold hover:bg-home-ink/10">Acessar minha área <ArrowRight className="size-4" /></Link></div>
      </section>
    </main>
    <footer id="quem-somos" className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-5 py-7 sm:px-6"><div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center"><div><Logo size={140} /><p className="mt-3 text-xs text-muted-foreground">INFINITLOG VAPT VUPT · Tecnologia e transporte</p></div><nav aria-label="Navegação do rodapé" className="flex flex-wrap gap-x-5 gap-y-3 text-xs text-muted-foreground"><Link to="/auth" className="hover:text-brand">Acessar sistema</Link><Link to="/rastreio" className="hover:text-brand">Rastreamento de fretes</Link><a href="#contato" className="hover:text-brand">Contato</a><Link to="/cadastro-cliente" className="hover:text-brand">Cadastro Cliente</Link><Link to="/cadastro-motorista" className="hover:text-brand">Seja um Parceiro</Link></nav></div><p className="mt-6 border-t border-border pt-4 text-[11px] text-muted-foreground">© {new Date().getFullYear()} INFINITLOG VAPT VUPT. Todos os direitos reservados.</p></div>
    </footer>
  </div>;
}

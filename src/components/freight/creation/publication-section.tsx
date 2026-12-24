import { useState } from 'react';
import { Send, Save, Check, Users, UserRound } from 'lucide-react';
import { brl } from '@/lib/antt';
import { cn } from '@/lib/utils';
import { addressError } from '@/lib/addresses/model';
import { isBodyCompatible } from '@/lib/vehicle-antt';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { offerEssentialsMissing } from '@/lib/driver-offer';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, TextField, SummaryValue } from './fields';

export function PublicationSection() {
  const c = useFreightForm();
  const missing = offerEssentialsMissing(c.f);
  return <FreightSection id="publicacao" title="Distribuição e publicação do frete" number="10" icon={<Send className="h-4 w-4" />}>
    <RadioGroup value={c.distribution} onValueChange={value => c.setDistribution(value === 'manual' ? 'manual' : 'automatic')} className="grid gap-4 sm:grid-cols-2">
      {[{ value: 'automatic', label: 'Distribuição automática', icon: Users }, { value: 'manual', label: 'Distribuição manual', icon: UserRound }].map(option => <label key={option.value} className={cn('flex cursor-pointer items-center gap-3 rounded-md border p-4', c.distribution === option.value && 'border-brand bg-accent/40')}><RadioGroupItem value={option.value} aria-label={option.label} /><option.icon className="h-5 w-5 text-brand" /><span className="text-sm font-semibold">{option.label}</span></label>)}
    </RadioGroup>
    {c.distribution === 'automatic' ? <p className="mt-4 text-sm text-muted-foreground">{c.driversQuery.isLoading ? 'Consultando motoristas…' : `${c.driversQuery.data?.length ?? 0} motoristas aprovados e disponíveis na lista atual.`}</p> : <DriverSelector />}
    {c.driversQuery.isError && <p role="alert" className="mt-3 text-sm text-destructive">Não foi possível consultar os motoristas. <Button variant="link" onClick={() => void c.driversQuery.refetch()}>Atualizar lista</Button></p>}
    {missing.length > 0 && <p role="status" className="mt-5 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">Na oferta, o motorista verá como "Não informado": {missing.join(', ')}. Preencha antes de publicar.</p>}
    <p className="mt-5 text-sm text-muted-foreground">A oferta permanece disponível até ser aceita, recusada pelo motorista ou cancelada pela operação.</p>
    <dl className="mt-6 grid grid-cols-1 gap-5 border-t border-border pt-5 sm:grid-cols-2 xl:grid-cols-4">
      <SummaryValue label="Cliente / obra" value={[c.f.company || c.f.client_name, c.selectedWork?.name].filter(Boolean).join(' · ')} />
      <SummaryValue label="Rota" value={[c.origin.city, c.destination.city].filter(Boolean).join(' → ')} />
      <SummaryValue label="Veículo contratado" value={[c.selectedVehicle?.label, c.f.req_body_type].filter(Boolean).join(' · ')} />
      <SummaryValue label="Valor do motorista" value={c.f.driver_price ? brl(c.negotiated) : 'Pendente'} />
    </dl>
  </FreightSection>;
}
function DriverSelector() {
  const c = useFreightForm();
  const [search, setSearch] = useState('');
  const drivers = (c.driversQuery.data ?? []).filter(driver => `${driver.full_name} ${driver.phone}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  return <div className="mt-4 space-y-3"><TextField label="Pesquisar motorista" value={search} onChange={setSearch} />
    <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">{drivers.map(driver => <Button key={driver.user_id} variant="outline" aria-pressed={c.driverId === driver.user_id} className={cn('h-auto justify-start whitespace-normal rounded-md p-3 text-left', c.driverId === driver.user_id && 'border-brand bg-accent')} onClick={() => c.setDriverId(driver.user_id)}><UserRound className="h-4 w-4" /><span><span className="block text-sm font-semibold">{driver.full_name}</span><span className="block text-xs font-normal text-muted-foreground">{driver.phone || 'Telefone não informado'}</span></span></Button>)}</div>
    {!drivers.length && <p className="text-sm text-muted-foreground">{c.driversQuery.isLoading ? 'Carregando…' : 'Nenhum motorista encontrado.'}</p>}
  </div>;
}
export function PublicationBar() {
  const c = useFreightForm();
  const [confirm, setConfirm] = useState(false);
  const ready = [Boolean(c.f.client_name.trim()), !c.works.length || Boolean(c.selectedWorkId), !addressError(c.origin), !addressError(c.destination), Boolean(c.routeInfo), Boolean(c.selectedVehicle && c.anttAxles), isBodyCompatible(c.selectedVehicle, c.f.req_body_type), !c.anttLoading, Boolean(c.clientFreightValue > 0 && c.negotiated > 0 && !c.belowFloor), c.distribution !== 'manual' || Boolean(c.driverId)];
  const progress = Math.round(ready.filter(Boolean).length / ready.length * 100);
  return <>
    <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface px-4 py-3 shadow-elevated lg:left-64">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-3 sm:justify-between">
        <div className="min-w-0 flex-1 sm:flex-none"><p className="text-xs font-semibold sm:text-sm">{progress}% preenchido <span className="ml-2 hidden text-xs font-normal text-muted-foreground sm:inline">{c.draftSaved ? 'Preenchimento guardado nesta aba' : 'Preenchimento em andamento'}</span></p><p className="mt-1 hidden text-xs text-muted-foreground sm:block">{c.f.price ? `Cliente: ${brl(c.clientFreightValue)}` : 'Valor comercial pendente'} · {c.f.driver_price ? `Motorista: ${brl(c.negotiated)}` : 'Valor do motorista pendente'}</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={c.saving} onClick={() => void c.save(false)}><Save className="h-4 w-4" />Salvar rascunho</Button><Button className="bg-brand text-brand-foreground hover:bg-brand/90" disabled={c.saving} onClick={() => setConfirm(true)}><Send className="h-4 w-4" />{c.saving ? 'Salvando…' : 'Publicar frete'}</Button></div>
      </div>
    </footer>
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent><DialogHeader><DialogTitle>Confirmar publicação do frete</DialogTitle><DialogDescription>{c.distribution === 'manual' ? 'A oferta será enviada somente ao motorista selecionado.' : 'A oferta será enviada aos motoristas elegíveis, conforme as regras atuais.'}</DialogDescription></DialogHeader>
      <dl className="grid grid-cols-2 gap-4"><SummaryValue label="Cliente" value={c.f.client_name} /><SummaryValue label="Configuração" value={c.selectedVehicle?.label ?? ''} /><SummaryValue label="Valor comercial" value={brl(c.clientFreightValue)} /><SummaryValue label="Pagamento do motorista" value={brl(c.negotiated)} /><SummaryValue label="Distância rodoviária" value={c.routeInfo ? `${c.routeInfo.distance_km} km` : 'Pendente'} /><SummaryValue label="Disponibilidade da oferta" value="Sem prazo para aceite" /><SummaryValue label="Tipo" value={c.f.schedule_mode === 'scheduled' ? `Agendado · coleta em ${c.f.pickup_date ? c.f.pickup_date.split('-').reverse().join('/') : 'data pendente'}${c.f.pickup_time ? ` às ${c.f.pickup_time}` : ''}` : 'Imediato'} /></dl>
      <DialogFooter><Button variant="outline" disabled={c.saving} onClick={() => setConfirm(false)}>Revisar</Button><Button disabled={c.saving} onClick={() => { setConfirm(false); void c.save(true); }}><Check className="h-4 w-4" />Confirmar e publicar</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
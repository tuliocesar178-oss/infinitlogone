import { Building2, HardHat, ExternalLink } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SelectField, SummaryValue } from './fields';

export function ClientSections() {
  const c = useFreightForm();
  return <>
    <FreightSection id="cliente" title="Dados do cliente" number="01" icon={<Building2 className="h-4 w-4" />}>
      <FieldGrid>
        <SelectField label="Cliente cadastrado" value={c.selectedClientId} disabled={c.clientsQuery.isLoading} onChange={e => c.handleClientSelect(e.target.value)}>
          <option value="">{c.clientsQuery.isLoading ? 'Carregando clientes…' : 'Selecionar cliente'}</option>
          {c.clients.map(client => <option key={client.id} value={client.id}>{client.company_name || client.full_name}{client.cnpj ? ` · ${client.cnpj}` : ''}</option>)}
        </SelectField>
        <TextField label="Nome do cliente" required={!c.mode.enabled} value={c.f.client_name} onChange={v => c.set('client_name', v)} />
        <TextField label="Empresa" value={c.f.company} onChange={v => c.set('company', v)} />
        <TextField label="CNPJ" value={c.selectedClient?.cnpj || ''} readOnly onChange={() => {}} />
        <TextField label="Contato responsável" value={c.f.contact_name} onChange={v => c.set('contact_name', v)} />
        <TextField label="Telefone" type="tel" value={c.f.contact_phone} onChange={v => c.set('contact_phone', v)} />
        <TextField label="E-mail" type="email" value={c.f.contact_email} onChange={v => c.set('contact_email', v)} />
        <div className="flex items-end"><Button asChild variant="outline" size="sm"><Link to="/ops/clientes"><ExternalLink className="h-4 w-4" />Gerenciar clientes</Link></Button></div>
      </FieldGrid>
      {c.clientsQuery.isError && <p role="alert" className="mt-3 text-sm text-destructive">Não foi possível consultar os clientes. <Button variant="link" onClick={() => void c.clientsQuery.refetch()}>Tentar novamente</Button></p>}
    </FreightSection>
    <FreightSection id="obra" title="Informações da obra" number="02" icon={<HardHat className="h-4 w-4" />}>
      <FieldGrid>
        <SelectField label="Obra vinculada ao cliente" value={c.selectedWorkId} disabled={!c.selectedClientId || c.loadingWorks} required={c.works.length > 0 && !c.mode.enabled} onChange={e => c.selectWork(e.target.value)}>
          <option value="">{!c.selectedClientId ? 'Selecione o cliente' : c.loadingWorks ? 'Carregando obras…' : c.works.length ? 'Selecionar obra' : 'Nenhuma obra ativa cadastrada'}</option>
          {c.works.map(work => <option key={work.id} value={work.id}>{work.name}{work.code ? ` · ${work.code}` : ''}</option>)}
        </SelectField>
        <div className="flex items-end"><Button variant="outline" asChild size="sm"><Link to="/ops/obras"><ExternalLink className="h-4 w-4" />Gerenciar obras</Link></Button></div>
      </FieldGrid>
      {c.worksQuery.isError && <p role="alert" className="mt-3 text-sm text-destructive">Não foi possível carregar as obras.</p>}
      {c.selectedWork && <dl className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-3"><SummaryValue label="Obra" value={c.selectedWork.name} /><SummaryValue label="Local" value={[c.selectedWork.address, c.selectedWork.city, c.selectedWork.state].filter(Boolean).join(' · ')} /><SummaryValue label="Responsável" value={c.selectedWork.responsible_name ?? ''} /></dl>}
    </FreightSection>
  </>;
}
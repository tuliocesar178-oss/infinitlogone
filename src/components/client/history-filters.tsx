import { Input } from '@/components/ui/input';
import type { HistoryStatusFilter } from '@/lib/client-history';

export interface HistoryFilterState { status: HistoryStatusFilter; from: string; to: string; workId: string; code: string }
export interface HistoryFiltersProps { value: HistoryFilterState; works: { id: string; name: string }[]; onChange: (value: HistoryFilterState) => void }

const STATUS: { value: HistoryStatusFilter; label: string }[] = [
  { value: 'all', label: 'Todos' }, { value: 'active', label: 'Em andamento' }, { value: 'finalized', label: 'Concluídos' },
  { value: 'delivered', label: 'Entregues' }, { value: 'cancelled', label: 'Cancelados' },
];
const select = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

export function HistoryFilters({ value, works, onChange }: HistoryFiltersProps) {
  const set = <K extends keyof HistoryFilterState>(key: K, v: HistoryFilterState[K]) => onChange({ ...value, [key]: v });
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
    <Input aria-label="Pesquisar pelo código do frete" placeholder="Código do frete" value={value.code} onChange={e => set('code', e.target.value)} />
    <select aria-label="Situação" className={select} value={value.status} onChange={e => set('status', e.target.value as HistoryStatusFilter)}>
      {STATUS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
    </select>
    <select aria-label="Obra" className={select} value={value.workId} onChange={e => set('workId', e.target.value)}>
      <option value="">Todas as obras</option>{works.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
    </select>
    <Input type="date" aria-label="Data inicial" value={value.from} onChange={e => set('from', e.target.value)} />
    <Input type="date" aria-label="Data final" value={value.to} onChange={e => set('to', e.target.value)} />
  </div>;
}
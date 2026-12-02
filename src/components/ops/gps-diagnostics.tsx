import { useSyncExternalStore } from 'react';
import { diagnosticSnapshot, diagnosticServerSnapshot, subscribeDiagnostics } from '@/lib/tracking-diagnostics';
export function GpsDiagnostics() {
  const rows = useSyncExternalStore(subscribeDiagnostics, diagnosticSnapshot, diagnosticServerSnapshot);
  const time = (value: string | null) => value ? new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }) : '—';
  return <details className="border-t py-3"><summary className="cursor-pointer text-sm font-semibold">Diagnóstico GPS · {rows.length} amostras recebidas</summary>
    <div className="max-h-60 overflow-auto"><table className="w-full text-left text-xs"><thead><tr>{['Captura', 'Envio', 'Servidor', 'Mapa', 'Animação concluída'].map(label => <th key={label} className="whitespace-nowrap p-2 font-semibold">{label}</th>)}</tr></thead><tbody>{rows.slice(0, 30).map(row => <tr key={row.id} className="border-t"><td className="p-2">{time(row.capturedAt)}</td><td className="p-2">{time(row.sentAt)}</td><td className="p-2">{time(row.serverAt)}</td><td className="p-2">{time(row.mapAt)}</td><td className="p-2">{row.renderMs === null ? '—' : `${Math.round(row.renderMs)} ms`}</td></tr>)}</tbody></table></div>
    {!rows.length && <p className="py-2 text-xs text-muted-foreground">Aguardando posições reais de motoristas autorizados.</p>}
  </details>;
}
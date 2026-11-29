import { Link } from '@tanstack/react-router';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { trackingUrl } from '@/lib/order-status';
import { useFreightForm } from './use-freight-creation';

export function SavedFreight() {
  const c = useFreightForm();
  if (!c.result) return null;
  const result = c.result;
  return <section className="mx-auto max-w-3xl py-8 text-center">
    <Check className="mx-auto h-10 w-10 text-success" /><h2 className="mt-4 text-2xl font-semibold">Frete salvo</h2>
    <p className="mt-2 text-sm text-muted-foreground">{result.code} · {result.tracking_code}</p>
    <img src={result.qr} alt="QR Code de rastreamento" className="mx-auto mt-6 h-56 w-56 rounded-md border border-border" />
    <div className="mt-6 flex flex-wrap justify-center gap-3">
      <Button variant="outline" onClick={() => { void navigator.clipboard.writeText(trackingUrl(result.tracking_code)); toast.success('Link copiado'); }}><Copy className="h-4 w-4" />Copiar rastreio</Button>
      <Button asChild><Link to="/ops/pedidos/$id" params={{ id: result.id }}><ExternalLink className="h-4 w-4" />Abrir frete salvo</Link></Button>
      <Button variant="outline" asChild><Link to="/ops">Voltar à operação</Link></Button>
    </div>
  </section>;
}
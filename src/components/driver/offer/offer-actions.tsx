import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { AcceptState } from '@/lib/driver-offer';

const BLOCK_TEXT: Record<string, string> = {
  unavailable: 'Esta oferta não está mais disponível.',
  negotiating: 'Há uma negociação de valor em andamento para esta oferta.',
  incompatible: 'O veículo cadastrado não atende a um requisito obrigatório.',
  unconfirmed: 'Marque a confirmação acima para liberar o aceite.',
};

export interface OfferActionsProps {
  state: AcceptState;
  acknowledged: boolean;
  onAcknowledge: (value: boolean) => void;
  busy: 'accept' | 'decline' | null;
  onAccept: () => void;
  onDecline: (reason: string) => void;
}

export function OfferActions({ state, acknowledged, onAcknowledge, busy, onAccept, onDecline }: OfferActionsProps) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const closed = state.block === 'unavailable';
  return (
    <>
      {/* Sits right above the driver tab bar, which owns the bottom safe area. */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-background px-4 pb-3 pt-2">
        <div className="mx-auto max-w-xl">
          {!closed && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
              <Checkbox className="h-6 w-6" checked={acknowledged} disabled={busy !== null}
                onCheckedChange={(checked) => onAcknowledge(checked === true)} />
              Li os requisitos obrigatórios deste frete
            </label>
          )}
          {state.block && <p className="mt-1 text-xs text-muted-foreground" role="status">{BLOCK_TEXT[state.block]}</p>}
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3">
            <Button type="button" variant="outline" className="h-12 text-sm font-bold uppercase" disabled={busy !== null || closed}
              onClick={() => setDeclining(true)}>Recusar</Button>
            <Button type="button" className="h-12 bg-brand text-sm font-black uppercase text-brand-foreground hover:bg-brand/90"
              disabled={busy !== null || !state.canAccept} onClick={onAccept}>
              <Check className="h-5 w-5" aria-hidden="true" />{busy === 'accept' ? 'Aceitando…' : 'Aceitar frete'}
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={declining} onOpenChange={(open) => { if (busy === null) setDeclining(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recusar esta oferta?</DialogTitle>
            <DialogDescription>A oferta sai da sua lista. O frete continua disponível para a operação e para os outros motoristas.</DialogDescription>
          </DialogHeader>
          <label className="block text-sm font-medium" htmlFor="offer-decline-reason">Motivo (opcional)</label>
          <Textarea id="offer-decline-reason" value={reason} maxLength={300} rows={3}
            onChange={(event) => setReason(event.target.value)} placeholder="Ex.: veículo indisponível na data" />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="h-12" disabled={busy !== null} onClick={() => setDeclining(false)}>Voltar</Button>
            <Button type="button" variant="destructive" className="h-12" disabled={busy !== null} onClick={() => onDecline(reason.trim())}>
              {busy === 'decline' ? 'Recusando…' : 'Recusar oferta'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

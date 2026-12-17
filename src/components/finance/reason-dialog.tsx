import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface ReasonDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  /** 0 torna o texto opcional. */
  minLength: number;
  reasonLabel?: string;
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** Confirmação com motivo, usada em pendências, estornos, reaberturas e aprovações. */
export function ReasonDialog({ open, title, description, confirmLabel, minLength, reasonLabel = "Motivo", busy = false, onConfirm, onClose }: ReasonDialogProps) {
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= minLength;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid) onConfirm(reason.trim());
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) { setReason(""); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reason-text">{reasonLabel}{minLength > 0 ? "" : " (opcional)"}</Label>
            <Textarea id="reason-text" value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} />
            {minLength > 0 ? <p className="text-xs text-muted-foreground">Mínimo de {minLength} caracteres. Fica registrado no histórico.</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={!valid || busy}>{busy ? "Salvando…" : confirmLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

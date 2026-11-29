import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PasswordField } from './password-field';
import { passwordPairError } from '@/lib/access-credentials';
import { setClientPassword } from '@/lib/client-password.functions';

export interface ClientPasswordDialogProps { clientId: string; name: string; email: string }

/** "Alterar senha" for an existing client account, with explicit confirmation. */
export function ClientPasswordDialog({ clientId, name, email }: ClientPasswordDialogProps) {
  const save = useServerFn(setClientPassword);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => { setPassword(''); setConfirm(''); setConfirming(false); setError(null); };
  async function submit() {
    setSaving(true);
    try {
      await save({ data: { client_id: clientId, password } });
      toast.success('Senha do cliente alterada com sucesso!');
      setOpen(false); reset();
    } catch (err) { setConfirming(false); setError(err instanceof Error ? err.message : 'Não foi possível alterar a senha.'); }
    finally { setSaving(false); }
  }
  return <>
    <Button variant="outline" onClick={() => { reset(); setOpen(true); }}><KeyRound />Alterar senha</Button>
    <Dialog open={open} onOpenChange={v => !saving && setOpen(v)}>
      <DialogContent>
        <DialogTitle>Alterar senha</DialogTitle>
        <DialogDescription>A nova senha passa a valer imediatamente na conta atual do cliente.</DialogDescription>
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); const problem = passwordPairError(password, confirm); if (problem) return setError(problem); setError(null); setConfirming(true); }}>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <label className="grid gap-1.5 text-sm">Nome do cliente<Input readOnly value={name} /></label>
          <label className="grid gap-1.5 text-sm">E-mail de acesso<Input readOnly value={email || 'Não informado'} /></label>
          <PasswordField label="Nova senha" autoComplete="new-password" required value={password} disabled={confirming} onChange={e => setPassword(e.target.value)} />
          <PasswordField label="Confirmar nova senha" autoComplete="new-password" required value={confirm} disabled={confirming} onChange={e => setConfirm(e.target.value)} />
          {confirming ? <div className="space-y-3 rounded-md border border-border p-3">
            <p className="text-sm font-medium">Tem certeza de que deseja alterar a senha deste cliente?</p>
            <div className="flex gap-2"><Button type="button" disabled={saving} onClick={submit}>{saving ? 'Salvando…' : 'Confirmar'}</Button><Button type="button" variant="outline" disabled={saving} onClick={() => setConfirming(false)}>Cancelar</Button></div>
          </div> : <Button type="submit">Salvar nova senha</Button>}
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
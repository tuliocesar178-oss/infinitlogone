import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { accessPasswordSchema } from './access-credentials';
import { canChangeClientPassword, isChangeableClientAccount } from './client-password';

async function callerRoles(context: { supabase: any; userId: string }): Promise<string[]> {
  const { data, error } = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  if (error) throw new Error('Não foi possível conferir sua permissão.');
  return (data ?? []).map((row: { role: string }) => row.role);
}

export const clientPasswordPermission = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ allowed: canChangeClientPassword(await callerRoles(context)) }));

/** Staff update an existing client's Auth password; never creates accounts or stores passwords. */
export const setClientPassword = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ client_id: z.string().uuid(), password: accessPasswordSchema }))
  .handler(async ({ data, context }) => {
    if (!canChangeClientPassword(await callerRoles(context))) throw new Error('Você não tem permissão para alterar senhas de clientes.');
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const audit = (result: string) => db.from('activity_log').insert({ actor_id: context.userId, action: 'client_password_set_by_staff', entity_type: 'client', entity_id: data.client_id, description: `Alteração de senha do cliente: ${result}`, metadata: { result } });
    const fail = async (result: string, message: string): Promise<never> => { await audit(result); throw new Error(message); };
    const client = await db.from('clients').select('user_id').eq('user_id', data.client_id).is('deleted_at', null).maybeSingle();
    if (client.error || !client.data) return fail('cliente_inexistente', 'Cliente não encontrado.');
    const identity = await db.from('operational_identities').select('auth_user_id').eq('id', data.client_id).maybeSingle();
    const authId = identity.data?.auth_user_id;
    if (identity.error || !authId) return fail('sem_conta', 'Este cliente ainda não tem conta de acesso. Crie o acesso antes de alterar a senha.');
    const live = await db.auth.admin.getUserById(authId);
    if (live.error || !live.data.user) return fail('conta_inexistente', 'A conta de acesso deste cliente não foi encontrada.');
    const roles = await db.from('user_roles').select('role').eq('user_id', authId);
    if (roles.error || !isChangeableClientAccount((roles.data ?? []).map(r => r.role))) return fail('conta_nao_cliente', 'Esta conta não pode ter a senha alterada por aqui.');
    const updated = await db.auth.admin.updateUserById(authId, { password: data.password });
    if (updated.error) return fail('falha', /weak|guess|pwned/i.test(updated.error.message) ? 'Senha muito fraca ou comum. Escolha outra senha.' : 'Não foi possível alterar a senha.');
    await audit('sucesso');
    return { ok: true };
  });
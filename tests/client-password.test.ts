import { describe, it, expect } from 'bun:test';
import { canChangeClientPassword, isChangeableClientAccount } from '../src/lib/client-password';
import { passwordPairError } from '../src/lib/access-credentials';

describe('alteração de senha de clientes', () => {
  it('administrador e equipe operacional podem alterar', () => {
    expect(canChangeClientPassword(['admin'])).toBe(true);
    expect(canChangeClientPassword(['operacional'])).toBe(true);
  });
  it('cliente, motorista e financeiro não podem alterar', () => {
    for (const role of ['client', 'driver', 'financeiro']) expect(canChangeClientPassword([role])).toBe(false);
  });
  it('somente contas exclusivamente de cliente podem ser alvo', () => {
    expect(isChangeableClientAccount(['client'])).toBe(true);
    expect(isChangeableClientAccount(['client', 'admin'])).toBe(false);
    expect(isChangeableClientAccount(['driver'])).toBe(false);
    expect(isChangeableClientAccount([])).toBe(false);
  });
  it('exige no mínimo 8 caracteres e confirmação igual', () => {
    expect(passwordPairError('', '')).not.toBeNull();
    expect(passwordPairError('1234567', '1234567')).not.toBeNull();
    expect(passwordPairError('senhaNova9', 'senhaNova8')).toContain('não conferem');
    expect(passwordPairError('senhaNova9', 'senhaNova9')).toBeNull();
  });
});
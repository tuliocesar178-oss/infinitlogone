import { describe, expect, test } from 'bun:test';
import { offerAwaitingDriver } from '../src/lib/freight-offers';

describe('vigência das ofertas do motorista', () => {
  test('oferta pendente continua visível mesmo com o prazo antigo vencido', () => {
    expect(offerAwaitingDriver({ status: 'pending', expires_at: '2020-01-01T00:00:00Z' })).toBe(true);
  });

  test('negociação também permanece aberta sem depender de expires_at', () => {
    expect(offerAwaitingDriver({ status: 'negotiating', expires_at: '2020-01-01T00:00:00Z' })).toBe(true);
    expect(offerAwaitingDriver({ status: 'negotiating', expires_at: null })).toBe(true);
  });

  test('aceite ou cancelamento pela operação encerra a exibição da oferta', () => {
    expect(offerAwaitingDriver({ status: 'accepted', expires_at: null })).toBe(false);
    expect(offerAwaitingDriver({ status: 'cancelled', expires_at: null })).toBe(false);
  });

  test('a recusa continua ocultando somente a oferta daquele motorista', () => {
    expect(offerAwaitingDriver({ status: 'declined', expires_at: null })).toBe(false);
  });
});

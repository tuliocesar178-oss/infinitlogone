import { describe, expect, test } from 'bun:test';
import { DRIVER_OFFER_HISTORY_STATUSES, offerAwaitingDriver, showsInDriverOfferHistory } from '../src/lib/freight-offers';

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

describe('histórico de ofertas do motorista', () => {
  test('a oferta recusada não entra no histórico', () => {
    expect(DRIVER_OFFER_HISTORY_STATUSES).not.toContain('declined');
    expect(showsInDriverOfferHistory('declined')).toBe(false);
  });

  test('só a oferta aceita entra no histórico', () => {
    expect([...DRIVER_OFFER_HISTORY_STATUSES]).toEqual(['accepted']);
    expect(showsInDriverOfferHistory('accepted')).toBe(true);
    expect(showsInDriverOfferHistory('expired')).toBe(false);
    expect(showsInDriverOfferHistory('cancelled')).toBe(false);
  });

  test('uma oferta ainda aberta não aparece como concluída', () => {
    expect(showsInDriverOfferHistory('pending')).toBe(false);
    expect(showsInDriverOfferHistory('negotiating')).toBe(false);
  });
});

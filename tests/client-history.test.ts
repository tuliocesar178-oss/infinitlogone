import { describe, expect, it } from 'bun:test';
import { CLIENT_HISTORY_FILTER, isClientHistoryOrder } from '../src/lib/client-history';

describe('client completed freight history', () => {
  const matches = (status: string, deleted_at: string | null) =>
    CLIENT_HISTORY_FILTER.includes('deleted_at.is.null') && deleted_at === null ||
    CLIENT_HISTORY_FILTER.includes(`status.in.(${['delivered', 'finalized'].join(',')})`) && isClientHistoryOrder({ status });

  it('retains Tulio delivered freights after operational deletion', () => {
    expect(matches('delivered', '2026-11-04T12:40:22.959Z')).toBe(true);
  });
  it('retains finalized historical freights', () => {
    expect(matches('finalized', '2026-11-04T12:40:22.959Z')).toBe(true);
  });
  it('never restores deleted active or cancelled routes', () => {
    expect(matches('loading', '2026-11-04T12:40:07.078Z')).toBe(false);
    expect(matches('cancelled', '2026-11-04T12:40:07.078Z')).toBe(false);
  });
  it('keeps undeleted active freight visible but outside completed history', () => {
    expect(matches('loading', null)).toBe(true);
    expect(isClientHistoryOrder({ status: 'loading' })).toBe(false);
  });
});
import { historyStatusRule, historyRange, codeSearchPattern } from '../src/lib/client-history';
describe('filtros do histórico do cliente', () => {
  it('"Todos" não restringe a fretes ativos', () => { expect(historyStatusRule('all')).toBeNull(); });
  it('em andamento exclui entregues, concluídos e cancelados', () => { expect(historyStatusRule('active')).toEqual({ op: 'not_in', values: ['delivered', 'finalized', 'cancelled'] }); });
  it('cancelados filtram somente cancelados', () => { expect(historyStatusRule('cancelled')).toEqual({ op: 'in', values: ['cancelled'] }); });
  it('paginação carrega 25 por vez sem limite total', () => { expect(historyRange(0)).toEqual([0, 24]); expect(historyRange(2)).toEqual([50, 74]); });
  it('pesquisa por código remove curingas', () => { expect(codeSearchPattern(' PED-03%4 ')).toBe('%PED-034%'); expect(codeSearchPattern('  ')).toBeNull(); });
});

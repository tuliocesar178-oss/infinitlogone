import { describe, expect, it } from 'bun:test';
import { NAV_GROUPS } from '../src/components/app-shell';

const clientItems = () => NAV_GROUPS.client.flatMap((group) => group.items);

it('menu Financeiro contém somente Financeiro e Faturamento', () => {
  expect(NAV_GROUPS.financeiro.flatMap((group) => group.items).map((item) => item.to)).toEqual([
    '/ops/financeiro', '/ops/faturamento',
  ]);
});

describe('abas do app do cliente', () => {
  it('mostra somente rastreamento, histórico, documentos e relatórios', () => {
    expect(clientItems().map((item) => item.label)).toEqual([
      'Rastreamento',
      'Histórico de Fretes',
      'Documentos',
      'Relatórios',
    ]);
  });

  it('não tem as abas Perfil e Financeiro', () => {
    const labels = clientItems().map((item) => item.label);
    expect(labels).not.toContain('Perfil');
    expect(labels).not.toContain('Financeiro');
  });

  it('cada aba aponta para uma tela do portal do cliente', () => {
    for (const item of clientItems()) {
      expect(item.to).toMatch(/^\/client(\/|$)/);
    }
  });
});

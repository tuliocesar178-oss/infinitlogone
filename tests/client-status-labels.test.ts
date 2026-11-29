import { describe, expect, it } from 'bun:test';
import {
  clientEventLabel,
  clientHistoryEvents,
  clientStatusLabel,
  isClientHiddenStatus,
  PUBLIC_TIMELINE,
  publicStatus,
  STATUS_LABEL,
} from '../src/lib/order-status';

const FORBIDDEN = /aguardando motorista|motorista confirmado/i;

const ALL_STATUSES = Object.keys(STATUS_LABEL);

describe('rótulos de situação visíveis ao cliente', () => {
  it('esconde "Aguardando motorista" atrás da fase de preparação', () => {
    expect(clientStatusLabel('awaiting_driver')).toBe('Preparando para coleta');
  });

  it('esconde "Motorista confirmado" atrás do deslocamento para coleta', () => {
    expect(clientStatusLabel('driver_assigned')).toBe('Em deslocamento para coleta');
  });

  it('nenhuma situação aparece para o cliente com os rótulos retirados', () => {
    for (const status of ALL_STATUSES) {
      expect(clientStatusLabel(status)).not.toMatch(FORBIDDEN);
    }
  });

  it('o status público nunca devolve os rótulos retirados', () => {
    for (const status of ALL_STATUSES) {
      expect(publicStatus(status).label).not.toMatch(FORBIDDEN);
    }
  });

  it('a linha do tempo pública não tem a etapa de motorista confirmado', () => {
    expect(PUBLIC_TIMELINE.map((step) => step.label).join(' | ')).not.toMatch(FORBIDDEN);
    expect(PUBLIC_TIMELINE.some((step) => step.key === 'driver_assigned')).toBe(false);
  });

  it('a linha do tempo pública mantém a etapa de deslocamento no lugar certo', () => {
    expect(PUBLIC_TIMELINE.map((step) => step.key)).toEqual([
      'preparing',
      'en_route_pickup',
      'loaded',
      'in_transit',
      'near_destination',
      'delivered',
    ]);
    // O progresso depende da chave existir na linha do tempo.
    expect(PUBLIC_TIMELINE.map((step) => step.key)).toContain(publicStatus('driver_assigned').key);
    expect(PUBLIC_TIMELINE.map((step) => step.key)).toContain(publicStatus('en_route_pickup').key);
  });
});

describe('histórico da rota para o cliente', () => {
  const events = [
    { to_status: 'created', event_type: 'status_change', created_at: '2026-11-17T16:29:30.000Z' },
    { to_status: 'awaiting_driver', event_type: 'status_change', created_at: '2026-11-17T16:29:30.000Z' },
    { to_status: 'driver_assigned', event_type: 'status_change', created_at: '2026-11-17T16:34:19.000Z' },
    { to_status: 'en_route_pickup', event_type: 'status_change', created_at: '2026-11-17T16:39:08.000Z' },
    { to_status: null, event_type: 'geofence_transition', created_at: '2026-11-17T16:55:45.000Z' },
  ];

  it('remove os eventos de espera e de confirmação do motorista', () => {
    const visible = clientHistoryEvents(events);
    expect(visible.map((e) => e.to_status)).toEqual(['created', 'en_route_pickup', null]);
  });

  it('mantém eventos sem situação, como transições de cercamento', () => {
    expect(clientHistoryEvents(events).some((e) => e.event_type === 'geofence_transition')).toBe(true);
  });

  it('um histórico só com etapas internas fica vazio', () => {
    expect(
      clientHistoryEvents([
        { to_status: 'awaiting_driver', event_type: 'status_change', created_at: '2026-11-17T16:29:30.000Z' },
        { to_status: 'driver_assigned', event_type: 'status_change', created_at: '2026-11-17T16:34:19.000Z' },
      ]),
    ).toEqual([]);
  });

  it('rotula situações conhecidas e mantém o tipo nos demais', () => {
    expect(clientEventLabel('in_transit')).toBe('Em Trânsito');
    expect(clientEventLabel('driver_assigned')).toBe('Em deslocamento para coleta');
    expect(clientEventLabel(null, 'geofence_transition')).toBe('geofence_transition');
    expect(clientEventLabel('unknown_flag', 'geofence_transition')).toBe('geofence_transition');
  });

  it('marca como internas somente as duas situações retiradas', () => {
    expect(isClientHiddenStatus('awaiting_driver')).toBe(true);
    expect(isClientHiddenStatus('driver_assigned')).toBe(true);
    expect(isClientHiddenStatus('en_route_pickup')).toBe(false);
    expect(isClientHiddenStatus(null)).toBe(false);
    expect(isClientHiddenStatus(undefined)).toBe(false);
  });
});

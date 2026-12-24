export interface FreightPublicationFacts {
  testMode: boolean;
  clientName: string;
  workRequired: boolean;
  workId: string;
  originError: string | null;
  destinationError: string | null;
  routeReady: boolean;
  configurationReady: boolean;
  bodyCompatible: boolean;
  calculationPending: boolean;
  clientAmount: number;
  driverAmount: number;
  applicableFloor: number | null;
  mode: 'automatic' | 'manual';
  driverId: string;
  /** Missing reservation data; checked in every mode because the database refuses it too. */
  reservationError?: string | null;
}
/** Same production guards, evaluated together instead of at wizard steps. */
export function freightPublicationError(facts: FreightPublicationFacts): string | null {
  if (facts.reservationError) return facts.reservationError;
  if (!facts.testMode) {
    if (!facts.clientName.trim()) return 'Informe o nome do cliente.';
    if (facts.workRequired && !facts.workId) return 'Selecione a obra de destino.';
    if (facts.originError) return `Coleta: ${facts.originError}`;
    if (facts.destinationError) return `Entrega: ${facts.destinationError}`;
    if (!facts.routeReady) return 'Aguarde o cálculo rodoviário e confirme os pontos da rota.';
    if (!facts.configurationReady) return 'Escolha a configuração efetiva do veículo e informe os eixos.';
    if (!facts.bodyCompatible) return 'Escolha uma carroceria compatível.';
    if (facts.calculationPending) return 'Aguarde o cálculo ANTT terminar.';
    if (!Number.isFinite(facts.clientAmount) || facts.clientAmount <= 0) return 'Informe o valor cobrado do cliente.';
  }
  if (!Number.isFinite(facts.driverAmount) || facts.driverAmount <= 0) return 'Informe o valor destinado ao motorista antes de publicar.';
  if (facts.applicableFloor != null && facts.driverAmount < facts.applicableFloor) return 'Valor do motorista abaixo do piso mínimo ANTT. Ajuste o valor do motorista ou reclassifique a operação.';
  if (facts.mode === 'manual' && !facts.driverId) return 'Selecione um motorista para a distribuição manual.';
  return null;
}

export function shouldResumeFreightReadOnly(status: string, driverId: string | null, offerCount: number): boolean {
  return offerCount > 0 || Boolean(driverId) || !['planning', 'created', 'preparing', 'awaiting_driver'].includes(status);
}
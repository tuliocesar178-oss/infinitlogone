export interface FreightOfferVisibility {
  status: string;
  expires_at: string | null;
}

/**
 * Uma oferta aberta não possui validade. O campo legado expires_at é ignorado
 * para que ofertas antigas continuem disponíveis até uma decisão explícita.
 */
export function offerAwaitingDriver(offer: FreightOfferVisibility): boolean {
  return offer.status === "pending" || offer.status === "negotiating";
}

/**
 * Estados de oferta que entram no histórico visível ao motorista.
 * Só o aceite conta: recusa, expiração e cancelamento ficam de fora.
 */
export const DRIVER_OFFER_HISTORY_STATUSES = ["accepted"] as const;

export function showsInDriverOfferHistory(status: string): boolean {
  return (DRIVER_OFFER_HISTORY_STATUSES as readonly string[]).includes(status);
}

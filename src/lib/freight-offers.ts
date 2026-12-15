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

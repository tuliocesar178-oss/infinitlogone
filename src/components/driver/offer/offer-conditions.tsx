import { CircleDollarSign, FileText, Phone } from 'lucide-react';
import { brl, labelOf, PAYMENT_METHODS, PAYMENT_TERMS } from '@/lib/pf';
import { pricePerKm, type DriverOffer } from '@/lib/driver-offer';
import { OfferBlock, OfferField, OfferFields, PhoneLink } from './offer-block';

/** Document numbers are shown as registered; nothing here states that a document was issued. */
export function OfferDocuments({ data }: { data: DriverOffer }) {
  const { order } = data;
  return (
    <OfferBlock title="Documentação e exigências" icon={<FileText className="h-4 w-4" />} hint="Documentos, rastreamento e acesso">
      <OfferFields>
        <OfferField label="Nº da nota fiscal cadastrado" essential value={order.invoice_number} />
        <OfferField label="Nº do CT-e cadastrado" essential value={order.cte_number} />
        <OfferField label="Nº do MDF-e cadastrado" essential value={order.mdfe_number} />
        <OfferField label="Rastreamento pelo aplicativo" essential
          value={order.tracking_required == null ? null : order.tracking_required ? 'Obrigatório' : 'Não exigido'} />
        <OfferField label="Exigências cadastradas pela operação" value={order.special_requirements} className="col-span-2" />
        <OfferField label="Orientações de acesso ao local de entrega" value={order.delivery_instructions} className="col-span-2" />
      </OfferFields>
      <p className="mt-4 text-xs text-muted-foreground">
        Os números acima são os informados no cadastro do frete. A emissão dos documentos é confirmada pela operação.
      </p>
    </OfferBlock>
  );
}

export function OfferPayment({ data }: { data: DriverOffer }) {
  const { offer, order, payment } = data;
  const price = Number(offer.offered_price ?? 0);
  const perKm = pricePerKm(price, order.distance_km);
  const method = payment?.method ? labelOf(PAYMENT_METHODS, payment.method) : null;
  const term = payment?.term ? labelOf(PAYMENT_TERMS, payment.term) : null;
  return (
    <OfferBlock title="Valores e pagamento" icon={<CircleDollarSign className="h-4 w-4" />} hint={brl(price)}>
      <OfferFields>
        <OfferField label="Valor total oferecido" essential value={brl(price)} />
        <OfferField label="Valor por quilômetro" value={perKm != null ? brl(perKm) : null} />
        <OfferField label="Forma de pagamento" essential value={method} />
        <OfferField label="Prazo previsto para pagamento" essential value={term} />
        <OfferField label="Pedágio estimado na rota" value={order.estimated_tolls ? brl(Number(order.estimated_tolls)) : null} />
        <OfferField label="Condições adicionais" value={payment?.notes} className="col-span-2" />
      </OfferFields>
    </OfferBlock>
  );
}

function Contact({ title, name, phone, whatsapp, instructions }: {
  title: string; name: string | null; phone: string | null; whatsapp: string | null; instructions: string | null;
}) {
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</h3>
      <OfferFields className="mt-2">
        <OfferField label="Responsável" essential value={name} />
        <OfferField label="Telefone" essential value={phone ? <PhoneLink phone={phone} /> : null} />
        <OfferField label="WhatsApp" value={whatsapp && whatsapp !== phone ? <PhoneLink phone={whatsapp} /> : null} />
        <OfferField label="Instruções" value={instructions} className="col-span-2" />
      </OfferFields>
    </div>
  );
}

export function OfferContacts({ data }: { data: DriverOffer }) {
  const { order } = data;
  return (
    <OfferBlock title="Contatos operacionais" icon={<Phone className="h-4 w-4" />} hint="Responsáveis pela coleta e entrega">
      <div className="space-y-5">
        <Contact title="Coleta" name={order.pickup_contact_name} phone={order.pickup_phone} whatsapp={order.pickup_whatsapp} instructions={order.pickup_instructions} />
        <Contact title="Entrega" name={order.delivery_contact_name} phone={order.delivery_phone} whatsapp={order.delivery_whatsapp} instructions={order.delivery_instructions} />
      </div>
    </OfferBlock>
  );
}

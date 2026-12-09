import { Link } from '@tanstack/react-router';
import { Repeat2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface RepeatFreightButtonProps {
  orderId: string;
  code?: string;
  /** Icon-only for dense rows; the label stays available to assistive technology. */
  compact?: boolean;
  className?: string;
}

/**
 * Only navigates to the single creation form with the source id.
 * No record is created on click, so repeated clicks cannot duplicate a freight.
 */
export function RepeatFreightButton({ orderId, code, compact = false, className }: RepeatFreightButtonProps) {
  const label = code ? `Repetir frete ${code}` : 'Repetir frete';
  return <Link to="/ops/pedidos/novo" search={{ repetir: orderId }} title={label} aria-label={label}
    className={cn(compact
      ? 'flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-brand/10 hover:text-brand focus-visible:outline-2 focus-visible:outline-ring'
      : 'inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-4 py-2 text-sm font-semibold text-brand hover:bg-brand/20 focus-visible:outline-2 focus-visible:outline-ring', className)}>
    <Repeat2 className="h-4 w-4" />{!compact && 'Repetir frete'}
  </Link>;
}

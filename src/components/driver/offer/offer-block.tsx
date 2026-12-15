import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface OfferBlockProps extends ComponentProps<'details'> {
  title: string;
  icon: ReactNode;
  /** Short text shown beside the title while the block is closed. */
  hint?: string;
}

/** Native details keeps the blocks light on low-memory phones: no JS state, no animation. */
export function OfferBlock({ title, icon, hint, children, className, ...props }: OfferBlockProps) {
  return (
    <details {...props} className={cn('group/block rounded-xl border border-border bg-surface', className)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand" aria-hidden="true">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold uppercase tracking-wide">{title}</span>
          {hint && <span className="block truncate text-xs text-muted-foreground group-open/block:hidden">{hint}</span>}
        </span>
        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground group-open/block:rotate-180" aria-hidden="true" />
      </summary>
      <div className="border-t border-border px-4 py-4">{children}</div>
    </details>
  );
}

export interface OfferFieldProps {
  label: string;
  value: ReactNode;
  /** Essential fields stay visible as "Não informado"; the others disappear when empty. */
  essential?: boolean;
  className?: string;
}

export function OfferField({ label, value, essential = false, className }: OfferFieldProps) {
  const empty = value == null || value === '' || value === false;
  if (empty && !essential) return null;
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 break-words text-sm font-semibold', empty && 'font-normal text-muted-foreground')}>
        {empty ? 'Não informado' : value}
      </dd>
    </div>
  );
}

export function OfferFields({ children, className }: ComponentProps<'dl'>) {
  return <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-4', className)}>{children}</dl>;
}

export function PhoneLink({ phone }: { phone: string | null }) {
  const digits = (phone ?? '').replace(/[^\d+]/g, '');
  if (!phone || digits.length < 8) return null;
  return <a href={`tel:${digits}`} className="font-semibold text-brand underline underline-offset-2">{phone}</a>;
}

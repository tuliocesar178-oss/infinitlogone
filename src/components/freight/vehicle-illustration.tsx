import { vehicleCategory } from '@/lib/vehicle-antt';
import vanderleiaAsset from '@/assets/vanderleia-infinitlog.png.asset.json';
import vucAsset from '@/assets/vuc-infinitlog.png.asset.json';
import fiorinoAsset from '@/assets/fiorino-infinitlog.png.asset.json';

/** Schematics distinguish configurations without implying unregistered capacities. */
export function VehicleIllustration({ name }: { name: string }) {
  const category = vehicleCategory(name);
  const value = name.toLocaleLowerCase('pt-BR');
  if (value.startsWith('fiorino')) {
    return <img src={fiorinoAsset.url} alt={`Ilustração de ${name}`} width={1774} height={887}
      loading="lazy" className="h-14 w-28 shrink-0 object-contain" />;
  }
  if (value === 'vuc') {
    return <img src={vucAsset.url} alt={`Ilustração de ${name}`} width={1774} height={887}
      loading="lazy" className="h-14 w-28 shrink-0 object-contain" />;
  }
  if (value.startsWith('vanderleia') || value.startsWith('carreta') || /^(truck|bi[ -]?truck)$/.test(value)) {
    return <img src={vanderleiaAsset.url} alt={`Ilustração de ${name}`} width={1774} height={887}
      loading="lazy" className="h-14 w-28 shrink-0 object-contain" />;
  }
  const van = /^(van|furg|fiorino)/.test(value) && !value.startsWith('vanderleia');
  const open = /picape|pickup/.test(value);
  const articulated = /bitrem|bitren|rodotrem/.test(value);
  const heavy = category === 'Pesados';
  return <svg viewBox="0 0 180 64" className="h-14 w-28 shrink-0 text-primary" role="img" aria-label={`Ilustração de ${name}`}>
    <g fill="currentColor">
      {value === 'moto' ? <path d="M20 46h35l20-20h20l12 19h-9l-8-12H80L59 53H20zM86 20h20v5H86z" /> : van ? <path d="M10 24h17l15-13h67l20 13v27H10zm20 2h23V15H44zm28-11v11h45V15z" fillRule="evenodd" /> : <>
        <path d="M7 27h20l11 12v12H7zm6 3v11h18l-9-11z" fillRule="evenodd" />
        {open ? <path d="M39 38h51V26h6v25H39z" /> : <path d={heavy ? 'M42 12h100v35H42z' : 'M42 15h76v32H42z'} />}
        <path d="M38 49h109v4H38z" />
        {articulated && <path d="M149 14h26v33h-26zm-1 35h29v4h-29z" />}
      </>}
      <circle cx="23" cy="51" r="8" /><circle cx={van ? 109 : 78} cy="51" r="8" />
      {!van && !open && <circle cx={heavy ? 128 : 98} cy="51" r="8" />}
      {heavy && <circle cx="108" cy="51" r="8" />}
      {articulated && <circle cx="164" cy="51" r="8" />}
    </g>
    <g fill="var(--color-surface)"><circle cx="23" cy="51" r="3"/><circle cx={van ? 109 : 78} cy="51" r="3"/></g>
    <path d="M8 60h166" stroke="var(--color-border)" strokeWidth="2" />
  </svg>;
}
import { RACERS, type RacerId } from '@magical-athlete/shared';

interface RacerCardProps {
  racerId: RacerId;
  copiedPowerId?: RacerId;
  selected?: boolean;
  disabled?: boolean;
  compact?: boolean;
  ownerColor?: string;
  ownerName?: string;
  statusTag?: string;
  onClick?: () => void;
}

export function RacerCard({
  racerId,
  copiedPowerId,
  selected = false,
  disabled = false,
  compact = false,
  ownerColor,
  ownerName,
  statusTag,
  onClick,
}: RacerCardProps) {
  const racer = RACERS[racerId];
  const powerSource = copiedPowerId && copiedPowerId !== racerId ? RACERS[copiedPowerId] : racer;

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      className={[
        'group relative flex flex-col text-left bg-white rounded-xl overflow-hidden transition-transform',
        selected
          ? 'border-[3px] border-ink shadow-[4px_4px_0_#111114] -translate-y-1 ring-2 ring-marigold'
          : 'ink-card-sm',
        onClick && !disabled ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default',
        disabled ? 'opacity-50' : '',
        compact ? 'p-2.5' : 'p-3',
      ].join(' ')}
    >
      {/* Top CMYK accent strip */}
      <div
        className="flex items-center justify-between gap-2 -mx-3 -mt-3 px-3 py-2 mb-2 border-b-2 border-ink"
        style={{ backgroundColor: racer.accent }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-lg leading-none bg-white/90 rounded-md px-1 py-0.5 border border-ink">
            {racer.badge}
          </span>
          <span className="font-display text-sm tracking-tight text-ink truncate bg-white/90 px-1.5 py-0.5 rounded border border-ink">
            {racer.name}
          </span>
        </div>
        {statusTag && (
          <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 bg-ink text-paper rounded shrink-0">
            {statusTag}
          </span>
        )}
      </div>

      {/* Power title */}
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink/70">
          {powerSource.powerTitle}
        </span>
        {copiedPowerId && copiedPowerId !== racerId && (
          <span className="text-[10px] font-mono font-bold bg-marigold text-ink px-1.5 py-0.5 rounded border border-ink">
            as {RACERS[copiedPowerId].name}
          </span>
        )}
      </div>

      {/* Ability text */}
      <p className={compact ? 'text-xs leading-snug text-ink font-medium' : 'text-[13px] leading-snug text-ink font-medium'}>
        {powerSource.powerText}
      </p>

      {!compact && racer.bio && (
        <p className="mt-2 pt-1.5 border-t border-ink/15 text-[11px] italic text-ink/65">
          “{racer.bio}”
        </p>
      )}

      {ownerName && (
        <div className="mt-2 pt-1.5 border-t border-ink/15 flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full border border-ink shrink-0"
            style={{ backgroundColor: ownerColor || '#111114' }}
          />
          <span className="text-[11px] font-bold text-ink/80 truncate">{ownerName}</span>
        </div>
      )}
    </button>
  );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RACERS, type RacerId } from '@magical-athlete/shared';
import { getCardArt } from '../lib/cardArt';
import { sfx } from '../lib/sound';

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

const HOLD_DELAY_MS = 280;
const MOVE_CANCEL_PX = 10;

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
  const artSrc = getCardArt(racerId);
  const [tilt, setTilt] = useState<{ rx: number; ry: number } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearHoldTimer();
  }, []);

  // Close preview if pointer is released anywhere on the screen
  useEffect(() => {
    if (!previewOpen) return;
    const close = () => setPreviewOpen(false);
    window.addEventListener('pointerup', close);
    window.addEventListener('pointercancel', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerup', close);
      window.removeEventListener('pointercancel', close);
      window.removeEventListener('blur', close);
    };
  }, [previewOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    suppressNextClickRef.current = false;
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      suppressNextClickRef.current = true;
      setPreviewOpen(true);
      sfx.cardFlip();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(15);
        } catch {
          // ignore on unsupported devices
        }
      }
    }, HOLD_DELAY_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (startPointRef.current && holdTimerRef.current !== null) {
      const dx = e.clientX - startPointRef.current.x;
      const dy = e.clientY - startPointRef.current.y;
      if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
        clearHoldTimer();
      }
    }

    if (e.pointerType === 'mouse' && !disabled) {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      setTilt({ rx: -py * 10, ry: px * 10 });
    }
  };

  const handlePointerUpOrCancel = () => {
    clearHoldTimer();
    startPointRef.current = null;
    if (previewOpen) {
      setPreviewOpen(false);
    }
  };

  const handleMouseLeave = () => {
    setTilt(null);
    clearHoldTimer();
  };

  const handleClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (!disabled && onClick) {
      onClick();
    }
  };

  const tiltStyle: React.CSSProperties | undefined = tilt
    ? {
        transform: `perspective(700px) rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg) translateY(-3px)`,
      }
    : undefined;

  const previewModal =
    previewOpen && artSrc && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] bg-ink/80 backdrop-blur-sm flex flex-col items-center justify-center p-4 select-none touch-none animate-pop"
            onPointerUp={() => setPreviewOpen(false)}
            onClick={() => setPreviewOpen(false)}
            onContextMenu={(e) => e.preventDefault()}
            role="dialog"
            aria-label={`${racer.name} card preview`}
          >
            <div className="w-[min(84vw,340px)] rounded-3xl overflow-hidden border-[3px] border-white shadow-[0_18px_48px_rgba(0,0,0,0.65)] bg-ink">
              <img
                src={artSrc}
                alt={`${racer.name} full preview`}
                draggable={false}
                className="w-full h-auto block select-none pointer-events-none"
              />
            </div>
            {copiedPowerId && copiedPowerId !== racerId && (
              <div className="mt-3 px-3 py-1 rounded-full bg-marigold text-ink border-2 border-ink font-mono text-xs font-extrabold shadow">
                Using {RACERS[copiedPowerId].name}&apos;s power
              </div>
            )}
            <p className="mt-2.5 text-[11px] font-mono font-bold uppercase tracking-wider text-white/80">
              Release to close
            </p>
          </div>,
          document.body,
        )
      : null;

  if (artSrc) {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onMouseLeave={handleMouseLeave}
          onContextMenu={(e) => e.preventDefault()}
          style={tiltStyle}
          aria-disabled={disabled || !onClick}
          aria-label={`${racer.name} — ${powerSource.powerTitle}: ${powerSource.powerText}. Hold to preview.`}
          title={`${racer.name}: ${powerSource.powerText} (Hold to zoom)`}
          className={[
            'group card-sheen no-callout relative flex flex-col text-left bg-ink rounded-xl sm:rounded-2xl overflow-hidden transition-all duration-150 animate-pop select-none',
            selected
              ? 'ring-[2.5px] sm:ring-[3px] ring-marigold shadow-[3px_3px_0_#111114] sm:shadow-[5px_5px_0_#111114] -translate-y-0.5 sm:-translate-y-1'
              : 'shadow-[2px_2px_0_#111114] hover:shadow-[4px_4px_0_#111114]',
            onClick && !disabled ? 'cursor-pointer' : 'cursor-zoom-in',
            disabled ? 'opacity-55 grayscale-[35%]' : '',
          ].join(' ')}
        >
          <div className="relative w-full aspect-[854/1184] bg-ink overflow-hidden">
            <img
              src={artSrc}
              alt={`${racer.name} racer card`}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="w-full h-full object-cover select-none pointer-events-none transition-transform duration-200 group-hover:scale-[1.02]"
            />

            {statusTag && (
              <span className="absolute top-1 right-1 sm:top-2 sm:right-2 text-[8px] sm:text-[10px] font-mono font-bold uppercase px-1 sm:px-1.5 py-0.5 bg-ink/90 text-paper rounded border border-paper/40 shadow-sm">
                {statusTag}
              </span>
            )}

            {selected && !onClick && (
              <span className="absolute bottom-1 left-1 sm:bottom-2 sm:left-2 text-[8px] sm:text-[9px] font-mono font-extrabold uppercase px-1 sm:px-1.5 py-0.5 bg-marigold text-ink rounded border border-ink shadow-sm animate-pulse">
                ⚡ TURN
              </span>
            )}

            {copiedPowerId && copiedPowerId !== racerId && (
              <span className="absolute top-1 left-1 sm:top-2 sm:left-2 text-[8px] sm:text-[10px] font-mono font-bold bg-marigold text-ink px-1 sm:px-1.5 py-0.5 rounded border border-ink shadow-sm truncate max-w-[85%]">
                as {RACERS[copiedPowerId].name}
              </span>
            )}
          </div>

          {ownerName && (
            <div className="px-1.5 py-1 sm:px-2.5 sm:py-1.5 bg-white border-t-2 border-ink flex items-center gap-1 sm:gap-1.5">
              <span
                className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border border-ink shrink-0"
                style={{ backgroundColor: ownerColor || '#111114' }}
              />
              <span className="text-[10px] sm:text-[11px] font-bold text-ink truncate">
                {ownerName}
              </span>
            </div>
          )}
        </button>
        {previewModal}
      </>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      className={[
        'group relative flex flex-col text-left bg-white rounded-xl overflow-hidden transition-transform animate-pop',
        selected
          ? 'border-[3px] border-ink shadow-[4px_4px_0_#111114] -translate-y-1 ring-2 ring-marigold'
          : 'ink-card-sm',
        onClick && !disabled ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default',
        disabled ? 'opacity-50' : '',
        compact ? 'p-2.5' : 'p-3',
      ].join(' ')}
    >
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

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  content?: string | null;
  children: React.ReactElement;
  placement?: 'top' | 'bottom';
  delayMs?: number;
  className?: string;
}

export function Tooltip({
  content,
  children,
  placement = 'top',
  delayMs = 130,
  className = 'inline-flex',
}: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ x: number; y: number; side: 'top' | 'bottom' }>({
    x: 0,
    y: 0,
    side: placement,
  });

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const pad = 12;
    const clampedX = Math.max(pad + 90, Math.min(window.innerWidth - pad - 90, centerX));

    let side = placement;
    if (side === 'top' && rect.top < 56) side = 'bottom';
    if (side === 'bottom' && window.innerHeight - rect.bottom < 56) side = 'top';

    const y = side === 'top' ? rect.top - 8 : rect.bottom + 8;
    setCoords({ x: clampedX, y, side });
  };

  const handleOpen = () => {
    if (!content) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      updatePosition();
      setOpen(true);
    }, delayMs);
  };

  const handleClose = () => {
    clearTimer();
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  if (!content) {
    return children;
  }

  return (
    <>
      <span
        ref={triggerRef}
        className={className}
        onMouseEnter={handleOpen}
        onMouseLeave={handleClose}
        onFocus={handleOpen}
        onBlur={handleClose}
        onPointerDown={handleClose}
      >
        {children}
      </span>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              left: coords.x,
              top: coords.y,
              transform:
                coords.side === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            }}
            className="pointer-events-none fixed z-[110] max-w-[240px] px-2.5 py-1.5 rounded-lg bg-ink text-paper border-2 border-paper/85 shadow-[3px_3px_0_#F7C927] text-[11px] font-medium leading-snug text-center animate-pop"
          >
            {content}
            <span
              className={[
                'absolute left-1/2 -translate-x-1/2 w-2 h-2 bg-ink border-paper/85 rotate-45',
                coords.side === 'top'
                  ? '-bottom-1.5 border-r-2 border-b-2'
                  : '-top-1.5 border-l-2 border-t-2',
              ].join(' ')}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

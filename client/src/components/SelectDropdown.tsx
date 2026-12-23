import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sfx } from '../lib/sound';

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
}

interface SelectDropdownProps<T extends string | number> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function SelectDropdown<T extends string | number>({
  value,
  options,
  onChange,
  disabled = false,
  className = 'w-full',
  ariaLabel,
}: SelectDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    top: number;
    width: number;
    openUp: boolean;
  }>({ left: 0, top: 0, width: 200, openUp: false });

  const selected = options.find((o) => o.value === value) ?? options[0];

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(280, options.length * 46 + 12);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;
    const width = Math.max(rect.width, 180);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setMenuPos({ left, top, width, openUp });
  };

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const onScrollOrResize = () => computePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((i) => (i + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((i) => (i - 1 + options.length) % options.length);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const opt = options[highlightIdx];
        if (opt) {
          sfx.click();
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, highlightIdx, options, onChange]);

  const toggleOpen = () => {
    if (disabled) return;
    sfx.click();
    setHighlightIdx(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen((o) => !o);
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
        className={[
          'w-full px-3 py-2 rounded-xl border-2 border-ink bg-paper text-xs font-bold text-ink flex items-center justify-between gap-2 transition-all',
          disabled
            ? 'opacity-55 cursor-not-allowed'
            : 'cursor-pointer shadow-[2px_2px_0_#111114] hover:bg-white active:translate-y-[1px]',
          open ? 'ring-2 ring-marigold bg-white' : '',
        ].join(' ')}
      >
        <span className="truncate text-left flex items-center gap-1.5">
          {selected?.badge && (
            <span className="px-1.5 py-0.5 rounded bg-marigold/60 border border-ink font-mono text-[10px] font-extrabold shrink-0">
              {selected.badge}
            </span>
          )}
          <span className="truncate">{selected?.label}</span>
        </span>
        <svg
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              left: menuPos.left,
              top: menuPos.top,
              width: menuPos.width,
              transform: menuPos.openUp ? 'translateY(-100%)' : 'none',
            }}
            className="fixed z-[120] max-h-72 overflow-y-auto rounded-xl border-2 border-ink bg-white shadow-[4px_4px_0_#111114] p-1 space-y-0.5 animate-pop"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightIdx;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => {
                    sfx.click();
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={[
                    'w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors',
                    isSelected
                      ? 'bg-marigold text-ink border border-ink font-bold'
                      : isHighlighted
                      ? 'bg-paper text-ink'
                      : 'bg-white text-ink hover:bg-paper',
                  ].join(' ')}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      {opt.badge && (
                        <span className="px-1 py-0.5 rounded bg-white border border-ink font-mono text-[9px] font-extrabold shrink-0">
                          {opt.badge}
                        </span>
                      )}
                      <span className="truncate">{opt.label}</span>
                    </div>
                    {opt.description && (
                      <p className="text-[10px] text-ink/70 leading-snug mt-0.5">
                        {opt.description}
                      </p>
                    )}
                  </div>
                  {isSelected && (
                    <span className="font-mono text-xs font-extrabold shrink-0">✓</span>
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}

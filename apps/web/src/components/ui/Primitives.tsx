import { useEffect, useRef, type ReactNode } from 'react';
import type { AvatarAppearance } from '@playworks/shared';
import { drawPixelAvatar } from '../../engine/assets';

export function PixelAvatarBadge({
  appearance,
  size = 36,
  className = '',
}: {
  appearance: AvatarAppearance;
  size?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = false;
    drawPixelAvatar(ctx, appearance, 0, 2, 'down', 0, false, 1);
  }, [appearance]);

  return (
    <canvas
      ref={ref}
      width={32}
      height={32}
      style={{ width: size, height: size }}
      className={`pixelated rounded-lg bg-ink-900 border border-line shrink-0 ${className}`}
    />
  );
}

export function ToggleSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 ${
        checked
          ? 'bg-mint-500 border-mint-400'
          : 'bg-ink-900 border-line'
      } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-fog-50 shadow transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function QuotaMeter({
  label,
  current,
  limit,
  accent = 'gold',
}: {
  label: string;
  current: number;
  limit: number | null;
  accent?: 'gold' | 'mint';
}) {
  const pct = limit === null ? Math.min(100, current > 0 ? 20 : 0) : Math.min(100, Math.round((current / Math.max(1, limit)) * 100));
  const nearFull = limit !== null && pct >= 85;
  const barCol = nearFull ? 'bg-rose-400' : accent === 'gold' ? 'bg-gold-400' : 'bg-mint-400';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-fog-400">{label}</span>
        <span className="font-semibold text-fog-50">
          {current} / {limit === null ? '∞' : limit}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-ink-900 border border-line-soft">
        <div className={`h-full rounded-full transition-all duration-300 ${barCol}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="island w-full max-w-md p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-fog-50">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-fog-400 hover:bg-ink-700 hover:text-fog-50"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const styles: Record<string, string> = {
    owner: 'bg-gold-400/15 text-gold-300 border-gold-400/40',
    admin: 'bg-gold-400/15 text-gold-300 border-gold-400/40',
    mapmaker: 'bg-mint-400/15 text-mint-400 border-mint-400/35',
    member: 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30',
    guest: 'bg-ink-700 text-fog-400 border-line',
  };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${
        styles[role] ?? styles.guest
      }`}
    >
      {role}
    </span>
  );
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink-800 border border-line shadow-sm">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <rect width="16" height="16" rx="3" fill="#0b1613" />
          <rect x="3" y="4" width="10" height="7" fill="#c98a4b" />
          <rect x="4" y="5" width="8" height="4" fill="#34d399" />
          <rect x="7" y="11" width="2" height="2" fill="#f5b942" />
          <rect x="5" y="13" width="6" height="1" fill="#f5b942" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="font-bold tracking-tight text-fog-50">PlayWorks</div>
          <div className="text-[11px] text-fog-400">Virtual Office</div>
        </div>
      )}
    </div>
  );
}

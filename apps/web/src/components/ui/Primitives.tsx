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
      className={`pixelated shrink-0 rounded-xl border border-white/10 bg-gradient-to-b from-ink-800 to-ink-950 shadow-inner ${className}`}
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
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-200 ${
        checked
          ? 'border-mint-400/70 bg-gradient-to-r from-mint-500 to-mint-400 shadow-[0_0_16px_-4px_rgba(52,211,153,0.65)]'
          : 'border-white/10 bg-ink-950/80'
      } ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-fog-50 shadow-md transition-transform duration-200 ${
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
  const pct =
    limit === null
      ? Math.min(100, current > 0 ? 22 : 6)
      : Math.min(100, Math.round((current / Math.max(1, limit)) * 100));
  const nearFull = limit !== null && pct >= 85;
  const barCol = nearFull
    ? 'bg-gradient-to-r from-rose-500 to-rose-400'
    : accent === 'gold'
      ? 'bg-gradient-to-r from-gold-500 to-gold-300'
      : 'bg-gradient-to-r from-mint-500 to-mint-400';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-fog-400">{label}</span>
        <span className="font-mono text-[11px] font-semibold text-fog-50">
          {current} <span className="text-fog-500">/ {limit === null ? '∞' : limit}</span>
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full border border-white/5 bg-ink-950/75 p-0.5">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barCol}`}
          style={{ width: `${pct}%` }}
        />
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="island w-full max-w-md p-6 animate-fade-up">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight text-fog-50">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/5 bg-white/5 text-fog-400 transition-colors hover:bg-white/10 hover:text-fog-50"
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
    guest: 'bg-white/5 text-fog-400 border-white/10',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
        styles[role] ?? styles.guest
      }`}
    >
      {role}
    </span>
  );
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="group flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-b from-ink-700 to-ink-900 shadow-md transition-transform duration-200 group-hover:scale-105">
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
          <div className="flex items-center gap-1.5 font-bold tracking-tight text-fog-50">
            <span>PlayWorks</span>
            <span className="h-1.5 w-1.5 rounded-full bg-mint-400" />
          </div>
          <div className="text-[11px] text-fog-400">Virtual Office</div>
        </div>
      )}
    </div>
  );
}

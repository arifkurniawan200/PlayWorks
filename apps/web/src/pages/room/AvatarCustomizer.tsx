import { useEffect, useRef, useState } from 'react';
import type { AvatarAppearance, Facing } from '@playworks/shared';
import {
  HAIR_NAMES,
  HAIR_PALETTE,
  HAT_NAMES,
  OUTFIT_PALETTE,
  SKIN_PALETTE,
  drawPixelAvatar,
} from '../../engine/assets';

const FACINGS: Facing[] = ['down', 'left', 'up', 'right'];

export function AvatarCustomizer({
  value,
  onChange,
}: {
  value: AvatarAppearance;
  onChange: (next: AvatarAppearance) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [facingIdx, setFacingIdx] = useState(0);

  useEffect(() => {
    let frame = 0;
    const render = () => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.imageSmoothingEnabled = false;

      // Cozy studio wooden stage pedestal behind the character
      ctx.fillStyle = '#0e1d18';
      ctx.fillRect(0, 0, c.width, c.height);
      const rg = ctx.createRadialGradient(64, 52, 6, 64, 58, 62);
      rg.addColorStop(0, 'rgba(245, 185, 66, 0.22)');
      rg.addColorStop(1, 'rgba(245, 185, 66, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, c.width, c.height);

      // Floor oval rug
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(64, 98, 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8b2b23';
      ctx.beginPath();
      ctx.ellipse(64, 96, 30, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5b942';
      ctx.lineWidth = 2;
      ctx.stroke();

      drawPixelAvatar(ctx, value, 16, 12, FACINGS[facingIdx], frame % 4, false, 3);
    };
    render();
    const timer = window.setInterval(() => {
      frame += 1;
      render();
    }, 240);
    return () => window.clearInterval(timer);
  }, [value, facingIdx]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-ink-950/60 p-4 sm:flex-row sm:items-center">
        <div className="relative flex flex-col items-center">
          <div className="relative overflow-hidden rounded-2xl border border-gold-400/25 shadow-lg">
            <canvas
              ref={canvasRef}
              width={128}
              height={120}
              className="pixelated block h-32 w-32"
            />
          </div>
          <button
            type="button"
            onClick={() => setFacingIdx((i) => (i + 1) % FACINGS.length)}
            className="btn-ghost mt-2 h-7 px-3 text-[11px]"
          >
            Putar Arah ↻
          </button>
        </div>

        <div className="flex-1 space-y-3 text-xs">
          <SwatchRow
            label="Warna Kulit"
            colors={SKIN_PALETTE}
            selected={value.skin}
            onSelect={(skin) => onChange({ ...value, skin })}
            prefix="Kulit"
          />
          <SwatchRow
            label="Warna Pakaian"
            colors={OUTFIT_PALETTE}
            selected={value.outfitColor}
            onSelect={(outfitColor) => onChange({ ...value, outfitColor })}
            prefix="Pakaian"
          />
          <SwatchRow
            label="Warna Rambut"
            colors={HAIR_PALETTE}
            selected={value.hairColor}
            onSelect={(hairColor) => onChange({ ...value, hairColor })}
            prefix="Rambut"
          />
        </div>
      </div>

      <div className="space-y-3 text-xs">
        <div>
          <div className="mb-1.5 font-medium text-fog-400">Aksesori Kepala</div>
          <div className="flex flex-wrap gap-1.5">
            {HAT_NAMES.map((label, idx) => {
              const active = value.hat === idx;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => onChange({ ...value, hat: idx })}
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                    active
                      ? 'border-gold-400/70 bg-gold-400/15 text-gold-300 shadow-[0_0_14px_-4px_rgba(245,185,66,0.5)]'
                      : 'border-white/8 bg-ink-950/60 text-fog-300 hover:border-white/15 hover:text-fog-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 font-medium text-fog-400">Gaya Rambut</div>
          <div className="flex flex-wrap gap-1.5">
            {HAIR_NAMES.map((label, idx) => {
              const active = value.hair === idx;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => onChange({ ...value, hair: idx })}
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                    active
                      ? 'border-mint-400/70 bg-mint-400/15 text-mint-400'
                      : 'border-white/8 bg-ink-950/60 text-fog-300 hover:border-white/15 hover:text-fog-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function SwatchRow({
  label,
  colors,
  selected,
  onSelect,
  prefix,
}: {
  label: string;
  colors: string[];
  selected: number;
  onSelect: (idx: number) => void;
  prefix: string;
}) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-medium text-fog-400">{label}</div>
      <div className="flex flex-wrap gap-2">
        {colors.map((col, idx) => {
          const active = selected === idx;
          return (
            <button
              key={col}
              type="button"
              aria-label={`${prefix} ${idx + 1}`}
              onClick={() => onSelect(idx)}
              style={{ backgroundColor: col }}
              className={`h-6 w-6 rounded-full border-2 transition-all ${
                active
                  ? 'scale-110 border-gold-300 ring-2 ring-gold-400/40'
                  : 'border-white/15 hover:scale-105'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

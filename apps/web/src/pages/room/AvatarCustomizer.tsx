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
      drawPixelAvatar(ctx, value, 16, 12, FACINGS[facingIdx], frame % 4, false, 3);
    };
    render();
    const timer = window.setInterval(() => {
      frame += 1;
      render();
    }, 260);
    return () => window.clearInterval(timer);
  }, [value, facingIdx]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-5 rounded-2xl border border-line bg-ink-900/90 p-4">
        <div className="relative flex flex-col items-center">
          <canvas
            ref={canvasRef}
            width={128}
            height={120}
            className="pixelated h-28 w-28 rounded-xl border border-line-soft bg-ink-850"
          />
          <button
            type="button"
            onClick={() => setFacingIdx((i) => (i + 1) % FACINGS.length)}
            className="mt-2 rounded-lg border border-line bg-ink-800 px-2.5 py-1 text-[11px] font-medium text-fog-200 hover:bg-ink-700"
          >
            Putar Arah ↻
          </button>
        </div>

        <div className="flex-1 space-y-3 text-xs">
          <div>
            <div className="mb-1.5 font-medium text-fog-400">Warna Kulit</div>
            <div className="flex flex-wrap gap-2">
              {SKIN_PALETTE.map((col, idx) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Kulit ${idx + 1}`}
                  onClick={() => onChange({ ...value, skin: idx })}
                  style={{ backgroundColor: col }}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    value.skin === idx ? 'scale-110 border-gold-400' : 'border-ink-700'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 font-medium text-fog-400">Warna Pakaian</div>
            <div className="flex flex-wrap gap-2">
              {OUTFIT_PALETTE.map((col, idx) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Pakaian ${idx + 1}`}
                  onClick={() => onChange({ ...value, outfitColor: idx })}
                  style={{ backgroundColor: col }}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    value.outfitColor === idx ? 'scale-110 border-gold-400' : 'border-ink-700'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 font-medium text-fog-400">Warna Rambut</div>
            <div className="flex flex-wrap gap-2">
              {HAIR_PALETTE.map((col, idx) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Rambut ${idx + 1}`}
                  onClick={() => onChange({ ...value, hairColor: idx })}
                  style={{ backgroundColor: col }}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    value.hairColor === idx ? 'scale-110 border-gold-400' : 'border-ink-700'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-medium text-fog-400">Aksesori Kepala</span>
          <select
            className="input h-9 text-xs"
            value={value.hat}
            onChange={(e) => onChange({ ...value, hat: Number(e.target.value) })}
          >
            {HAT_NAMES.map((label, idx) => (
              <option key={label} value={idx}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-medium text-fog-400">Gaya Rambut</span>
          <select
            className="input h-9 text-xs"
            value={value.hair}
            onChange={(e) => onChange({ ...value, hair: Number(e.target.value) })}
          >
            {HAIR_NAMES.map((label, idx) => (
              <option key={label} value={idx}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

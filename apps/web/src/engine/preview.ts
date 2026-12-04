import type { MapData } from '@playworks/shared';

export interface PreviewDot {
  x: number; // tile x (float ok)
  y: number; // tile y
  color?: string;
}

/**
 * Draws a scaled-down, fully rendered pixel-art preview of a map into `canvas`
 * (used by the dashboard "Live Office Heartbeat" card).
 * STUB — engine owner implements with the real renderer. Signature is a stable contract.
 */
export function drawMapPreview(canvas: HTMLCanvasElement, map: MapData, dots: PreviewDot[] = []): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const s = Math.min(canvas.width / map.width, canvas.height / map.height);
  ctx.fillStyle = '#c98a4b';
  ctx.fillRect(0, 0, map.width * s, map.height * s);
  for (const d of dots) {
    ctx.fillStyle = d.color ?? '#34d399';
    ctx.beginPath();
    ctx.arc((d.x + 0.5) * s, (d.y + 0.5) * s, Math.max(2, s * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
}

import { TILE_SIZE, tileIndex, type MapData } from '@playworks/shared';
import { getAtlas, getObjectSprite } from './assets';
import { OBJECT_CATALOG } from './catalog';

export interface PreviewDot {
  x: number; // tile x (float ok)
  y: number; // tile y
  color?: string;
}

/**
 * Draws a crisp scaled-down pixel-art preview of a map into `canvas`
 * using the real tile/object atlas (used by Landing Hero & Dashboard Live Office Heartbeat).
 */
export function drawMapPreview(
  canvas: HTMLCanvasElement,
  map: MapData,
  dots: PreviewDot[] = [],
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const atlas = getAtlas();
  const fullW = map.width * TILE_SIZE;
  const fullH = map.height * TILE_SIZE;
  const scale = Math.min(canvas.width / fullW, canvas.height / fullH);
  const drawW = fullW * scale;
  const drawH = fullH * scale;
  const ox = Math.floor((canvas.width - drawW) / 2);
  const oy = Math.floor((canvas.height - drawH) / 2);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#091310';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = false;

  // Floor & walls
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const mat = map.floor[tileIndex(map, x, y)];
      ctx.drawImage(atlas.floors[mat], x * TILE_SIZE, y * TILE_SIZE);
      const wall = map.walls[tileIndex(map, x, y)];
      if (wall !== 'none') {
        ctx.drawImage(atlas.walls[wall], x * TILE_SIZE, y * TILE_SIZE);
      }
    }
  }

  // Subtle zone highlights
  for (const z of map.zones) {
    const zx = z.rect.x * TILE_SIZE;
    const zy = z.rect.y * TILE_SIZE;
    const zw = z.rect.w * TILE_SIZE;
    const zh = z.rect.h * TILE_SIZE;
    if (z.kind === 'private') {
      ctx.fillStyle = 'rgba(79, 209, 232, 0.12)';
      ctx.fillRect(zx, zy, zw, zh);
      ctx.strokeStyle = '#4fd1e8';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(zx, zy, zw, zh);
      ctx.setLineDash([]);
    } else if (z.kind === 'focus') {
      ctx.fillStyle = 'rgba(245, 185, 66, 0.14)';
      ctx.fillRect(zx, zy, zw, zh);
    }
  }

  // Flat + standing objects
  const flat = map.objects.filter((o) => OBJECT_CATALOG[o.kind].flat);
  const standing = map.objects
    .filter((o) => !OBJECT_CATALOG[o.kind].flat)
    .sort((a, b) => a.y - b.y);

  for (const obj of [...flat, ...standing]) {
    const sprite = getObjectSprite(atlas, obj.kind, obj.variant ?? 0, obj.facing ?? 'up');
    ctx.drawImage(sprite, obj.x * TILE_SIZE, obj.y * TILE_SIZE);
  }

  // Glowing live presence dots
  for (const d of dots) {
    const cx = (d.x + 0.5) * TILE_SIZE;
    const cy = (d.y + 0.5) * TILE_SIZE;
    const col = d.color ?? '#34d399';
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#091310';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.restore();
}

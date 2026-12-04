import {
  TILE_SIZE,
  type AvatarAppearance,
  type Facing,
  type FloorMaterial,
  type ObjectKind,
  type WallKind,
} from '@playworks/shared';
import { OBJECT_CATALOG } from './catalog';

export const SKIN_PALETTE = ['#f8d9c0', '#ecc19c', '#d59a6a', '#a66b41', '#6e4226'];
export const HAIR_PALETTE = ['#231b18', '#523421', '#b47838', '#c94c38', '#334e70', '#d9d4cb'];
export const OUTFIT_PALETTE = ['#2a6f5e', '#3a66a8', '#c95b45', '#d99a32', '#6e4f8c', '#3c4a52'];
export const CHAIR_PALETTE = ['#3a66a8', '#338a5e', '#c95b45', '#6b5344'];
export const HAT_NAMES = ['Tanpa Topi', 'Topi Jerami', 'Topi Cap', 'Beanie', 'Headphone'];
export const HAIR_NAMES = ['Rapi', 'Belah Tengah', 'Bob', 'Keriting', 'Cepak'];

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

export interface PixelAtlas {
  floors: Record<FloorMaterial, HTMLCanvasElement>;
  walls: Record<Exclude<WallKind, 'none'>, HTMLCanvasElement>;
  objects: Map<string, HTMLCanvasElement>;
}

let cachedAtlas: PixelAtlas | null = null;

function buildFloorTile(mat: FloorMaterial): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;

  if (mat === 'void') {
    px(ctx, 0, 0, T, T, '#091310');
    return c;
  }

  if (mat === 'wood' || mat === 'wood_dark' || mat === 'carpet_amber') {
    const base = mat === 'wood' ? '#b97e45' : mat === 'wood_dark' ? '#9c693a' : '#c08744';
    const light = mat === 'wood' ? '#c88d52' : mat === 'wood_dark' ? '#a97443' : '#cf9652';
    const seam = mat === 'wood' ? '#8c5a2d' : mat === 'wood_dark' ? '#754b25' : '#96642b';
    px(ctx, 0, 0, T, T, base);
    // 4 horizontal wooden planks with alternating seams & subtle wood grain
    for (let row = 0; row < 4; row++) {
      const y = row * 8;
      px(ctx, 0, y, T, 1, seam);
      px(ctx, 0, y + 1, T, 1, light);
      const joinX = row % 2 === 0 ? 12 : 24;
      px(ctx, joinX, y + 1, 1, 7, seam);
      px(ctx, (joinX + 6) % 28, y + 4, 5, 1, seam);
    }
    if (mat === 'carpet_amber') {
      px(ctx, 0, 0, T, T, 'rgba(245, 185, 66, 0.14)');
    }
    return c;
  }

  if (mat === 'carpet_teal') {
    px(ctx, 0, 0, T, T, '#8d6542');
    for (let row = 0; row < 4; row++) {
      px(ctx, 0, row * 8, T, 1, '#6f4c30');
    }
    px(ctx, 0, 0, T, T, 'rgba(56, 189, 248, 0.10)');
    return c;
  }

  if (mat === 'cobble') {
    px(ctx, 0, 0, T, T, '#6f7c85');
    const stones: Array<[number, number, number, number, string]> = [
      [1, 1, 9, 6, '#909ea8'],
      [12, 1, 11, 7, '#82909a'],
      [25, 1, 6, 6, '#9ba8b2'],
      [1, 9, 6, 7, '#85939d'],
      [9, 10, 12, 6, '#98a6b0'],
      [23, 9, 8, 7, '#7e8c96'],
      [1, 18, 11, 6, '#95a3ad'],
      [14, 18, 8, 7, '#84929c'],
      [24, 18, 7, 6, '#9ba8b2'],
      [2, 26, 8, 5, '#82909a'],
      [12, 26, 11, 5, '#96a4ae'],
      [25, 26, 6, 5, '#8896a0'],
    ];
    for (const [x, y, w, h, col] of stones) {
      px(ctx, x, y, w, h, col);
      px(ctx, x, y, w, 1, '#b1bec7');
      px(ctx, x, y + h - 1, w, 1, '#5d6971');
    }
    return c;
  }

  if (mat === 'tile_grey') {
    px(ctx, 0, 0, T, T, '#8b999b');
    for (let y = 0; y < T; y += 16) {
      for (let x = 0; x < T; x += 16) {
        px(ctx, x + 1, y + 1, 14, 14, (x + y) % 32 === 0 ? '#97a6a8' : '#8d9b9d');
        px(ctx, x + 1, y + 1, 14, 1, '#aab8ba');
        px(ctx, x + 4, y + 6, 2, 2, '#7d8a8c');
        px(ctx, x + 10, y + 11, 2, 1, '#a5b3b5');
      }
    }
    return c;
  }

  // grass
  px(ctx, 0, 0, T, T, '#4d8a55');
  px(ctx, 4, 6, 2, 4, '#5fa365');
  px(ctx, 18, 14, 2, 4, '#3e7346');
  px(ctx, 25, 22, 2, 3, '#63aa69');
  return c;
}

function buildWallTile(kind: Exclude<WallKind, 'none'>): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;

  if (kind === 'wall_plaster') {
    px(ctx, 0, 0, T, T, '#f0e2c8');
    px(ctx, 0, 0, T, 4, '#4e3322');
    px(ctx, 0, 4, T, 2, '#6c4932');
    px(ctx, 0, T - 4, T, 4, '#d9c5a3');
    return c;
  }

  if (kind === 'wall_wood') {
    px(ctx, 0, 0, T, T, '#5a3a25');
    px(ctx, 0, 0, T, 3, '#7b5236');
    px(ctx, 0, T - 4, T, 4, '#3c2516');
    for (let x = 0; x < T; x += 8) {
      px(ctx, x, 3, 1, T - 7, '#472d1c');
      px(ctx, x + 1, 3, 1, T - 7, '#6d472e');
    }
    return c;
  }

  if (kind === 'window') {
    px(ctx, 0, 0, T, T, '#5e3d27');
    px(ctx, 2, 3, T - 4, T - 6, '#e8d8b8');
    px(ctx, 4, 5, T - 8, T - 10, '#cfe9f7');
    px(ctx, 4, 5, T - 8, 4, '#eef8ff');
    // muntin bars
    px(ctx, T / 2 - 1, 5, 2, T - 10, '#8c5e3a');
    px(ctx, 4, T / 2 - 1, T - 8, 2, '#8c5e3a');
    px(ctx, 0, T - 3, T, 3, '#3c2516');
    return c;
  }

  // glass partition
  px(ctx, 0, 0, T, T, 'rgba(79, 209, 232, 0.22)');
  px(ctx, 0, 0, T, 2, '#5bc5d8');
  px(ctx, 0, T - 2, T, 2, '#3a8e9e');
  px(ctx, 6, 4, 3, T - 8, 'rgba(255,255,255,0.22)');
  return c;
}

function buildObjectSprite(kind: ObjectKind, variant = 0, facing: Facing = 'up'): HTMLCanvasElement {
  const spec = OBJECT_CATALOG[kind];
  const W = spec.w * TILE_SIZE;
  const H = spec.h * TILE_SIZE;
  const [c, ctx] = makeCanvas(W, H);

  switch (kind) {
    case 'desk_pc': {
      // Soft ground shadow
      px(ctx, 2, 24, 28, 6, 'rgba(0,0,0,0.22)');
      // Desk body
      px(ctx, 2, 6, 28, 20, '#cfd6db');
      px(ctx, 2, 6, 28, 3, '#eef3f6');
      px(ctx, 2, 23, 28, 3, '#8f9ba3');
      // Monitor
      px(ctx, 6, 4, 20, 13, '#26323b');
      const screenCol = ['#4fd1e8', '#34d399', '#f5b942'][variant % 3];
      px(ctx, 8, 6, 16, 9, '#152229');
      px(ctx, 9, 7, 10, 2, screenCol);
      px(ctx, 9, 10, 13, 1, '#7ea0b0');
      px(ctx, 9, 12, 8, 1, '#587887');
      // Monitor stand + keyboard
      px(ctx, 14, 17, 4, 2, '#4b5a66');
      px(ctx, 8, 20, 14, 3, '#4b5a66');
      px(ctx, 24, 20, 3, 3, '#647582');
      break;
    }

    case 'chair': {
      const col = CHAIR_PALETTE[variant % CHAIR_PALETTE.length];
      px(ctx, 7, 22, 18, 6, 'rgba(0,0,0,0.22)');
      if (facing === 'up') {
        px(ctx, 8, 8, 16, 14, col);
        px(ctx, 8, 8, 16, 3, 'rgba(255,255,255,0.22)');
        px(ctx, 7, 18, 18, 5, '#2b3238');
      } else if (facing === 'down') {
        px(ctx, 7, 7, 18, 5, '#2b3238');
        px(ctx, 8, 11, 16, 13, col);
        px(ctx, 8, 11, 16, 3, 'rgba(255,255,255,0.22)');
      } else {
        px(ctx, 8, 9, 16, 14, col);
        px(ctx, facing === 'left' ? 21 : 7, 9, 4, 14, '#2b3238');
      }
      break;
    }

    case 'meeting_table': {
      px(ctx, 4, 54, W - 8, 8, 'rgba(0,0,0,0.25)');
      // Warm walnut table
      px(ctx, 4, 6, W - 8, H - 14, '#6b4528');
      px(ctx, 6, 8, W - 12, H - 20, '#875935');
      px(ctx, 6, 8, W - 12, 3, '#a16d43');
      // Legs
      px(ctx, 8, H - 10, 6, 8, '#4a2e19');
      px(ctx, W - 14, H - 10, 6, 8, '#4a2e19');
      // Laptop & papers on table
      px(ctx, 18, 18, 14, 10, '#2b3540');
      px(ctx, 20, 20, 10, 6, '#4fd1e8');
      px(ctx, 52, 22, 12, 9, '#f1ece1');
      px(ctx, 54, 24, 8, 1, '#9ca8b0');
      px(ctx, 54, 27, 6, 1, '#9ca8b0');
      px(ctx, 72, 16, 5, 5, '#f5b942'); // mug
      break;
    }

    case 'sofa': {
      const col = variant % 2 === 0 ? '#375896' : '#5e6a73';
      const hi = variant % 2 === 0 ? '#4d73ba' : '#7a8894';
      px(ctx, 3, 24, W - 6, 6, 'rgba(0,0,0,0.25)');
      px(ctx, 3, 4, W - 6, 22, col);
      px(ctx, 5, 5, W - 10, 6, hi);
      px(ctx, 3, 12, 7, 14, '#273859');
      px(ctx, W - 10, 12, 7, 14, '#273859');
      px(ctx, 10, 13, 21, 12, hi);
      px(ctx, 33, 13, 21, 12, hi);
      break;
    }

    case 'coffee_table': {
      px(ctx, 6, 24, W - 12, 5, 'rgba(0,0,0,0.22)');
      px(ctx, 6, 7, W - 12, 17, '#e2d8c5');
      px(ctx, 6, 7, W - 12, 3, '#f6f0e4');
      px(ctx, 6, 22, W - 12, 3, '#b5a892');
      // Two coffee cups
      px(ctx, 16, 13, 4, 4, '#ffffff');
      px(ctx, 17, 14, 2, 2, '#6b3e22');
      px(ctx, 42, 12, 5, 4, '#f5b942');
      break;
    }

    case 'plant_small': {
      px(ctx, 8, 24, 16, 5, 'rgba(0,0,0,0.2)');
      px(ctx, 10, 17, 12, 10, '#b5673b');
      px(ctx, 9, 15, 14, 3, '#cf7d4e');
      px(ctx, 8, 7, 16, 10, '#2d7a47');
      px(ctx, 10, 4, 12, 8, '#3ca35d');
      px(ctx, 12, 6, 4, 4, '#63cc82');
      break;
    }

    case 'plant_tall': {
      px(ctx, 7, 54, 18, 6, 'rgba(0,0,0,0.24)');
      px(ctx, 9, 42, 14, 14, '#b5673b');
      px(ctx, 8, 40, 16, 3, '#d48253');
      px(ctx, 14, 26, 4, 16, '#5c3c24');
      px(ctx, 4, 12, 24, 20, '#276b3e');
      px(ctx, 7, 6, 18, 18, '#399657');
      px(ctx, 10, 10, 6, 6, '#5dc77d');
      px(ctx, 18, 16, 5, 5, '#5dc77d');
      break;
    }

    case 'whiteboard': {
      px(ctx, 4, 54, 24, 6, 'rgba(0,0,0,0.25)');
      // Stand legs
      px(ctx, 8, 44, 3, 12, '#6d7a82');
      px(ctx, 21, 44, 3, 12, '#6d7a82');
      px(ctx, 6, 54, 20, 2, '#4a555c');
      // Board frame & surface
      px(ctx, 3, 6, 26, 40, '#8d9ba3');
      px(ctx, 5, 8, 22, 36, '#f4f7f9');
      // Colorful sprint sticky notes & lines
      px(ctx, 7, 11, 6, 5, '#f5b942');
      px(ctx, 15, 11, 6, 5, '#4fd1e8');
      px(ctx, 7, 19, 14, 2, '#34d399');
      px(ctx, 7, 24, 16, 1, '#94a3b8');
      px(ctx, 7, 28, 11, 1, '#94a3b8');
      px(ctx, 15, 32, 6, 5, '#fb7185');
      break;
    }

    case 'printer': {
      px(ctx, 6, 52, W - 12, 7, 'rgba(0,0,0,0.22)');
      px(ctx, 8, 18, W - 16, 36, '#cfd8de');
      px(ctx, 8, 18, W - 16, 6, '#eef4f7');
      px(ctx, 12, 28, W - 24, 8, '#3a4852');
      px(ctx, 16, 30, 8, 3, '#34d399');
      px(ctx, 12, 40, W - 24, 10, '#b3c0c8');
      break;
    }

    case 'locker': {
      px(ctx, 3, 55, 26, 5, 'rgba(0,0,0,0.22)');
      px(ctx, 3, 8, 26, 48, '#d9d2c5');
      px(ctx, 3, 8, 26, 4, '#f0ebe1');
      px(ctx, 6, 16, 20, 14, '#c2b9a9');
      px(ctx, 9, 19, 14, 2, '#6b757d');
      px(ctx, 9, 23, 14, 2, '#6b757d');
      px(ctx, 22, 34, 3, 5, '#4b555c');
      break;
    }

    case 'bookshelf': {
      px(ctx, 3, 54, W - 6, 6, 'rgba(0,0,0,0.25)');
      px(ctx, 4, 6, W - 8, 50, '#6b4226');
      px(ctx, 7, 10, W - 14, 12, '#3d2414');
      px(ctx, 7, 25, W - 14, 12, '#3d2414');
      px(ctx, 7, 40, W - 14, 12, '#3d2414');
      const bookCols = ['#c95b45', '#3a66a8', '#f5b942', '#34d399', '#8f5cb8'];
      for (let shelf = 0; shelf < 3; shelf++) {
        for (let b = 0; b < 7; b++) {
          px(ctx, 9 + b * 6, 12 + shelf * 15, 5, 10, bookCols[(b + shelf * 2) % bookCols.length]);
        }
      }
      break;
    }

    case 'bulletin_board': {
      px(ctx, 4, 2, W - 8, 26, '#7a4e2d');
      px(ctx, 7, 5, W - 14, 20, '#c79963');
      px(ctx, 10, 8, 10, 8, '#f8f4e8');
      px(ctx, 24, 7, 12, 10, '#fbd77f');
      px(ctx, 40, 9, 11, 9, '#d1fae5');
      px(ctx, 14, 8, 2, 2, '#e11d48');
      px(ctx, 29, 7, 2, 2, '#2563eb');
      break;
    }

    case 'trash_bin': {
      px(ctx, 9, 23, 14, 4, 'rgba(0,0,0,0.2)');
      px(ctx, 10, 11, 12, 14, '#73828c');
      px(ctx, 9, 9, 14, 3, '#97a6b0');
      px(ctx, 12, 14, 2, 8, '#5a6870');
      px(ctx, 18, 14, 2, 8, '#5a6870');
      break;
    }

    case 'floor_lamp': {
      px(ctx, 9, 55, 14, 5, 'rgba(0,0,0,0.24)');
      px(ctx, 11, 53, 10, 4, '#5c4028');
      px(ctx, 15, 24, 2, 30, '#7c5a3c');
      px(ctx, 7, 8, 18, 16, '#f5b942');
      px(ctx, 9, 10, 14, 12, '#fde68a');
      break;
    }

    case 'coffee_machine': {
      px(ctx, 6, 24, 20, 5, 'rgba(0,0,0,0.22)');
      px(ctx, 6, 6, 20, 20, '#3a434a');
      px(ctx, 8, 8, 16, 5, '#596670');
      px(ctx, 9, 15, 14, 8, '#1b2226');
      px(ctx, 13, 17, 6, 5, '#ffffff');
      px(ctx, 14, 18, 4, 2, '#6b3e22');
      px(ctx, 20, 9, 2, 2, '#34d399');
      break;
    }

    case 'stairs': {
      px(ctx, 2, 2, W - 4, H - 4, '#4e5c66');
      for (let step = 0; step < 6; step++) {
        const sy = 5 + step * 9;
        px(ctx, 5, sy, W - 10, 7, step % 2 === 0 ? '#788894' : '#6c7c87');
        px(ctx, 5, sy, W - 10, 2, '#96a6b2');
      }
      // Side handrails
      px(ctx, 2, 2, 4, H - 4, '#36414a');
      px(ctx, W - 6, 2, 4, H - 4, '#36414a');
      break;
    }

    case 'spawn_rug': {
      const cx = W / 2;
      const cy = H / 2;
      ctx.fillStyle = '#992c25';
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5b942';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#f5b942';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#992c25';
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'reception_desk': {
      px(ctx, 4, 25, W - 8, 6, 'rgba(0,0,0,0.25)');
      px(ctx, 4, 4, W - 8, 22, '#dde4e8');
      px(ctx, 4, 4, W - 8, 4, '#ffffff');
      px(ctx, 4, 22, W - 8, 4, '#a6b3bc');
      // Monitors
      px(ctx, 18, 6, 18, 10, '#26323b');
      px(ctx, 20, 8, 14, 6, '#34d399');
      px(ctx, W - 36, 6, 18, 10, '#26323b');
      px(ctx, W - 34, 8, 14, 6, '#4fd1e8');
      break;
    }

    case 'collectible': {
      // Golden pixel trophy / star emblem
      px(ctx, 10, 23, 12, 3, 'rgba(245,185,66,0.35)');
      px(ctx, 11, 7, 10, 9, '#f5b942');
      px(ctx, 13, 9, 6, 5, '#fef08a');
      px(ctx, 8, 9, 3, 5, '#d99a26');
      px(ctx, 21, 9, 3, 5, '#d99a26');
      px(ctx, 14, 16, 4, 5, '#d99a26');
      px(ctx, 11, 21, 10, 3, '#b97d17');
      break;
    }
  }

  return c;
}

export function getAtlas(): PixelAtlas {
  if (cachedAtlas) return cachedAtlas;

  const floorKinds: FloorMaterial[] = [
    'void',
    'wood',
    'wood_dark',
    'cobble',
    'tile_grey',
    'carpet_teal',
    'carpet_amber',
    'grass',
  ];
  const floors = {} as Record<FloorMaterial, HTMLCanvasElement>;
  for (const k of floorKinds) {
    floors[k] = buildFloorTile(k);
  }

  const wallKinds: Array<Exclude<WallKind, 'none'>> = [
    'wall_wood',
    'wall_plaster',
    'window',
    'glass',
  ];
  const walls = {} as Record<Exclude<WallKind, 'none'>, HTMLCanvasElement>;
  for (const k of wallKinds) {
    walls[k] = buildWallTile(k);
  }

  cachedAtlas = { floors, walls, objects: new Map() };
  return cachedAtlas;
}

export function getObjectSprite(
  atlas: PixelAtlas,
  kind: ObjectKind,
  variant = 0,
  facing: Facing = 'up',
): HTMLCanvasElement {
  const key = `${kind}:${variant}:${facing}`;
  let sprite = atlas.objects.get(key);
  if (!sprite) {
    sprite = buildObjectSprite(kind, variant, facing);
    atlas.objects.set(key, sprite);
  }
  return sprite;
}

/**
 * Draws a crisp 32x32 pixel-art character frame at (dx, dy) scaled by `scale`.
 * Supports 4 directions, walk cycle (frame 0..3), and sitting posture.
 */
export function drawPixelAvatar(
  ctx: CanvasRenderingContext2D,
  appearance: AvatarAppearance,
  dx: number,
  dy: number,
  facing: Facing = 'down',
  frame = 0,
  sitting = false,
  scale = 1,
): void {
  const skin = SKIN_PALETTE[appearance.skin % SKIN_PALETTE.length];
  const hair = HAIR_PALETTE[appearance.hairColor % HAIR_PALETTE.length];
  const outfit = OUTFIT_PALETTE[appearance.outfitColor % OUTFIT_PALETTE.length];
  const bob = !sitting && frame % 2 === 1 ? -1 : 0;
  const legSwing = sitting ? 0 : frame === 1 ? 2 : frame === 3 ? -2 : 0;

  ctx.save();
  ctx.translate(Math.round(dx), Math.round(dy));
  ctx.scale(scale, scale);

  const r = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y + bob, w, h);
  };

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(8, 27, 16, 4);

  // Legs / shoes
  if (!sitting) {
    r(10, 23 + Math.max(0, legSwing), 5, 6, '#263038');
    r(17, 23 + Math.max(0, -legSwing), 5, 6, '#263038');
  } else {
    r(10, 23, 5, 4, '#263038');
    r(17, 23, 5, 4, '#263038');
  }

  // Torso (outfit with 1px dark outline)
  r(8, 15, 16, 9, '#121917');
  r(9, 16, 14, 7, outfit);
  // Subtle shirt collar/highlight
  r(13, 16, 6, 2, 'rgba(255,255,255,0.28)');

  // Arms
  r(6, 16, 3, 6, '#121917');
  r(7, 17, 2, 4, skin);
  r(23, 16, 3, 6, '#121917');
  r(23, 17, 2, 4, skin);

  // Head (with 1px outline)
  r(9, 5, 14, 11, '#121917');
  r(10, 6, 12, 9, skin);

  // Hair base
  if (facing === 'up') {
    r(10, 6, 12, 8, hair);
  } else {
    r(10, 5, 12, 4, hair);
    if (appearance.hair % 5 === 2) {
      // Bob sides
      r(9, 8, 2, 6, hair);
      r(21, 8, 2, 6, hair);
    } else if (appearance.hair % 5 === 3) {
      // Curly puffs
      r(8, 6, 3, 5, hair);
      r(21, 6, 3, 5, hair);
    }
  }

  // Eyes (not shown when facing up)
  if (facing === 'down') {
    r(12, 10, 2, 2, '#141a18');
    r(18, 10, 2, 2, '#141a18');
  } else if (facing === 'left') {
    r(11, 10, 2, 2, '#141a18');
  } else if (facing === 'right') {
    r(19, 10, 2, 2, '#141a18');
  }

  // Hat accessory
  const hat = appearance.hat % 5;
  if (hat === 1) {
    // Signature Straw Hat (matches reference!)
    r(5, 5, 22, 3, '#c9933b');
    r(6, 5, 20, 2, '#e6b85c');
    r(9, 1, 14, 5, '#e6b85c');
    r(9, 4, 14, 1, '#c94338'); // red ribbon band
  } else if (hat === 2) {
    // Baseball cap
    r(9, 3, 14, 4, '#2563eb');
    r(facing === 'left' ? 6 : 12, 5, 12, 2, '#1d4ed8');
  } else if (hat === 3) {
    // Cozy beanie
    r(9, 2, 14, 5, '#c95b45');
    r(9, 5, 14, 2, '#9e3e2c');
  } else if (hat === 4) {
    // Studio headphones
    r(8, 3, 16, 2, '#38bdf8');
    r(7, 8, 3, 5, '#1e293b');
    r(22, 8, 3, 5, '#1e293b');
    r(8, 9, 1, 3, '#38bdf8');
    r(23, 9, 1, 3, '#38bdf8');
  }

  ctx.restore();
}

import {
  TILE_SIZE,
  tileIndex,
  type AvatarAppearance,
  type Facing,
  type FloorMaterial,
  type MapData,
  type ObjectKind,
  type WallKind,
} from '@playworks/shared';
import { OBJECT_CATALOG } from './catalog';

export const SKIN_PALETTE = ['#f8d9c0', '#ecc19c', '#d59a6a', '#a66b41', '#6e4226'];
export const HAIR_PALETTE = ['#2a201c', '#5a3923', '#b47838', '#c94c38', '#334e70', '#d9d4cb'];
export const OUTFIT_PALETTE = ['#2a6f5e', '#3a66a8', '#c95b45', '#d99a32', '#6e4f8c', '#3c4a52'];
export const CHAIR_PALETTE = ['#3a66a8', '#338a5e', '#c95b45', '#6b5344'];
export const HAT_NAMES = ['Tanpa Topi', 'Topi Jerami', 'Topi Cap', 'Beanie', 'Headphone'];
export const HAIR_NAMES = ['Rapi', 'Belah Tengah', 'Bob', 'Keriting', 'Cepak'];

const OUTLINE = '#1c1410';
const FLOOR_VARIANTS = 4;

// ─────────────────────────────────────────────────────────────────────────────
// Low-level pixel helpers
// ─────────────────────────────────────────────────────────────────────────────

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

/** Deterministic PRNG so every variant is stable between reloads. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tileHash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Crisp pixel disc (no anti-aliasing). */
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy) + 0.35);
    ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
  }
}

/** Crisp pixel ellipse used for soft contact shadows. */
function ellipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
) {
  ctx.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry + 0.01)));
    ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2, 1);
  }
}

/** Rounded rectangle with a 1px outline + fill (corners cut by 1px). */
function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  outline = OUTLINE,
) {
  px(ctx, x + 1, y, w - 2, h, outline);
  px(ctx, x, y + 1, w, h - 2, outline);
  px(ctx, x + 1, y + 1, w - 2, h - 2, fill);
}

function contactShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  ellipse(ctx, cx, cy, rx + 2, ry + 1, 'rgba(20, 10, 4, 0.12)');
  ellipse(ctx, cx, cy, rx, ry, 'rgba(20, 10, 4, 0.22)');
}

// ─────────────────────────────────────────────────────────────────────────────
// Atlas
// ─────────────────────────────────────────────────────────────────────────────

export interface PixelAtlas {
  /** First variant of every floor material (used by palettes / legacy callers). */
  floors: Record<FloorMaterial, HTMLCanvasElement>;
  /** All texture variants per material (picked per tile with `tileHash`). */
  floorVariants: Record<FloorMaterial, HTMLCanvasElement[]>;
  walls: Record<Exclude<WallKind, 'none'>, HTMLCanvasElement>;
  wallCap: HTMLCanvasElement;
  windowTop: HTMLCanvasElement;
  windowBottom: HTMLCanvasElement;
  objects: Map<string, HTMLCanvasElement>;
}

let cachedAtlas: PixelAtlas | null = null;

function buildPlanks(
  ctx: CanvasRenderingContext2D,
  rand: () => number,
  tones: string[],
  seam: string,
  grain: string,
) {
  const T = TILE_SIZE;
  for (let row = 0; row < 4; row++) {
    const y = row * 8;
    // Each plank row is split at a random join so the floor never looks tiled.
    const join = 6 + Math.floor(rand() * 20);
    const segs: Array<[number, number]> = [
      [0, join],
      [join, T - join],
    ];
    for (const [sx, sw] of segs) {
      const tone = tones[Math.floor(rand() * tones.length)];
      px(ctx, sx, y, sw, 8, tone);
      px(ctx, sx, y + 1, sw, 1, shade(tone, 0.06));
      px(ctx, sx, y + 6, sw, 1, shade(tone, -0.04));
      // grain streaks
      const streaks = 1 + Math.floor(rand() * 3);
      for (let s = 0; s < streaks; s++) {
        const gx = sx + Math.floor(rand() * Math.max(1, sw - 6));
        const gy = y + 2 + Math.floor(rand() * 4);
        px(ctx, gx, gy, 3 + Math.floor(rand() * 7), 1, grain);
      }
      // knot
      if (rand() < 0.12 && sw > 8) {
        const kx = sx + 3 + Math.floor(rand() * (sw - 6));
        px(ctx, kx, y + 3, 2, 2, shade(grain, -0.06));
        px(ctx, kx - 1, y + 3, 1, 2, grain);
      }
    }
    px(ctx, 0, y + 7, T, 1, seam);
    px(ctx, join, y, 1, 7, seam);
  }
}

function buildWeave(ctx: CanvasRenderingContext2D, rand: () => number, a: string, b: string, fleck: string) {
  const T = TILE_SIZE;
  px(ctx, 0, 0, T, T, a);
  for (let y = 0; y < T; y += 2) {
    for (let x = (y / 2) % 2 === 0 ? 0 : 2; x < T; x += 4) {
      px(ctx, x, y, 2, 1, b);
    }
  }
  for (let i = 0; i < 6; i++) {
    px(ctx, Math.floor(rand() * T), Math.floor(rand() * T), 1, 1, fleck);
  }
}

function buildFloorTile(mat: FloorMaterial, variant: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;
  const rand = mulberry32(variant * 7919 + mat.length * 104729 + mat.charCodeAt(0) * 31);

  switch (mat) {
    case 'void':
      px(ctx, 0, 0, T, T, '#0a1512');
      break;

    case 'wood':
      buildPlanks(ctx, rand, ['#bf8247', '#c78c50', '#b67a41', '#cb9256'], '#7c4c26', '#a8703c');
      break;

    case 'wood_dark':
      buildPlanks(ctx, rand, ['#94603a', '#9c6840', '#8b5934', '#a26e45'], '#5a3820', '#7f5230');
      break;

    case 'carpet_amber':
      buildWeave(ctx, rand, '#a8623a', '#b46d42', '#c9834f');
      break;

    case 'carpet_teal':
      buildWeave(ctx, rand, '#2f5b5a', '#376664', '#4c7f7b');
      break;

    case 'cobble': {
      px(ctx, 0, 0, T, T, '#4f5960');
      const tones = ['#8a969e', '#7f8b93', '#95a0a7', '#88938f', '#9a9d97', '#7b878f'];
      for (let row = 0; row < 4; row++) {
        let x = row % 2 === 0 ? 0 : -4;
        while (x < T) {
          const w = 6 + Math.floor(rand() * 6);
          const tone = tones[Math.floor(rand() * tones.length)];
          const sx = Math.max(0, x + 1);
          const ex = Math.min(T, x + w);
          const sy = row * 8 + 1;
          if (ex - sx > 1) {
            px(ctx, sx, sy, ex - sx, 6, tone);
            px(ctx, sx, sy, ex - sx, 1, shade(tone, 0.12));
            px(ctx, sx, sy + 5, ex - sx, 1, shade(tone, -0.12));
            if (ex - sx > 3) px(ctx, ex - 1, sy + 1, 1, 4, shade(tone, -0.08));
            if (rand() < 0.5) px(ctx, sx + 1 + Math.floor(rand() * Math.max(1, ex - sx - 2)), sy + 2, 1, 1, shade(tone, -0.1));
            if (rand() < 0.14) px(ctx, sx, sy + 5, 2, 1, '#5f7a4a');
          }
          x += w;
        }
      }
      break;
    }

    case 'tile_grey': {
      px(ctx, 0, 0, T, T, '#7b878a');
      for (let ty = 0; ty < 2; ty++) {
        for (let tx = 0; tx < 2; tx++) {
          const tone = ['#b4bec0', '#adb8ba', '#b9c2c3'][Math.floor(rand() * 3)];
          const x0 = tx * 16 + 1;
          const y0 = ty * 16 + 1;
          px(ctx, x0, y0, 15, 15, tone);
          px(ctx, x0, y0, 15, 1, shade(tone, 0.08));
          px(ctx, x0, y0, 1, 15, shade(tone, 0.05));
          px(ctx, x0, y0 + 14, 15, 1, shade(tone, -0.07));
          // soft specular sheen
          px(ctx, x0 + 2, y0 + 2, 4, 1, 'rgba(255,255,255,0.35)');
          px(ctx, x0 + 2, y0 + 3, 1, 2, 'rgba(255,255,255,0.25)');
          if (rand() < 0.4) px(ctx, x0 + 5 + Math.floor(rand() * 8), y0 + 6 + Math.floor(rand() * 6), 1, 1, shade(tone, -0.08));
        }
      }
      break;
    }

    case 'grass': {
      px(ctx, 0, 0, T, T, '#4b8752');
      for (let i = 0; i < 26; i++) {
        const gx = Math.floor(rand() * T);
        const gy = Math.floor(rand() * T);
        px(ctx, gx, gy, 1, 2, rand() < 0.5 ? '#5fa365' : '#3d7345');
      }
      if (rand() < 0.3) {
        const fx = 4 + Math.floor(rand() * 24);
        const fy = 4 + Math.floor(rand() * 24);
        px(ctx, fx, fy, 2, 2, rand() < 0.5 ? '#f5d76e' : '#f4f1ea');
      }
      break;
    }
  }
  return c;
}

function buildWallFace(kind: 'wall_wood' | 'wall_plaster'): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;
  if (kind === 'wall_plaster') {
    // Cream plaster with crown moulding
    px(ctx, 0, 0, T, T, '#efe2c8');
    const rand = mulberry32(42);
    for (let i = 0; i < 18; i++) {
      px(ctx, Math.floor(rand() * T), 6 + Math.floor(rand() * (T - 6)), 1, 1, '#e4d5b6');
    }
    px(ctx, 0, 0, T, 3, '#3e2818');
    px(ctx, 0, 3, T, 2, '#6c4932');
    px(ctx, 0, 5, T, 1, '#8a6043');
    px(ctx, 0, 6, T, 1, 'rgba(0,0,0,0.12)');
    px(ctx, 0, T - 2, T, 2, '#e1d0ae');
    return c;
  }
  // Wood wainscot face with raised panels + baseboard
  px(ctx, 0, 0, T, T, '#6a442b');
  px(ctx, 0, 0, T, 3, '#8a5d3d');
  px(ctx, 0, 3, T, 1, '#3f2818');
  for (const x0 of [2, 17]) {
    px(ctx, x0, 6, 13, 18, '#5a3923');
    px(ctx, x0, 6, 13, 1, '#3f2818');
    px(ctx, x0, 6, 1, 18, '#3f2818');
    px(ctx, x0 + 1, 23, 12, 1, '#7d5435');
    px(ctx, x0 + 12, 7, 1, 17, '#7d5435');
    px(ctx, x0 + 3, 10, 1, 10, '#654129');
  }
  px(ctx, 0, T - 6, T, 1, '#8a5d3d');
  px(ctx, 0, T - 5, T, 5, '#3a2416');
  return c;
}

function buildWallCap(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;
  px(ctx, 0, 0, T, T, '#3a2618');
  px(ctx, 2, 2, T - 4, T - 4, '#4a3121');
  px(ctx, 2, 2, T - 4, 1, '#5e3f2a');
  px(ctx, 2, 2, 1, T - 4, '#5e3f2a');
  for (let y = 6; y < T - 2; y += 6) px(ctx, 3, y, T - 6, 1, '#402a1c');
  return c;
}

function buildWindow(half: 'top' | 'bottom'): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;
  px(ctx, 0, 0, T, T, '#5a3a25');
  const gy0 = half === 'top' ? 4 : 0;
  const gy1 = half === 'top' ? T : T - 7;
  // Frame
  px(ctx, 2, gy0, T - 4, gy1 - gy0, '#f2e6cf');
  // Sky glass gradient
  const glassTop = gy0 + 2;
  const glassH = gy1 - gy0 - (half === 'top' ? 2 : 2);
  const sky = half === 'top' ? ['#bfe4f6', '#cfeaf8', '#dbf0fa'] : ['#dbf0fa', '#e6f5fb', '#eef8fc'];
  const band = Math.ceil(glassH / 3);
  for (let i = 0; i < 3; i++) {
    px(ctx, 4, glassTop + i * band, T - 8, Math.min(band, glassTop + glassH - (glassTop + i * band)), sky[i]);
  }
  // Diagonal reflections
  for (let i = 0; i < 6; i++) {
    px(ctx, 7 + i, glassTop + 10 - i * 1.5, 1, 2, 'rgba(255,255,255,0.7)');
  }
  px(ctx, 19, glassTop + 4, 1, 3, 'rgba(255,255,255,0.55)');
  // Mullions
  px(ctx, T / 2 - 1, gy0, 2, gy1 - gy0, '#8c5e3a');
  if (half === 'top') px(ctx, 2, gy0, T - 4, 2, '#d6c4a2');
  if (half === 'bottom') {
    px(ctx, 2, 0, T - 4, 2, '#8c5e3a');
    // Sill with a tiny potted succulent
    px(ctx, 0, T - 7, T, 3, '#e9dcc1');
    px(ctx, 0, T - 7, T, 1, '#fff6e2');
    px(ctx, 0, T - 4, T, 4, '#3a2416');
  } else {
    px(ctx, 0, 0, T, 3, '#3e2818');
    px(ctx, 0, 3, T, 1, '#6c4932');
  }
  return c;
}

function buildGlass(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_SIZE, TILE_SIZE);
  const T = TILE_SIZE;
  px(ctx, 0, 0, T, T, 'rgba(120, 214, 232, 0.22)');
  px(ctx, 0, 0, T, 2, '#9fdbe6');
  px(ctx, 0, T - 3, T, 3, '#3a6f7a');
  px(ctx, 5, 5, 2, T - 10, 'rgba(255,255,255,0.35)');
  px(ctx, 9, 5, 1, T - 14, 'rgba(255,255,255,0.22)');
  return c;
}

// ─────────────────────────────────────────────────────────────────────────────
// Furniture sprites — consistent top-left light, 1px outline, 3–4 tone shading
// ─────────────────────────────────────────────────────────────────────────────

function drawMug(ctx: CanvasRenderingContext2D, x: number, y: number, col = '#f4f1ea') {
  px(ctx, x, y, 5, 5, OUTLINE);
  px(ctx, x + 1, y + 1, 3, 3, col);
  px(ctx, x + 1, y + 1, 3, 1, '#5b3420');
  px(ctx, x + 5, y + 1, 1, 3, OUTLINE);
}

function drawLaptop(ctx: CanvasRenderingContext2D, x: number, y: number, screen: string) {
  px(ctx, x, y, 14, 9, OUTLINE);
  px(ctx, x + 1, y + 1, 12, 6, '#20303a');
  px(ctx, x + 2, y + 2, 10, 4, screen);
  px(ctx, x + 2, y + 2, 4, 1, 'rgba(255,255,255,0.6)');
  px(ctx, x - 1, y + 9, 16, 4, OUTLINE);
  px(ctx, x, y + 9, 14, 3, '#c9d2d8');
  px(ctx, x + 1, y + 10, 12, 1, '#aab5bd');
}

function buildObjectSprite(kind: ObjectKind, variant = 0, facing: Facing = 'up'): HTMLCanvasElement {
  const spec = OBJECT_CATALOG[kind];
  const W = spec.w * TILE_SIZE;
  const H = spec.h * TILE_SIZE;
  const [c, ctx] = makeCanvas(W, H);

  switch (kind) {
    case 'desk_pc': {
      contactShadow(ctx, 16, 28, 14, 3);
      // Legs
      px(ctx, 3, 22, 3, 6, OUTLINE);
      px(ctx, 26, 22, 3, 6, OUTLINE);
      px(ctx, 4, 22, 1, 5, '#6b4628');
      px(ctx, 27, 22, 1, 5, '#6b4628');
      // Desk top (oak) with front apron
      box(ctx, 1, 8, 30, 17, '#c99a62');
      px(ctx, 2, 9, 28, 1, '#e0b47c');
      px(ctx, 2, 20, 28, 4, '#8f5f36');
      px(ctx, 2, 20, 28, 1, '#a8713f');
      // Monitor
      const screens = ['#4fd1e8', '#34d399', '#f5b942'];
      const sc = screens[variant % 3];
      box(ctx, 6, 1, 20, 13, '#222c33');
      px(ctx, 8, 3, 16, 9, '#0f1a20');
      px(ctx, 9, 4, 7, 1, sc);
      px(ctx, 10, 6, 10, 1, shade(sc, -0.25));
      px(ctx, 10, 8, 6, 1, '#6c8a99');
      px(ctx, 9, 10, 9, 1, shade(sc, -0.15));
      px(ctx, 8, 3, 16, 1, 'rgba(255,255,255,0.12)');
      px(ctx, 14, 14, 4, 2, '#39454e');
      px(ctx, 12, 15, 8, 1, '#2a343b');
      // Keyboard + mouse
      px(ctx, 8, 16, 14, 4, OUTLINE);
      px(ctx, 9, 16, 12, 3, '#e6ebee');
      for (let k = 0; k < 5; k++) px(ctx, 10 + k * 2, 17, 1, 1, '#a9b4bb');
      px(ctx, 24, 16, 3, 4, OUTLINE);
      px(ctx, 24, 16, 2, 3, '#e6ebee');
      // Little desk props per variant
      if (variant % 3 === 0) drawMug(ctx, 2, 13, '#f5b942');
      else if (variant % 3 === 1) {
        px(ctx, 2, 12, 4, 4, '#fbd77f');
        px(ctx, 3, 13, 2, 1, '#c9933b');
      } else {
        px(ctx, 2, 13, 4, 3, '#b5673b');
        px(ctx, 2, 10, 4, 3, '#3ca35d');
        px(ctx, 3, 9, 2, 1, '#63cc82');
      }
      break;
    }

    case 'chair': {
      const col = CHAIR_PALETTE[variant % CHAIR_PALETTE.length];
      const hi = shade(col, 0.12);
      const lo = shade(col, -0.16);
      contactShadow(ctx, 16, 27, 9, 3);
      // Star base & wheels
      px(ctx, 15, 22, 2, 4, '#2b3238');
      px(ctx, 9, 25, 14, 2, '#2b3238');
      px(ctx, 8, 26, 2, 2, '#14181b');
      px(ctx, 22, 26, 2, 2, '#14181b');
      px(ctx, 15, 27, 2, 2, '#14181b');
      if (facing === 'up' || facing === 'down') {
        const backY = facing === 'up' ? 18 : 4;
        const seatY = facing === 'up' ? 9 : 10;
        box(ctx, 8, seatY, 16, 12, col);
        px(ctx, 9, seatY + 1, 14, 2, hi);
        px(ctx, 9, seatY + 9, 14, 2, lo);
        // armrests
        px(ctx, 6, seatY + 2, 3, 8, OUTLINE);
        px(ctx, 23, seatY + 2, 3, 8, OUTLINE);
        px(ctx, 7, seatY + 3, 1, 6, '#47525a');
        px(ctx, 24, seatY + 3, 1, 6, '#47525a');
        // backrest
        box(ctx, 8, backY, 16, 7, lo);
        px(ctx, 9, backY + 1, 14, 1, col);
      } else {
        box(ctx, 8, 10, 16, 12, col);
        px(ctx, 9, 11, 14, 2, hi);
        const bx = facing === 'left' ? 20 : 6;
        box(ctx, bx, 6, 6, 17, lo);
        px(ctx, bx + 1, 7, 1, 15, col);
      }
      break;
    }

    case 'meeting_table': {
      contactShadow(ctx, W / 2, H - 6, W / 2 - 6, 4);
      px(ctx, 8, H - 14, 4, 10, OUTLINE);
      px(ctx, W - 12, H - 14, 4, 10, OUTLINE);
      box(ctx, 3, 4, W - 6, H - 14, '#7a4a2a');
      px(ctx, 4, 5, W - 8, H - 20, '#94603a');
      px(ctx, 4, 5, W - 8, 1, '#b07a4c');
      px(ctx, 4, 5, 1, H - 20, '#a36f44');
      // walnut grain
      const rand = mulberry32(77);
      for (let i = 0; i < 18; i++) {
        px(ctx, 6 + Math.floor(rand() * (W - 24)), 8 + Math.floor(rand() * (H - 28)), 6 + Math.floor(rand() * 12), 1, '#86542f');
      }
      px(ctx, 4, H - 15, W - 8, 4, '#5e391f');
      // props
      drawLaptop(ctx, 12, 12, '#4fd1e8');
      drawLaptop(ctx, W - 28, 24, '#34d399');
      px(ctx, 40, 26, 14, 10, OUTLINE);
      px(ctx, 41, 27, 12, 8, '#f4efe2');
      px(ctx, 43, 29, 8, 1, '#a8b2b8');
      px(ctx, 43, 31, 6, 1, '#a8b2b8');
      px(ctx, 47, 27, 1, 8, '#e46b5a');
      drawMug(ctx, 60, 12, '#f5b942');
      drawMug(ctx, 30, 30, '#f4f1ea');
      // centre succulent
      px(ctx, 44, 11, 8, 6, OUTLINE);
      px(ctx, 45, 12, 6, 4, '#b5673b');
      disc(ctx, 48, 10, 3, '#3ca35d');
      px(ctx, 47, 8, 2, 2, '#63cc82');
      break;
    }

    case 'sofa': {
      const col = variant % 2 === 0 ? '#3b5d9a' : '#5f6f7a';
      const hi = shade(col, 0.12);
      const lo = shade(col, -0.14);
      contactShadow(ctx, W / 2, 28, W / 2 - 4, 3);
      box(ctx, 2, 2, W - 4, 26, lo);
      // backrest
      px(ctx, 3, 3, W - 6, 8, col);
      px(ctx, 3, 3, W - 6, 2, hi);
      // arms
      box(ctx, 2, 8, 8, 20, lo);
      box(ctx, W - 10, 8, 8, 20, lo);
      px(ctx, 3, 9, 6, 2, col);
      px(ctx, W - 9, 9, 6, 2, col);
      // cushions
      for (const cx of [10, 33]) {
        box(ctx, cx, 11, 22, 15, col);
        px(ctx, cx + 1, 12, 20, 2, hi);
        px(ctx, cx + 1, 23, 20, 2, lo);
      }
      // throw pillows
      box(ctx, 12, 6, 9, 8, '#f5b942');
      px(ctx, 13, 7, 7, 2, '#fbd77f');
      box(ctx, 43, 6, 9, 8, '#e8dcc4');
      px(ctx, 44, 7, 7, 2, '#fff6e2');
      break;
    }

    case 'coffee_table': {
      contactShadow(ctx, W / 2, 27, W / 2 - 8, 3);
      px(ctx, 10, 20, 3, 7, OUTLINE);
      px(ctx, W - 13, 20, 3, 7, OUTLINE);
      box(ctx, 5, 6, W - 10, 17, '#9a6740');
      px(ctx, 6, 7, W - 12, 11, '#b47c4d');
      px(ctx, 6, 7, W - 12, 1, '#cf9662');
      px(ctx, 6, 18, W - 12, 4, '#704526');
      // magazine + mugs
      px(ctx, 28, 9, 12, 8, OUTLINE);
      px(ctx, 29, 10, 10, 6, '#4fd1e8');
      px(ctx, 30, 11, 6, 1, '#f4f1ea');
      drawMug(ctx, 14, 10, '#f4f1ea');
      drawMug(ctx, 46, 9, '#f5b942');
      break;
    }

    case 'plant_small': {
      contactShadow(ctx, 16, 28, 8, 2);
      box(ctx, 10, 17, 12, 11, '#b5673b');
      px(ctx, 11, 18, 10, 2, '#d48253');
      px(ctx, 18, 20, 3, 7, '#94502b');
      box(ctx, 9, 15, 14, 4, '#c97447');
      disc(ctx, 16, 10, 7, '#1f5a35');
      disc(ctx, 12, 9, 4, '#2d7a47');
      disc(ctx, 19, 8, 4, '#2d7a47');
      disc(ctx, 15, 6, 4, '#3ca35d');
      px(ctx, 13, 4, 3, 2, '#63cc82');
      px(ctx, 19, 6, 2, 2, '#63cc82');
      break;
    }

    case 'plant_tall': {
      contactShadow(ctx, 16, 60, 10, 3);
      box(ctx, 8, 42, 16, 17, '#b5673b');
      px(ctx, 9, 43, 14, 2, '#d48253');
      px(ctx, 19, 46, 4, 12, '#94502b');
      box(ctx, 7, 40, 18, 5, '#c97447');
      px(ctx, 15, 26, 2, 15, '#5c3c24');
      // layered monstera canopy
      disc(ctx, 16, 20, 13, '#174a2b');
      disc(ctx, 9, 22, 7, '#1f5a35');
      disc(ctx, 23, 21, 7, '#1f5a35');
      disc(ctx, 16, 13, 9, '#276b3e');
      disc(ctx, 10, 15, 5, '#2f8049');
      disc(ctx, 22, 14, 5, '#2f8049');
      disc(ctx, 15, 8, 5, '#399657');
      px(ctx, 12, 6, 4, 2, '#63cc82');
      px(ctx, 20, 11, 3, 2, '#5dc77d');
      px(ctx, 7, 14, 2, 2, '#5dc77d');
      px(ctx, 16, 18, 1, 8, '#174a2b');
      break;
    }

    case 'whiteboard': {
      contactShadow(ctx, 16, 60, 12, 3);
      px(ctx, 7, 44, 3, 14, '#4a555c');
      px(ctx, 22, 44, 3, 14, '#4a555c');
      px(ctx, 4, 57, 24, 2, '#323b40');
      box(ctx, 2, 5, 28, 41, '#9aa7ae');
      px(ctx, 4, 7, 24, 35, '#f7fafb');
      px(ctx, 4, 7, 24, 1, '#ffffff');
      // kanban sticky notes + chart
      px(ctx, 6, 10, 6, 5, '#f5b942');
      px(ctx, 13, 10, 6, 5, '#4fd1e8');
      px(ctx, 20, 10, 6, 5, '#fb7185');
      px(ctx, 6, 17, 6, 5, '#34d399');
      px(ctx, 13, 17, 6, 5, '#f5b942');
      px(ctx, 6, 26, 1, 12, '#64748b');
      px(ctx, 6, 37, 20, 1, '#64748b');
      px(ctx, 8, 33, 3, 4, '#3a66a8');
      px(ctx, 12, 30, 3, 7, '#3a66a8');
      px(ctx, 16, 28, 3, 9, '#34d399');
      px(ctx, 20, 31, 3, 6, '#3a66a8');
      // marker tray
      px(ctx, 4, 42, 24, 2, '#6d7a82');
      px(ctx, 8, 41, 4, 1, '#e11d48');
      px(ctx, 14, 41, 4, 1, '#2563eb');
      break;
    }

    case 'printer': {
      contactShadow(ctx, W / 2, 59, W / 2 - 6, 4);
      box(ctx, 6, 16, W - 12, 42, '#d4dce1');
      px(ctx, 7, 17, W - 14, 6, '#eef3f6');
      px(ctx, 7, 50, W - 14, 7, '#a8b4bb');
      // lid & scanner glass
      box(ctx, 8, 10, W - 16, 10, '#bcc6cc');
      px(ctx, 10, 12, W - 20, 5, '#2b3a44');
      px(ctx, 12, 13, 10, 1, 'rgba(255,255,255,0.35)');
      // control panel
      box(ctx, 10, 26, 26, 12, '#2b3a44');
      px(ctx, 12, 28, 12, 6, '#34d399');
      px(ctx, 13, 29, 6, 1, '#0f2a20');
      px(ctx, 27, 29, 3, 3, '#f5b942');
      px(ctx, 31, 29, 3, 3, '#fb7185');
      // paper tray w/ paper
      box(ctx, 38, 26, 20, 10, '#9aa6ad');
      px(ctx, 40, 24, 16, 6, '#ffffff');
      px(ctx, 42, 26, 10, 1, '#cbd5db');
      px(ctx, 10, 42, W - 20, 1, '#9aa6ad');
      px(ctx, W / 2 - 4, 45, 8, 2, '#7d8a92');
      break;
    }

    case 'locker': {
      contactShadow(ctx, 16, 60, 13, 3);
      const body = ['#6f9c8f', '#7c8fb0', '#c9a15d', '#8aa07a'][variant % 4];
      box(ctx, 3, 6, 26, 53, body);
      px(ctx, 4, 7, 24, 3, shade(body, 0.14));
      px(ctx, 4, 7, 1, 50, shade(body, 0.08));
      px(ctx, 26, 8, 2, 50, shade(body, -0.12));
      px(ctx, 4, 32, 24, 1, shade(body, -0.22));
      for (const vy of [13, 37]) {
        for (let v = 0; v < 3; v++) px(ctx, 9, vy + v * 3, 14, 1, shade(body, -0.25));
      }
      px(ctx, 9, 24, 8, 4, '#f4efe2');
      px(ctx, 22, 22, 2, 7, '#2d3438');
      px(ctx, 22, 46, 2, 7, '#2d3438');
      break;
    }

    case 'bookshelf': {
      contactShadow(ctx, W / 2, 59, W / 2 - 4, 4);
      box(ctx, 3, 4, W - 6, 54, '#6b4226');
      px(ctx, 4, 5, W - 8, 2, '#8a5a36');
      px(ctx, 4, 5, 2, 52, '#7d4f2f');
      const bookCols = ['#c95b45', '#3a66a8', '#f5b942', '#34d399', '#8f5cb8', '#e8dcc4', '#2a6f5e'];
      const rand = mulberry32(variant * 31 + 9);
      for (let shelf = 0; shelf < 3; shelf++) {
        const sy = 9 + shelf * 16;
        px(ctx, 7, sy, W - 14, 13, '#2f1b0f');
        let bx = 8;
        while (bx < W - 12) {
          const bw = 3 + Math.floor(rand() * 3);
          const bh = 8 + Math.floor(rand() * 5);
          if (rand() < 0.12 && bx > 12) {
            // little plant / trophy gap
            px(ctx, bx, sy + 8, 5, 5, '#b5673b');
            disc(ctx, bx + 2, sy + 6, 2, '#3ca35d');
            bx += 7;
            continue;
          }
          const col = bookCols[Math.floor(rand() * bookCols.length)];
          px(ctx, bx, sy + 13 - bh, bw, bh, col);
          px(ctx, bx, sy + 13 - bh, 1, bh, shade(col, 0.15));
          px(ctx, bx, sy + 13 - bh + 2, bw, 1, shade(col, -0.2));
          bx += bw + 1;
        }
        px(ctx, 6, sy + 13, W - 12, 2, '#8a5a36');
      }
      break;
    }

    case 'bulletin_board': {
      box(ctx, 3, 2, W - 6, 26, '#6e4428');
      px(ctx, 6, 5, W - 12, 20, '#c79963');
      const rand = mulberry32(5);
      for (let i = 0; i < 20; i++) px(ctx, 6 + Math.floor(rand() * (W - 12)), 5 + Math.floor(rand() * 20), 1, 1, '#b3844f');
      px(ctx, 9, 8, 11, 9, '#f8f4e8');
      px(ctx, 10, 11, 8, 1, '#a8b2b8');
      px(ctx, 10, 13, 6, 1, '#a8b2b8');
      px(ctx, 23, 7, 12, 11, '#fbd77f');
      px(ctx, 25, 10, 8, 1, '#c9933b');
      px(ctx, 38, 9, 12, 10, '#d1fae5');
      px(ctx, 40, 12, 7, 1, '#34a77a');
      px(ctx, 52, 7, 6, 7, '#fbcfe8');
      px(ctx, 14, 7, 2, 2, '#e11d48');
      px(ctx, 28, 6, 2, 2, '#2563eb');
      px(ctx, 43, 8, 2, 2, '#16a34a');
      px(ctx, 54, 6, 2, 2, '#f5b942');
      break;
    }

    case 'trash_bin': {
      contactShadow(ctx, 16, 27, 7, 2);
      box(ctx, 10, 11, 12, 16, '#6c7b84');
      px(ctx, 11, 12, 2, 14, '#8996a0');
      for (let x = 14; x < 21; x += 3) px(ctx, x, 13, 1, 12, '#56636b');
      box(ctx, 9, 9, 14, 4, '#9aa8b1');
      px(ctx, 11, 10, 9, 1, '#2d363c');
      break;
    }

    case 'floor_lamp': {
      contactShadow(ctx, 16, 59, 7, 2);
      box(ctx, 10, 54, 12, 5, '#4a3322');
      px(ctx, 15, 22, 2, 33, '#3a2a1e');
      px(ctx, 15, 22, 1, 33, '#7c5a3c');
      // fabric shade, glowing from within
      px(ctx, 9, 7, 14, 16, OUTLINE);
      px(ctx, 8, 9, 16, 12, OUTLINE);
      px(ctx, 10, 8, 12, 14, '#f3c766');
      px(ctx, 9, 10, 14, 10, '#f3c766');
      px(ctx, 11, 9, 9, 11, '#fde68a');
      px(ctx, 12, 10, 3, 8, '#fff7d1');
      px(ctx, 9, 20, 14, 2, '#d99a32');
      break;
    }

    case 'coffee_machine': {
      contactShadow(ctx, 16, 29, 12, 2);
      // counter cabinet
      box(ctx, 2, 14, 28, 15, '#7a4a2a');
      px(ctx, 3, 15, 26, 2, '#a06c42');
      px(ctx, 15, 18, 1, 9, '#5e391f');
      px(ctx, 12, 21, 2, 2, '#d9a35c');
      px(ctx, 18, 21, 2, 2, '#d9a35c');
      // espresso machine
      box(ctx, 7, 1, 18, 16, '#3a434a');
      px(ctx, 8, 2, 16, 3, '#6b7882');
      px(ctx, 8, 2, 16, 1, '#8a96a0');
      px(ctx, 9, 7, 14, 7, '#1b2226');
      px(ctx, 14, 7, 4, 2, '#8a96a0');
      drawMug(ctx, 13, 10, '#f4f1ea');
      px(ctx, 21, 3, 2, 1, '#34d399');
      px(ctx, 9, 3, 2, 1, '#f5b942');
      break;
    }

    case 'stairs': {
      box(ctx, 0, 0, W, H, '#3d2a1c');
      for (let step = 0; step < 7; step++) {
        const sy = 3 + step * 8;
        const tone = step % 2 === 0 ? '#a77548' : '#9a6a40';
        px(ctx, 6, sy, W - 12, 8, tone);
        px(ctx, 6, sy, W - 12, 1, shade(tone, 0.12));
        px(ctx, 6, sy + 6, W - 12, 2, shade(tone, -0.18));
      }
      // depth darkening toward the top (going up)
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(10,5,2,0.45)');
      g.addColorStop(1, 'rgba(10,5,2,0)');
      ctx.fillStyle = g;
      ctx.fillRect(6, 2, W - 12, H - 4);
      px(ctx, 1, 1, 5, H - 2, '#5a3a25');
      px(ctx, W - 6, 1, 5, H - 2, '#5a3a25');
      px(ctx, 2, 1, 2, H - 2, '#7c5236');
      px(ctx, W - 5, 1, 2, H - 2, '#7c5236');
      break;
    }

    case 'spawn_rug': {
      const cx = W / 2 - 0.5;
      const cy = H / 2 - 0.5;
      disc(ctx, cx, cy, 27, 'rgba(0,0,0,0.18)');
      disc(ctx, cx, cy, 26, '#5c1d18');
      disc(ctx, cx, cy, 25, '#9b2f26');
      disc(ctx, cx, cy, 21, '#e0a43f');
      disc(ctx, cx, cy, 19, '#7d241d');
      disc(ctx, cx, cy, 15, '#a8372c');
      // 8 diamond motif
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const mx = Math.round(cx + Math.cos(a) * 17);
        const my = Math.round(cy + Math.sin(a) * 17);
        px(ctx, mx - 1, my - 1, 3, 3, '#f5d27a');
      }
      disc(ctx, cx, cy, 8, '#f5b942');
      disc(ctx, cx, cy, 5, '#7d241d');
      disc(ctx, cx, cy, 2, '#f5d27a');
      break;
    }

    case 'reception_desk': {
      contactShadow(ctx, W / 2, 28, W / 2 - 4, 3);
      box(ctx, 2, 4, W - 4, 24, '#e6ebee');
      px(ctx, 3, 5, W - 6, 3, '#ffffff');
      // walnut front panel
      px(ctx, 3, 18, W - 6, 9, '#7a4a2a');
      px(ctx, 3, 18, W - 6, 1, '#a06c42');
      for (let x = 12; x < W - 8; x += 16) px(ctx, x, 19, 1, 8, '#5e391f');
      // monitors
      for (const mx of [16, W - 36]) {
        box(ctx, mx, 4, 20, 12, '#222c33');
        px(ctx, mx + 2, 6, 16, 7, mx === 16 ? '#34d399' : '#4fd1e8');
        px(ctx, mx + 3, 7, 6, 1, 'rgba(255,255,255,0.55)');
      }
      // bell + plant + logo
      px(ctx, 50, 9, 6, 4, '#f5b942');
      px(ctx, 52, 8, 2, 1, '#fde68a');
      px(ctx, 62, 7, 6, 7, '#b5673b');
      disc(ctx, 65, 6, 3, '#3ca35d');
      px(ctx, 74, 9, 10, 6, '#f4efe2');
      px(ctx, 59, 21, 10, 4, '#f5b942');
      break;
    }

    case 'collectible': {
      ellipse(ctx, 16, 27, 7, 2, 'rgba(245,185,66,0.35)');
      // trophy
      px(ctx, 10, 6, 12, 10, OUTLINE);
      px(ctx, 11, 7, 10, 8, '#f5b942');
      px(ctx, 12, 8, 3, 5, '#fef08a');
      px(ctx, 7, 8, 4, 5, OUTLINE);
      px(ctx, 8, 9, 2, 3, '#d99a26');
      px(ctx, 21, 8, 4, 5, OUTLINE);
      px(ctx, 22, 9, 2, 3, '#d99a26');
      px(ctx, 14, 16, 4, 4, '#b97d17');
      px(ctx, 11, 20, 10, 4, OUTLINE);
      px(ctx, 12, 21, 8, 2, '#d99a26');
      // sparkle
      px(ctx, 25, 3, 1, 5, '#fff7d1');
      px(ctx, 23, 5, 5, 1, '#fff7d1');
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
  const floorVariants = {} as Record<FloorMaterial, HTMLCanvasElement[]>;
  for (const k of floorKinds) {
    floorVariants[k] = Array.from({ length: FLOOR_VARIANTS }, (_, i) => buildFloorTile(k, i));
    floors[k] = floorVariants[k][0];
  }

  const walls: Record<Exclude<WallKind, 'none'>, HTMLCanvasElement> = {
    wall_wood: buildWallFace('wall_wood'),
    wall_plaster: buildWallFace('wall_plaster'),
    window: buildWindow('bottom'),
    glass: buildGlass(),
  };

  cachedAtlas = {
    floors,
    floorVariants,
    walls,
    wallCap: buildWallCap(),
    windowTop: buildWindow('top'),
    windowBottom: buildWindow('bottom'),
    objects: new Map(),
  };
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

// ─────────────────────────────────────────────────────────────────────────────
// Static map painter (floors + walls + ambient occlusion + flat objects)
// Shared by the live office, the dashboard / landing previews and the Studio.
// ─────────────────────────────────────────────────────────────────────────────

const CARPETS: ReadonlySet<FloorMaterial> = new Set(['carpet_teal', 'carpet_amber']);

export function paintMapBase(
  ctx: CanvasRenderingContext2D,
  map: MapData,
  atlas: PixelAtlas = getAtlas(),
  opts: { flatObjects?: boolean } = {},
): void {
  const T = TILE_SIZE;
  const wallAt = (x: number, y: number): WallKind =>
    x < 0 || y < 0 || x >= map.width || y >= map.height ? 'wall_wood' : map.walls[tileIndex(map, x, y)];
  const floorAt = (x: number, y: number): FloorMaterial | null =>
    x < 0 || y < 0 || x >= map.width || y >= map.height ? null : map.floor[tileIndex(map, x, y)];

  ctx.imageSmoothingEnabled = false;

  // 1. Floors (hash-picked variants)
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const mat = map.floor[tileIndex(map, x, y)];
      const variants = atlas.floorVariants[mat] ?? [atlas.floors[mat]];
      ctx.drawImage(variants[tileHash(x, y) % variants.length], x * T, y * T);
    }
  }

  // 2. Material transitions: carpet trims & inset edges
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (wallAt(x, y) !== 'none') continue;
      const mat = map.floor[tileIndex(map, x, y)];
      const X = x * T;
      const Y = y * T;
      const isCarpet = CARPETS.has(mat);
      const trim = mat === 'carpet_teal' ? '#1d3e3d' : '#6e3a1f';
      const inner = mat === 'carpet_teal' ? '#b9d6c8' : '#e8b773';
      const edges: Array<[number, number, 'n' | 's' | 'w' | 'e']> = [
        [0, -1, 'n'],
        [0, 1, 's'],
        [-1, 0, 'w'],
        [1, 0, 'e'],
      ];
      for (const [dx, dy, side] of edges) {
        const n = floorAt(x + dx, y + dy);
        if (n === null || n === mat || wallAt(x + dx, y + dy) !== 'none') continue;
        if (isCarpet) {
          ctx.fillStyle = trim;
          if (side === 'n') ctx.fillRect(X, Y, T, 3);
          if (side === 's') ctx.fillRect(X, Y + T - 3, T, 3);
          if (side === 'w') ctx.fillRect(X, Y, 3, T);
          if (side === 'e') ctx.fillRect(X + T - 3, Y, 3, T);
          ctx.fillStyle = inner;
          if (side === 'n') ctx.fillRect(X, Y + 4, T, 1);
          if (side === 's') ctx.fillRect(X, Y + T - 5, T, 1);
          if (side === 'w') ctx.fillRect(X + 4, Y, 1, T);
          if (side === 'e') ctx.fillRect(X + T - 5, Y, 1, T);
        } else if (mat === 'cobble' || mat === 'tile_grey') {
          ctx.fillStyle = 'rgba(30, 18, 10, 0.35)';
          if (side === 'n') ctx.fillRect(X, Y, T, 1);
          if (side === 's') ctx.fillRect(X, Y + T - 1, T, 1);
          if (side === 'w') ctx.fillRect(X, Y, 1, T);
          if (side === 'e') ctx.fillRect(X + T - 1, Y, 1, T);
        }
      }
    }
  }

  // 3. Walls (context-aware faces, caps & two-tile windows)
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const wall = map.walls[tileIndex(map, x, y)];
      if (wall === 'none') continue;
      const below = wallAt(x, y + 1);
      let sprite: HTMLCanvasElement;
      if (wall === 'window') {
        sprite = below === 'window' ? atlas.windowTop : atlas.windowBottom;
      } else if (wall === 'glass') {
        sprite = atlas.walls.glass;
      } else if (wall === 'wall_plaster') {
        sprite = atlas.walls.wall_plaster;
      } else {
        // wood: show the panelled face only when floor (or the wall run) is visible below
        const above = wallAt(x, y - 1);
        const faceVisible = below === 'none' && y < map.height - 1;
        const isTopRun = above === 'wall_plaster' || above === 'window';
        sprite = faceVisible || isTopRun ? atlas.walls.wall_wood : atlas.wallCap;
      }
      ctx.drawImage(sprite, x * T, y * T);
    }
  }

  // 4. Ambient occlusion under/next to walls
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (wallAt(x, y) !== 'none') continue;
      const X = x * T;
      const Y = y * T;
      if (wallAt(x, y - 1) !== 'none' && wallAt(x, y - 1) !== 'glass') {
        const g = ctx.createLinearGradient(0, Y, 0, Y + 12);
        g.addColorStop(0, 'rgba(25, 12, 4, 0.42)');
        g.addColorStop(1, 'rgba(25, 12, 4, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(X, Y, T, 12);
      }
      if (wallAt(x - 1, y) !== 'none' && wallAt(x - 1, y) !== 'glass') {
        const g = ctx.createLinearGradient(X, 0, X + 7, 0);
        g.addColorStop(0, 'rgba(25, 12, 4, 0.3)');
        g.addColorStop(1, 'rgba(25, 12, 4, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(X, Y, 7, T);
      }
      if (wallAt(x + 1, y) !== 'none' && wallAt(x + 1, y) !== 'glass') {
        const g = ctx.createLinearGradient(X + T, 0, X + T - 7, 0);
        g.addColorStop(0, 'rgba(25, 12, 4, 0.3)');
        g.addColorStop(1, 'rgba(25, 12, 4, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(X + T - 7, Y, 7, T);
      }
    }
  }

  // 5. Flat objects (rugs, stairs)
  if (opts.flatObjects !== false) {
    for (const obj of map.objects) {
      const spec = OBJECT_CATALOG[obj.kind];
      if (!spec?.flat) continue;
      const sprite = getObjectSprite(atlas, obj.kind, obj.variant ?? 0, obj.facing ?? 'up');
      ctx.drawImage(sprite, obj.x * T, obj.y * T);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Avatars — chibi 16-bit proportions, outlined, shaded, 4-dir + walk + sit
// ─────────────────────────────────────────────────────────────────────────────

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
  const skinLo = shade(skin, -0.12);
  const hair = HAIR_PALETTE[appearance.hairColor % HAIR_PALETTE.length];
  const hairHi = shade(hair, 0.14);
  const hairLo = shade(hair, -0.1);
  const outfit = OUTFIT_PALETTE[appearance.outfitColor % OUTFIT_PALETTE.length];
  const outfitHi = shade(outfit, 0.12);
  const outfitLo = shade(outfit, -0.14);
  const walking = !sitting && (frame === 1 || frame === 3);
  const bob = walking ? -1 : 0;
  const step = sitting ? 0 : frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const sitDrop = sitting ? 2 : 0;
  const side = facing === 'left' || facing === 'right';
  const flip = facing === 'left';

  ctx.save();
  ctx.translate(Math.round(dx), Math.round(dy));
  ctx.scale(scale, scale);
  if (flip) {
    ctx.translate(32, 0);
    ctx.scale(-1, 1);
  }

  const r = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y + bob + sitDrop, w, h);
  };

  // Ground shadow (does not bob)
  ctx.fillStyle = 'rgba(15, 8, 4, 0.28)';
  ctx.fillRect(10, 28, 12, 2);
  ctx.fillRect(8, 29, 16, 1);
  ctx.fillStyle = 'rgba(15, 8, 4, 0.16)';
  ctx.fillRect(9, 27, 14, 1);

  // Legs & shoes
  const pants = '#2c3542';
  const shoe = '#16191d';
  if (sitting) {
    r(10, 23, 5, 3, OUTLINE);
    r(17, 23, 5, 3, OUTLINE);
    r(11, 23, 3, 2, pants);
    r(18, 23, 3, 2, pants);
  } else if (side) {
    r(12 + step * 2, 23, 4, 6, OUTLINE);
    r(16 - step * 2, 23, 4, 6, OUTLINE);
    r(13 + step * 2, 23, 2, 4, pants);
    r(17 - step * 2, 23, 2, 4, pants);
    r(13 + step * 2, 27, 3, 1, shoe);
    r(17 - step * 2, 27, 3, 1, shoe);
  } else {
    r(10, 23, 5, 6 - Math.max(0, step), OUTLINE);
    r(17, 23, 5, 6 - Math.max(0, -step), OUTLINE);
    r(11, 23, 3, 4 - Math.max(0, step), pants);
    r(18, 23, 3, 4 - Math.max(0, -step), pants);
    r(11, 27 - Math.max(0, step), 3, 1, shoe);
    r(18, 27 - Math.max(0, -step), 3, 1, shoe);
  }

  // Torso
  r(9, 15, 14, 9, OUTLINE);
  r(10, 16, 12, 7, outfit);
  r(10, 16, 12, 1, outfitHi);
  r(19, 17, 3, 6, outfitLo);
  if (facing === 'down') {
    // collar + zip / buttons
    r(13, 16, 6, 1, '#f4efe2');
    r(14, 17, 1, 1, '#f4efe2');
    r(17, 17, 1, 1, '#f4efe2');
    r(16, 18, 1, 4, outfitLo);
  } else if (facing === 'up') {
    r(12, 16, 8, 1, outfitLo);
  }

  // Arms (swing while walking)
  const armSwing = sitting ? 0 : step;
  if (side) {
    r(14 + armSwing, 16, 4, 7, OUTLINE);
    r(15 + armSwing, 17, 2, 4, outfitLo);
    r(15 + armSwing, 21, 2, 1, skin);
  } else {
    r(7, 16 + armSwing, 3, 7, OUTLINE);
    r(22, 16 - armSwing, 3, 7, OUTLINE);
    r(8, 17 + armSwing, 2, 4, outfit);
    r(22, 17 - armSwing, 2, 4, outfitLo);
    r(8, 21 + armSwing, 2, 1, skin);
    r(22, 21 - armSwing, 2, 1, skin);
  }

  // Head (rounded silhouette)
  r(10, 3, 12, 13, OUTLINE);
  r(9, 5, 14, 9, OUTLINE);
  r(10, 4, 12, 11, skin);
  r(10, 5, 12, 9, skin);
  r(11, 14, 10, 1, skinLo);
  r(20, 6, 2, 8, skinLo);

  // Face
  if (facing === 'down') {
    r(12, 9, 2, 3, '#1a1412');
    r(18, 9, 2, 3, '#1a1412');
    r(12, 9, 1, 1, '#ffffff');
    r(18, 9, 1, 1, '#ffffff');
    r(11, 12, 2, 1, 'rgba(232, 110, 110, 0.55)');
    r(19, 12, 2, 1, 'rgba(232, 110, 110, 0.55)');
    r(15, 13, 2, 1, shade(skin, -0.25));
  } else if (side) {
    r(18, 9, 2, 3, '#1a1412');
    r(18, 9, 1, 1, '#ffffff');
    r(19, 12, 2, 1, 'rgba(232, 110, 110, 0.55)');
    r(22, 10, 1, 2, skin);
  }

  // Hair
  const style = appearance.hair % 5;
  if (facing === 'up') {
    r(10, 3, 12, 11, hair);
    r(9, 5, 1, 8, OUTLINE);
    r(22, 5, 1, 8, OUTLINE);
    r(11, 4, 4, 1, hairHi);
    r(12, 12, 8, 1, hairLo);
    if (style === 2) r(10, 13, 12, 2, hair);
  } else if (side) {
    r(10, 3, 11, 4, hair);
    r(10, 3, 7, 10, hair);
    r(11, 4, 5, 1, hairHi);
    r(17, 6, 4, 2, hair);
    if (style === 2) r(10, 7, 6, 7, hair);
    if (style === 3) r(9, 3, 3, 8, hair);
  } else {
    r(10, 3, 12, 4, hair);
    r(11, 4, 5, 1, hairHi);
    if (style === 0) {
      r(10, 7, 2, 3, hair);
      r(20, 7, 2, 2, hair);
      r(16, 7, 4, 1, hair);
    } else if (style === 1) {
      r(10, 7, 5, 2, hair);
      r(17, 7, 5, 2, hair);
      r(15, 6, 2, 1, hairLo);
      r(10, 9, 1, 3, hair);
      r(21, 9, 1, 3, hair);
    } else if (style === 2) {
      r(10, 7, 12, 1, hair);
      r(9, 6, 3, 9, hair);
      r(20, 6, 3, 9, hair);
      r(9, 14, 3, 1, hairLo);
      r(20, 14, 3, 1, hairLo);
    } else if (style === 3) {
      r(8, 3, 4, 6, hair);
      r(20, 3, 4, 6, hair);
      r(12, 2, 8, 2, hair);
      r(9, 4, 1, 1, hairHi);
      r(13, 2, 2, 1, hairHi);
      r(21, 4, 1, 1, hairHi);
    } else {
      r(10, 3, 12, 2, hairLo);
    }
  }

  // Hats
  const hat = appearance.hat % 5;
  if (hat === 1) {
    // Signature woven straw hat with red band
    r(5, 5, 22, 3, OUTLINE);
    r(6, 5, 20, 2, '#e3b45a');
    r(6, 6, 20, 1, '#c9933b');
    r(9, 0, 14, 6, OUTLINE);
    r(10, 1, 12, 4, '#ebc06a');
    r(11, 1, 4, 1, '#f6dc9a');
    for (let x = 11; x < 22; x += 3) r(x, 2, 1, 1, '#c9933b');
    r(10, 4, 12, 1, '#c94338');
  } else if (hat === 2) {
    r(9, 1, 14, 6, OUTLINE);
    r(10, 2, 12, 4, '#2563eb');
    r(11, 2, 4, 1, '#5b8cf0');
    if (facing === 'down') {
      r(10, 6, 12, 2, OUTLINE);
      r(11, 6, 10, 1, '#1d4ed8');
    } else if (side) {
      r(19, 5, 6, 2, OUTLINE);
      r(19, 5, 5, 1, '#1d4ed8');
    }
  } else if (hat === 3) {
    r(9, 1, 14, 7, OUTLINE);
    r(10, 2, 12, 4, '#c95b45');
    r(10, 6, 12, 1, '#9e3e2c');
    for (let x = 11; x < 22; x += 2) r(x, 6, 1, 1, '#e07a63');
    r(15, 0, 2, 2, '#f4efe2');
  } else if (hat === 4) {
    r(9, 1, 14, 2, OUTLINE);
    r(10, 1, 12, 1, '#38bdf8');
    if (!side) {
      r(7, 7, 4, 6, OUTLINE);
      r(21, 7, 4, 6, OUTLINE);
      r(8, 8, 2, 4, '#1e293b');
      r(22, 8, 2, 4, '#1e293b');
      r(8, 9, 1, 2, '#38bdf8');
      r(23, 9, 1, 2, '#38bdf8');
    } else {
      r(13, 7, 5, 6, OUTLINE);
      r(14, 8, 3, 4, '#1e293b');
      r(15, 9, 1, 2, '#38bdf8');
    }
  }

  ctx.restore();
}

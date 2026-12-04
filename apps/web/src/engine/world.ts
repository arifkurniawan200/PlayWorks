import {
  DEFAULT_AVATAR,
  TILE_SIZE,
  inBounds,
  pointInZone,
  tileIndex,
  zonesAt,
  type AvatarAppearance,
  type EmoteType,
  type Facing,
  type MapData,
  type MapObject,
  type MapZone,
  type PresenceStatus,
} from '@playworks/shared';
import {
  drawPixelAvatar,
  getAtlas,
  getObjectSprite,
  paintMapBase,
  type PixelAtlas,
} from './assets';
import { OBJECT_CATALOG } from './catalog';
import { findPath, type TilePoint } from './pathfinding';

export type EmoteKind = EmoteType;

export interface RemoteAvatarState {
  id: string;
  name: string;
  avatar: AvatarAppearance;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: Facing;
  sitting: boolean;
  status: PresenceStatus;
  customStatus?: string;
  focusEndsAt?: number | null;
  connectedAudio?: boolean;
  walkCycle?: number;
  emote?: { kind: EmoteKind; until: number } | null;
  bubble?: { text: string; until: number } | null;
}

export interface EngineCallbacks {
  onZoneChange?: (zones: MapZone[], primary: MapZone | null) => void;
  onPortalEnter?: (zone: MapZone) => void;
  onInteractObject?: (obj: MapObject) => void;
  onLocalScreenPos?: (screenX: number, screenY: number) => void;
  onZoomChange?: (zoom: number) => void;
  onCollectibleFound?: (collectibleId: string, label: string) => void;
  onLocalMove?: (pos: {
    x: number;
    y: number;
    facing: Facing;
    sitting: boolean;
    zoneId: string | null;
  }) => void;
  onManualInput?: () => void;
  onLockedZoneBump?: (zone: MapZone) => void;
}

export interface OfficeEngine {
  setMap: (map: MapData) => void;
  setLocalIdentity: (info: {
    name: string;
    avatar: AvatarAppearance;
    status?: PresenceStatus;
    customStatus?: string;
  }) => void;
  setFocusAura: (active: boolean, remainingSec?: number) => void;
  setRoomLocked: (zoneId: string, locked: boolean) => void;
  setLockedZones: (lockedMap: Record<string, boolean>) => void;
  setAllowedLockedZones: (zoneIds: string[]) => void;
  showEmote: (kind: EmoteKind) => void;
  showBubble: (text: string, durationMs?: number) => void;
  showRemoteEmote: (id: string, kind: EmoteKind) => void;
  showRemoteBubble: (id: string, text: string, durationMs?: number) => void;
  walkToTile: (tx: number, ty: number) => boolean;
  walkToZone: (zoneId: string) => boolean;
  setZoom: (zoom: number) => void;
  getZoom: () => number;
  getLocalPos: () => { x: number; y: number; facing: Facing; sitting: boolean; zoneId: string | null };
  getLocalScreenPos: () => { x: number; y: number };
  upsertRemote: (remote: Omit<RemoteAvatarState, 'targetX' | 'targetY'>) => void;
  setConnectedAudioPeers: (actorIds: Set<string>) => void;
  removeRemote: (id: string) => void;
  clearRemotes: () => void;
  destroy: () => void;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const ZOOM_STEPS = [1, 1.5, 2, 2.5];
const WALK_SPEED = 5.4;

export function createOfficeEngine(
  canvas: HTMLCanvasElement,
  initialMap: MapData,
  callbacks: EngineCallbacks = {},
): OfficeEngine {
  const ctx = canvas.getContext('2d')!;
  const atlas: PixelAtlas = getAtlas();

  let map: MapData = initialMap;
  let floorBuffer: HTMLCanvasElement | null = null;
  let lightSources: Array<{ x: number; y: number; r: number; color: string; a: number }> = [];
  let windowCols: number[] = [];
  const dustMotes = Array.from({ length: 46 }, (_, i) => ({
    seed: i * 9.137,
    x: Math.random(),
    y: Math.random(),
  }));
  let solidGrid = new Uint8Array(map.width * map.height);
  const lockedZones = new Set<string>();
  const allowedLockedZones = new Set<string>();
  const collectedIds = new Set<string>();

  // Local player state
  let localName = 'Anda';
  let localAvatar: AvatarAppearance = { ...DEFAULT_AVATAR };
  let localStatus: PresenceStatus = 'available';
  let localCustomStatus = '';
  let px = 21.5;
  let py = 24.5;
  let facing: Facing = 'up';
  let sitting = false;
  let walkCycle = 0;
  let activePath: TilePoint[] = [];
  let pathMarker: { x: number; y: number; until: number } | null = null;

  // Network move throttle state
  let lastEmitTs = 0;
  let lastEmitX = px;
  let lastEmitY = py;
  let lastEmitFacing: Facing = facing;
  let lastEmitSitting = sitting;
  let currentPrimaryZoneId: string | null = null;
  let lastBumpTs = 0;

  // Co-focus aura & diegetic overlays
  let focusActive = false;
  let focusRemainingSec = 0;
  let activeEmote: { kind: EmoteKind; until: number } | null = null;
  let activeBubble: { text: string; until: number } | null = null;
  const confetti: ConfettiParticle[] = [];

  // Remote avatars
  const remotes = new Map<string, RemoteAvatarState>();

  // Camera
  let zoom = 1.5;
  let camX = px * TILE_SIZE;
  let camY = py * TILE_SIZE;
  let viewW = canvas.clientWidth || 1280;
  let viewH = canvas.clientHeight || 720;

  // Zone tracking
  let lastZoneSig = '';
  let lastPortalId: string | null = null;

  const keys = new Set<string>();

  function rebuildStaticBuffers() {
    solidGrid = new Uint8Array(map.width * map.height);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const w = map.walls[tileIndex(map, x, y)];
        if (w !== 'none') solidGrid[tileIndex(map, x, y)] = 1;
      }
    }
    for (const obj of map.objects) {
      const spec = OBJECT_CATALOG[obj.kind];
      for (const [dx, dy] of spec.solid) {
        const tx = obj.x + dx;
        const ty = obj.y + dy;
        if (inBounds(map, tx, ty)) {
          solidGrid[tileIndex(map, tx, ty)] = 1;
        }
      }
    }

    const buf = document.createElement('canvas');
    buf.width = map.width * TILE_SIZE;
    buf.height = map.height * TILE_SIZE;
    const bctx = buf.getContext('2d')!;
    paintMapBase(bctx, map, atlas, { flatObjects: true });
    floorBuffer = buf;

    // Cache light sources for the atmosphere pass
    lightSources = [];
    for (const obj of map.objects) {
      if (obj.kind === 'floor_lamp') {
        lightSources.push({ x: (obj.x + 0.5) * TILE_SIZE, y: (obj.y + 0.6) * TILE_SIZE, r: 92, color: '255, 196, 110', a: 0.26 });
      } else if (obj.kind === 'coffee_machine') {
        lightSources.push({ x: (obj.x + 0.5) * TILE_SIZE, y: (obj.y + 0.3) * TILE_SIZE, r: 40, color: '255, 180, 100', a: 0.14 });
      } else if (obj.kind === 'desk_pc') {
        lightSources.push({ x: (obj.x + 0.5) * TILE_SIZE, y: (obj.y + 0.35) * TILE_SIZE, r: 26, color: '120, 220, 240', a: 0.1 });
      }
    }
    windowCols = [];
    for (let x = 0; x < map.width; x++) {
      if (map.walls[tileIndex(map, x, 1)] === 'window') windowCols.push(x);
    }
  }

  function spawnAtDefault() {
    const spawn = map.zones.find((z) => z.kind === 'spawn');
    if (spawn) {
      px = spawn.rect.x + spawn.rect.w / 2;
      py = spawn.rect.y + spawn.rect.h / 2;
    } else {
      px = map.width / 2;
      py = map.height - 3;
    }
    camX = px * TILE_SIZE;
    camY = py * TILE_SIZE;
  }

  function lockedZoneBlockingTile(tx: number, ty: number): MapZone | null {
    if (lockedZones.size === 0) return null;
    const curTx = Math.floor(px);
    const curTy = Math.floor(py);
    for (const z of map.zones) {
      if (z.kind !== 'private' || !lockedZones.has(z.id)) continue;
      if (allowedLockedZones.has(z.id)) continue;
      if (pointInZone(z, curTx, curTy)) continue; // already inside
      if (pointInZone(z, tx, ty)) return z;
    }
    return null;
  }

  function isTileBlocked(tx: number, ty: number): boolean {
    if (!inBounds(map, tx, ty)) return true;
    if (solidGrid[tileIndex(map, tx, ty)] === 1) return true;
    if (lockedZoneBlockingTile(tx, ty)) return true;
    return false;
  }

  function maybeNotifyLockedBump(tx: number, ty: number) {
    const z = lockedZoneBlockingTile(tx, ty);
    if (!z) return;
    const now = performance.now();
    if (now - lastBumpTs > 1200) {
      lastBumpTs = now;
      callbacks.onLockedZoneBump?.(z);
    }
  }

  function emitLocalMoveIfNeeded(now: number, force = false) {
    const moved =
      Math.hypot(px - lastEmitX, py - lastEmitY) > 0.04 ||
      facing !== lastEmitFacing ||
      sitting !== lastEmitSitting;
    if (!force && (!moved || now - lastEmitTs < 65)) return;
    lastEmitTs = now;
    lastEmitX = px;
    lastEmitY = py;
    lastEmitFacing = facing;
    lastEmitSitting = sitting;
    callbacks.onLocalMove?.({
      x: Math.round(px * 100) / 100,
      y: Math.round(py * 100) / 100,
      facing,
      sitting,
      zoneId: currentPrimaryZoneId,
    });
  }

  function findNearbyChairOrInteractable(cx: number, cy: number): MapObject | null {
    const tx = Math.floor(cx);
    const ty = Math.floor(cy);
    let best: MapObject | null = null;
    let bestDist = 2.2;
    for (const obj of map.objects) {
      const spec = OBJECT_CATALOG[obj.kind];
      if (!spec.sittable && !spec.interactable) continue;
      if (obj.kind === 'collectible' && collectedIds.has(String(obj.props?.collectibleId ?? obj.id))) {
        continue;
      }
      const ox = obj.x + spec.w / 2;
      const oy = obj.y + spec.h / 2;
      const d = Math.hypot(ox - (tx + 0.5), oy - (ty + 0.5));
      if (d < bestDist) {
        bestDist = d;
        best = obj;
      }
    }
    return best;
  }

  function interactWithObject(obj: MapObject) {
    const spec = OBJECT_CATALOG[obj.kind];
    if (obj.kind === 'collectible') {
      const cid = String(obj.props?.collectibleId ?? obj.id);
      if (!collectedIds.has(cid)) {
        collectedIds.add(cid);
        const label = String(obj.props?.label ?? 'Item Koleksi');
        spawnConfetti(obj.x * TILE_SIZE + 16, obj.y * TILE_SIZE + 12, 22);
        callbacks.onCollectibleFound?.(cid, label);
      }
      return;
    }
    if (spec.sittable) {
      activePath = [];
      px = obj.x + 0.5;
      py = obj.y + 0.5;
      facing = obj.facing ?? spec.defaultSitFacing ?? 'up';
      sitting = true;
      evaluateZones();
      emitLocalMoveIfNeeded(performance.now(), true);
      return;
    }
    if (spec.interactable) {
      callbacks.onInteractObject?.(obj);
    }
  }

  function spawnConfetti(wx: number, wy: number, count = 34) {
    const colors = ['#f5b942', '#34d399', '#4fd1e8', '#fb7185', '#fde68a'];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 35 + Math.random() * 85;
      confetti.push({
        x: wx,
        y: wy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.6,
        color: colors[i % colors.length],
        size: 3 + (i % 3),
      });
    }
  }

  function evaluateZones() {
    const tx = Math.floor(px);
    const ty = Math.floor(py);
    const active = zonesAt(map, tx, ty);
    const primary = active[0] ?? null;
    currentPrimaryZoneId = primary?.id ?? null;

    const sig = active.map((z) => z.id).join(',');
    if (sig !== lastZoneSig) {
      lastZoneSig = sig;
      callbacks.onZoneChange?.(active, primary);
    }

    const portal = active.find((z) => z.kind === 'portal') ?? null;
    if (portal && portal.id !== lastPortalId) {
      lastPortalId = portal.id;
      callbacks.onPortalEnter?.(portal);
    } else if (!portal) {
      lastPortalId = null;
    }

    for (const obj of map.objects) {
      if (obj.kind !== 'collectible') continue;
      const cid = String(obj.props?.collectibleId ?? obj.id);
      if (collectedIds.has(cid)) continue;
      if (obj.x === tx && obj.y === ty) {
        interactWithObject(obj);
      }
    }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = canvas.clientWidth || window.innerWidth;
    viewH = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function worldToScreen(wx: number, wy: number) {
    return {
      x: (wx - camX) * zoom + viewW / 2,
      y: (wy - camY) * zoom + viewH / 2,
    };
  }

  function screenToWorld(sx: number, sy: number) {
    return {
      x: (sx - viewW / 2) / zoom + camX,
      y: (sy - viewH / 2) / zoom + camY,
    };
  }

  function isTypingInInput(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function onKeyDown(e: KeyboardEvent) {
    if (isTypingInInput(e.target)) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      keys.add(k);
      activePath = [];
      callbacks.onManualInput?.();
      if (sitting) sitting = false;
    } else if (k === 'e') {
      const obj = findNearbyChairOrInteractable(px, py);
      if (obj) interactWithObject(obj);
    } else if (k === '=' || k === '+') {
      stepZoom(1);
    } else if (k === '-' || k === '_') {
      stepZoom(-1);
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    keys.delete(e.key.toLowerCase());
  }

  function stepZoom(delta: number) {
    const idx = ZOOM_STEPS.findIndex((z) => Math.abs(z - zoom) < 0.05);
    const curIdx = idx === -1 ? 1 : idx;
    const nextIdx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, curIdx + delta));
    zoom = ZOOM_STEPS[nextIdx];
    callbacks.onZoomChange?.(zoom);
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    stepZoom(e.deltaY < 0 ? 1 : -1);
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const tx = Math.floor(world.x / TILE_SIZE);
    const ty = Math.floor(world.y / TILE_SIZE);
    if (!inBounds(map, tx, ty)) return;

    callbacks.onManualInput?.();

    const blockedZone = lockedZoneBlockingTile(tx, ty);
    if (blockedZone) {
      callbacks.onLockedZoneBump?.(blockedZone);
      return;
    }

    const clickedObj = map.objects.find((o) => {
      const spec = OBJECT_CATALOG[o.kind];
      return tx >= o.x && tx < o.x + spec.w && ty >= o.y && ty < o.y + spec.h;
    });

    if (clickedObj) {
      const spec = OBJECT_CATALOG[clickedObj.kind];
      const dist = Math.hypot(clickedObj.x + 0.5 - px, clickedObj.y + 0.5 - py);
      if ((spec.sittable || spec.interactable) && dist <= 2.4) {
        interactWithObject(clickedObj);
        return;
      }
    }

    const path = findPath(
      map.width,
      map.height,
      isTileBlocked,
      { x: Math.floor(px), y: Math.floor(py) },
      { x: tx, y: ty },
    );
    if (path.length > 0) {
      sitting = false;
      activePath = path;
      pathMarker = {
        x: path[path.length - 1].x,
        y: path[path.length - 1].y,
        until: performance.now() + 900,
      };
    }
  }

  function update(dt: number, now: number) {
    let vx = 0;
    let vy = 0;
    if (keys.has('w') || keys.has('arrowup')) vy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) vy += 1;
    if (keys.has('a') || keys.has('arrowleft')) vx -= 1;
    if (keys.has('d') || keys.has('arrowright')) vx += 1;

    let moving = false;

    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
      const step = WALK_SPEED * dt;
      const nx = px + vx * step;
      const ny = py + vy * step;

      if (!isTileBlocked(Math.floor(nx), Math.floor(py))) {
        px = nx;
      } else {
        maybeNotifyLockedBump(Math.floor(nx), Math.floor(py));
      }
      if (!isTileBlocked(Math.floor(px), Math.floor(ny))) {
        py = ny;
      } else {
        maybeNotifyLockedBump(Math.floor(px), Math.floor(ny));
      }

      if (Math.abs(vx) > Math.abs(vy)) {
        facing = vx < 0 ? 'left' : 'right';
      } else {
        facing = vy < 0 ? 'up' : 'down';
      }
      moving = true;
    } else if (activePath.length > 0) {
      const target = activePath[0];
      const tx = target.x + 0.5;
      const ty = target.y + 0.5;
      const dx = tx - px;
      const dy = ty - py;
      const dist = Math.hypot(dx, dy);
      const step = WALK_SPEED * dt;
      if (dist <= step) {
        px = tx;
        py = ty;
        activePath.shift();
      } else {
        px += (dx / dist) * step;
        py += (dy / dist) * step;
        if (Math.abs(dx) > Math.abs(dy)) {
          facing = dx < 0 ? 'left' : 'right';
        } else {
          facing = dy < 0 ? 'up' : 'down';
        }
      }
      moving = true;
    }

    if (moving) {
      walkCycle += dt * 8;
      evaluateZones();
      emitLocalMoveIfNeeded(now, false);
    } else {
      if (walkCycle !== 0) {
        walkCycle = 0;
        emitLocalMoveIfNeeded(now, true);
      }
    }

    // Smooth remote avatar interpolation + walk animation
    for (const r of remotes.values()) {
      const dx = r.targetX - r.x;
      const dy = r.targetY - r.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.02) {
        const factor = Math.min(1, dt * 11);
        r.x += dx * factor;
        r.y += dy * factor;
        r.walkCycle = (r.walkCycle ?? 0) + dt * 8;
      } else {
        r.x = r.targetX;
        r.y = r.targetY;
        r.walkCycle = 0;
      }
      if (r.emote && now > r.emote.until) r.emote = null;
      if (r.bubble && now > r.bubble.until) r.bubble = null;
    }

    // Confetti physics
    for (let i = confetti.length - 1; i >= 0; i--) {
      const p = confetti[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        confetti.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }

    // Camera follow clamped to map
    const targetCamX = px * TILE_SIZE;
    const targetCamY = py * TILE_SIZE;
    camX += (targetCamX - camX) * Math.min(1, dt * 8);
    camY += (targetCamY - camY) * Math.min(1, dt * 8);

    const mapW = map.width * TILE_SIZE;
    const mapH = map.height * TILE_SIZE;
    const halfViewW = viewW / (2 * zoom);
    const halfViewH = viewH / (2 * zoom);

    if (mapW <= halfViewW * 2) {
      camX = mapW / 2;
    } else {
      camX = Math.max(halfViewW - 48, Math.min(mapW - halfViewW + 48, camX));
    }
    if (mapH <= halfViewH * 2) {
      camY = mapH / 2;
    } else {
      camY = Math.max(halfViewH - 48, Math.min(mapH - halfViewH + 48, camY));
    }

    if (activeEmote && now > activeEmote.until) activeEmote = null;
    if (activeBubble && now > activeBubble.until) activeBubble = null;
    if (pathMarker && now > pathMarker.until) pathMarker = null;
  }

  function drawFocusAuraRing(cx: number, cy: number, now: number) {
    const pulse = Math.sin(now * 0.004) * 3;
    const radius = 38 + pulse;
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, radius);
    grad.addColorStop(0, 'rgba(245, 185, 66, 0.22)');
    grad.addColorStop(0.75, 'rgba(245, 185, 66, 0.10)');
    grad.addColorStop(1, 'rgba(245, 185, 66, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 185, 66, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  function render(now: number) {
    const epochNow = Date.now();
    ctx.fillStyle = '#060d0b';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(Math.round(viewW / 2), Math.round(viewH / 2));
    ctx.scale(zoom, zoom);
    ctx.translate(Math.round(-camX), Math.round(-camY));
    ctx.imageSmoothingEnabled = false;

    const mapW = map.width * TILE_SIZE;
    const mapH = map.height * TILE_SIZE;
    // Soft drop shadow so the building floats above the void
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(6, 10, mapW, mapH);
    if (floorBuffer) ctx.drawImage(floorBuffer, 0, 0);

    // Zone overlays
    for (const z of map.zones) {
      const zx = z.rect.x * TILE_SIZE;
      const zy = z.rect.y * TILE_SIZE;
      const zw = z.rect.w * TILE_SIZE;
      const zh = z.rect.h * TILE_SIZE;

      if (z.kind === 'private') {
        const isLocked = lockedZones.has(z.id);
        const rgb = isLocked ? '251, 113, 133' : '79, 209, 232';
        const inside = currentPrimaryZoneId === z.id;
        ctx.fillStyle = `rgba(${rgb}, ${inside ? 0.08 : 0.05})`;
        ctx.fillRect(zx, zy, zw, zh);
        // inner glow edge
        ctx.strokeStyle = `rgba(${rgb}, 0.16)`;
        ctx.lineWidth = 4;
        ctx.strokeRect(zx + 3, zy + 3, zw - 6, zh - 6);
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb}, 0.9)`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.lineDashOffset = -(now * 0.012) % 10;
        ctx.strokeRect(zx + 1, zy + 1, zw - 2, zh - 2);
        ctx.restore();
        drawZoneChip(
          zx + 6,
          zy + 6,
          z.name.toUpperCase() + (isLocked ? ' · TERKUNCI' : ' · PRIVAT'),
          isLocked ? '#fb7185' : '#4fd1e8',
        );
      } else if (z.kind === 'focus') {
        ctx.fillStyle = 'rgba(245, 185, 66, 0.06)';
        ctx.fillRect(zx, zy, zw, zh);
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 185, 66, 0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.strokeRect(zx + 0.5, zy + 0.5, zw - 1, zh - 1);
        ctx.restore();
        drawZoneChip(zx + 6, zy + 6, z.name.toUpperCase(), '#f5b942');
      } else if (z.kind === 'lounge') {
        const grad = ctx.createRadialGradient(
          zx + zw * 0.45,
          zy + zh * 0.55,
          12,
          zx + zw * 0.45,
          zy + zh * 0.55,
          zw * 0.65,
        );
        grad.addColorStop(0, 'rgba(255, 190, 90, 0.16)');
        grad.addColorStop(1, 'rgba(255, 190, 90, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(zx, zy, zw, zh);
        drawZoneChip(zx + zw - 8, zy + 6, z.name.toUpperCase(), '#fbd77f', 'right');
      } else if (z.kind === 'portal') {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
        ctx.fillStyle = `rgba(79, 209, 232, ${0.06 + pulse * 0.06})`;
        ctx.fillRect(zx, zy, zw, zh);
        drawZoneChip(zx + zw / 2, zy - 2, '▲ TANGGA LT. 2', '#7dd3fc', 'center');
      } else if (z.kind === 'area') {
        drawZoneChip(zx + 6, zy + 6, z.name.toUpperCase(), '#d1d5db');
      }
    }

    if (pathMarker) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
      ctx.strokeStyle = `rgba(245, 185, 66, ${0.45 + pulse * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        pathMarker.x * TILE_SIZE + 4,
        pathMarker.y * TILE_SIZE + 4,
        TILE_SIZE - 8,
        TILE_SIZE - 8,
      );
    }

    // Golden dashed proximity lines (Phase 3 LiveKit hook)
    for (const r of remotes.values()) {
      if (!r.connectedAudio) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 185, 66, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px * TILE_SIZE, py * TILE_SIZE);
      ctx.lineTo(r.x * TILE_SIZE, r.y * TILE_SIZE);
      ctx.stroke();
      ctx.restore();
    }

    // Co-Focus aura rings (local + remote peers!)
    if (focusActive) {
      drawFocusAuraRing(px * TILE_SIZE, py * TILE_SIZE, now);
    }
    for (const r of remotes.values()) {
      if (r.focusEndsAt && r.focusEndsAt > epochNow) {
        drawFocusAuraRing(r.x * TILE_SIZE, r.y * TILE_SIZE, now);
      }
    }

    // Y-sorted objects & avatars
    interface Drawable {
      sortY: number;
      draw: () => void;
    }
    const drawables: Drawable[] = [];

    for (const obj of map.objects) {
      const spec = OBJECT_CATALOG[obj.kind];
      if (spec.flat) continue;
      if (
        obj.kind === 'collectible' &&
        collectedIds.has(String(obj.props?.collectibleId ?? obj.id))
      ) {
        continue;
      }
      const sprite = getObjectSprite(atlas, obj.kind, obj.variant ?? 0, obj.facing ?? 'up');
      const bob = obj.kind === 'collectible' ? Math.sin(now * 0.005 + obj.x) * 2.5 : 0;
      drawables.push({
        sortY: (obj.y + (spec.sortYOffset ?? spec.h)) * TILE_SIZE,
        draw: () => {
          ctx.drawImage(sprite, obj.x * TILE_SIZE, obj.y * TILE_SIZE + bob);
        },
      });
    }

    const localFrame = Math.floor(walkCycle) % 4;
    drawables.push({
      sortY: py * TILE_SIZE + 8,
      draw: () => {
        drawPixelAvatar(
          ctx,
          localAvatar,
          px * TILE_SIZE - 16,
          py * TILE_SIZE - 22,
          facing,
          localFrame,
          sitting,
          1,
        );
        drawNameplate(
          ctx,
          px * TILE_SIZE,
          py * TILE_SIZE + 14,
          localName,
          localStatus,
          localCustomStatus,
          focusActive ? focusRemainingSec : null,
        );
      },
    });

    for (const r of remotes.values()) {
      const rFrame = Math.floor(r.walkCycle ?? 0) % 4;
      const rFocusSec =
        r.focusEndsAt && r.focusEndsAt > epochNow
          ? Math.ceil((r.focusEndsAt - epochNow) / 1000)
          : null;
      drawables.push({
        sortY: r.y * TILE_SIZE + 8,
        draw: () => {
          drawPixelAvatar(
            ctx,
            r.avatar,
            r.x * TILE_SIZE - 16,
            r.y * TILE_SIZE - 22,
            r.facing,
            rFrame,
            r.sitting,
            1,
          );
          drawNameplate(
            ctx,
            r.x * TILE_SIZE,
            r.y * TILE_SIZE + 14,
            r.name,
            r.status,
            r.customStatus,
            rFocusSec,
          );
          if (r.emote) {
            drawPixelEmoteBubble(
              ctx,
              r.x * TILE_SIZE,
              r.y * TILE_SIZE - 36 - Math.sin(now * 0.01) * 3,
              r.emote.kind,
            );
          } else if (r.bubble) {
            drawSpeechBubble(ctx, r.x * TILE_SIZE, r.y * TILE_SIZE - 34, r.bubble.text);
          }
        },
      });
    }

    drawables.sort((a, b) => a.sortY - b.sortY);
    for (const d of drawables) d.draw();

    // Local emote / speech bubble
    if (activeEmote) {
      drawPixelEmoteBubble(
        ctx,
        px * TILE_SIZE,
        py * TILE_SIZE - 36 - Math.sin(now * 0.01) * 3,
        activeEmote.kind,
      );
    }
    if (activeBubble) {
      const offsetY = activeEmote ? -62 : -34;
      drawSpeechBubble(ctx, px * TILE_SIZE, py * TILE_SIZE + offsetY, activeBubble.text);
    }

    for (const p of confetti) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // ── Living Lighting & Atmosphere pass ──────────────────────────────────
    const hour = new Date().getHours();
    const isNight = hour >= 18 || hour < 6;
    const beamAlpha = isNight ? 0.04 : 0.11;

    if (isNight) {
      ctx.fillStyle = 'rgba(12, 22, 40, 0.22)';
      ctx.fillRect(0, 0, mapW, mapH);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lampBoost = isNight ? 1.6 : 1;
    for (const l of lightSources) {
      const flicker = 1 + Math.sin(now * 0.003 + l.x) * 0.04;
      const g = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r * flicker);
      g.addColorStop(0, `rgba(${l.color}, ${Math.min(0.5, l.a * lampBoost)})`);
      g.addColorStop(1, `rgba(${l.color}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(l.x - l.r * 1.1, l.y - l.r * 1.1, l.r * 2.2, l.r * 2.2);
    }

    // Volumetric diagonal sunbeams from the top windows
    for (const x of windowCols) {
      const wx = x * TILE_SIZE;
      const wy = 2 * TILE_SIZE;
      const len = 170;
      const grad = ctx.createLinearGradient(wx, wy, wx - 50, wy + len);
      grad.addColorStop(0, `rgba(255, 226, 160, ${beamAlpha})`);
      grad.addColorStop(0.6, `rgba(255, 226, 160, ${beamAlpha * 0.45})`);
      grad.addColorStop(1, 'rgba(255, 226, 160, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(wx + 2, wy);
      ctx.lineTo(wx + TILE_SIZE - 2, wy);
      ctx.lineTo(wx + TILE_SIZE - 58, wy + len);
      ctx.lineTo(wx - 54, wy + len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Floating dust motes inside the sunbeams
    if (windowCols.length > 0 && !isNight) {
      for (const m of dustMotes) {
        const col = windowCols[Math.floor(m.x * windowCols.length) % windowCols.length];
        const t = (now * 0.00004 + m.y + m.seed * 0.01) % 1;
        const wx = col * TILE_SIZE + 16 - t * 50 + Math.sin(now * 0.0012 + m.seed) * 6;
        const wy = 2 * TILE_SIZE + t * 160;
        const a = Math.sin(t * Math.PI) * 0.55;
        ctx.fillStyle = `rgba(255, 240, 200, ${a})`;
        ctx.fillRect(Math.round(wx), Math.round(wy), 1, 1);
      }
    }

    // Rising steam from the espresso machine
    for (const obj of map.objects) {
      if (obj.kind !== 'coffee_machine') continue;
      for (let i = 0; i < 3; i++) {
        const t = ((now * 0.0006 + i / 3) % 1);
        const sx = obj.x * TILE_SIZE + 15 + Math.sin(now * 0.004 + i * 2) * 2;
        const sy = obj.y * TILE_SIZE + 8 - t * 16;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * (1 - t)})`;
        ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
      }
    }

    // Diegetic interaction prompt for the nearest chair / board / item
    if (!sitting) {
      const near = findNearbyChairOrInteractable(px, py);
      if (near) {
        const spec = OBJECT_CATALOG[near.kind];
        const ox = (near.x + spec.w / 2) * TILE_SIZE;
        const oy = near.y * TILE_SIZE;
        const bob = Math.sin(now * 0.006) * 1.5;
        const label =
          spec.interactable === 'whiteboard'
            ? 'Buka papan'
            : spec.interactable === 'bulletin'
              ? 'Baca'
              : spec.interactable === 'coffee'
                ? 'Seduh kopi'
                : spec.interactable === 'collectible'
                  ? 'Ambil'
                  : 'Duduk';
        // highlight ring
        ctx.save();
        ctx.strokeStyle = `rgba(245, 185, 66, ${0.55 + Math.sin(now * 0.008) * 0.25})`;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(near.x * TILE_SIZE + 1.5, oy + 1.5, spec.w * TILE_SIZE - 3, spec.h * TILE_SIZE - 3);
        ctx.restore();
        ctx.font = '700 8px "Plus Jakarta Sans", sans-serif';
        const lw = ctx.measureText(label).width;
        const w = lw + 24;
        const x0 = Math.round(ox - w / 2);
        const y0 = Math.round(oy - 16 + bob);
        ctx.fillStyle = 'rgba(9, 19, 16, 0.92)';
        ctx.beginPath();
        ctx.roundRect(x0, y0, w, 13, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 185, 66, 0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#f5b942';
        ctx.beginPath();
        ctx.roundRect(x0 + 2, y0 + 2, 11, 9, 2);
        ctx.fill();
        ctx.fillStyle = '#1a1206';
        ctx.fillText('E', x0 + 5, y0 + 9.5);
        ctx.fillStyle = '#f1f5f3';
        ctx.fillText(label, x0 + 17, y0 + 9.5);
      }
    }

    ctx.restore();

    // Screen-space cinematic vignette
    const vg = ctx.createRadialGradient(
      viewW / 2,
      viewH / 2,
      Math.min(viewW, viewH) * 0.38,
      viewW / 2,
      viewH / 2,
      Math.max(viewW, viewH) * 0.75,
    );
    vg.addColorStop(0, 'rgba(4, 10, 8, 0)');
    vg.addColorStop(1, 'rgba(4, 10, 8, 0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, viewW, viewH);

    const sp = worldToScreen(px * TILE_SIZE, py * TILE_SIZE);
    callbacks.onLocalScreenPos?.(sp.x, sp.y);
  }

  function drawZoneChip(
    x: number,
    y: number,
    text: string,
    accent: string,
    align: 'left' | 'right' | 'center' = 'left',
  ) {
    ctx.font = '700 7px "Plus Jakarta Sans", sans-serif';
    const tw = ctx.measureText(text).width;
    const w = Math.round(tw + 16);
    const h = 12;
    const x0 = Math.round(align === 'left' ? x : align === 'right' ? x - w : x - w / 2);
    const y0 = Math.round(y);
    ctx.fillStyle = 'rgba(8, 17, 14, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x0 + 6, y0 + h / 2, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(241, 245, 243, 0.88)';
    ctx.fillText(text, x0 + 11, y0 + 8.5);
  }

  function drawNameplate(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    name: string,
    status: PresenceStatus,
    customStatus?: string,
    focusSec?: number | null,
  ) {
    c.font = '600 9px "Plus Jakarta Sans", sans-serif';
    const textW = c.measureText(name).width;
    const padX = 7;
    const pillW = textW + padX * 2 + 8;
    const pillH = 15;
    const x0 = Math.round(cx - pillW / 2);
    const y0 = Math.round(cy);

    c.fillStyle = 'rgba(9, 19, 16, 0.86)';
    c.beginPath();
    c.roundRect(x0, y0, pillW, pillH, 6);
    c.fill();
    c.strokeStyle = 'rgba(52, 211, 153, 0.28)';
    c.lineWidth = 1;
    c.stroke();

    const dotCol =
      status === 'available'
        ? '#34d399'
        : status === 'focus'
          ? '#f5b942'
          : status === 'busy'
            ? '#fb7185'
            : '#94a3b8';
    c.fillStyle = dotCol;
    c.beginPath();
    c.arc(x0 + 7, y0 + pillH / 2, 2.5, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#f1f5f3';
    c.fillText(name, x0 + 13, y0 + 10.5);

    if (focusSec != null && focusSec > 0) {
      const m = String(Math.floor(focusSec / 60)).padStart(2, '0');
      const s = String(focusSec % 60).padStart(2, '0');
      const label = `${m}:${s}`;
      const lw = c.measureText(label).width + 10;
      c.fillStyle = 'rgba(245, 185, 66, 0.92)';
      c.beginPath();
      c.roundRect(Math.round(cx - lw / 2), y0 - 46, lw, 13, 5);
      c.fill();
      c.fillStyle = '#091310';
      c.font = '700 8px "Plus Jakarta Sans", sans-serif';
      c.fillText(label, Math.round(cx - lw / 2) + 5, y0 - 36.5);
    } else if (customStatus) {
      c.font = '600 8px "Plus Jakarta Sans", sans-serif';
      const cw = c.measureText(customStatus).width + 10;
      c.fillStyle = 'rgba(16, 31, 26, 0.92)';
      c.beginPath();
      c.roundRect(Math.round(cx - cw / 2), y0 + pillH + 2, cw, 13, 4);
      c.fill();
      c.fillStyle = '#fbd77f';
      c.fillText(customStatus, Math.round(cx - cw / 2) + 5, y0 + pillH + 11);
    }
  }

  function drawSpeechBubble(c: CanvasRenderingContext2D, cx: number, cy: number, text: string) {
    c.font = '600 9px "Plus Jakarta Sans", sans-serif';
    const w = Math.min(170, c.measureText(text).width + 16);
    const h = 18;
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h - 4);
    // shadow
    c.fillStyle = 'rgba(0, 0, 0, 0.25)';
    c.beginPath();
    c.roundRect(x0 + 1, y0 + 2, w, h, 7);
    c.fill();
    c.fillStyle = '#fbfaf6';
    c.strokeStyle = '#1c1410';
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(x0 + 0.5, y0 + 0.5, w, h, 7);
    c.fill();
    c.stroke();
    // tail
    c.beginPath();
    c.moveTo(cx - 4, y0 + h);
    c.lineTo(cx, y0 + h + 5);
    c.lineTo(cx + 4, y0 + h);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(cx - 4, y0 + h + 0.5);
    c.lineTo(cx, y0 + h + 5);
    c.lineTo(cx + 4, y0 + h + 0.5);
    c.stroke();
    c.fillStyle = '#16201c';
    c.fillText(text, x0 + 8, y0 + 12.5, w - 16);
  }

  function drawPixelEmoteBubble(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    kind: EmoteKind,
  ) {
    const x0 = Math.round(cx - 14);
    const y0 = Math.round(cy - 24);
    c.fillStyle = 'rgba(11, 22, 19, 0.94)';
    c.beginPath();
    c.roundRect(x0, y0, 28, 24, 8);
    c.fill();
    c.strokeStyle = '#f5b942';
    c.lineWidth = 1.5;
    c.stroke();

    if (kind === 'wave') {
      c.fillStyle = '#f5c28b';
      c.fillRect(x0 + 10, y0 + 6, 8, 10);
      c.fillRect(x0 + 8, y0 + 9, 2, 5);
      c.fillRect(x0 + 18, y0 + 8, 2, 5);
    } else if (kind === 'coffee') {
      c.fillStyle = '#f8fafc';
      c.fillRect(x0 + 8, y0 + 9, 10, 9);
      c.fillRect(x0 + 18, y0 + 11, 3, 5);
      c.fillStyle = '#7c4a26';
      c.fillRect(x0 + 10, y0 + 10, 6, 3);
      c.fillStyle = '#fbd77f';
      c.fillRect(x0 + 11, y0 + 5, 2, 3);
      c.fillRect(x0 + 15, y0 + 4, 2, 4);
    } else if (kind === 'sparkle') {
      c.fillStyle = '#f5b942';
      c.fillRect(x0 + 13, y0 + 5, 2, 14);
      c.fillRect(x0 + 7, y0 + 11, 14, 2);
      c.fillStyle = '#fef08a';
      c.fillRect(x0 + 12, y0 + 10, 4, 4);
    } else {
      c.fillStyle = '#fb7185';
      c.fillRect(x0 + 9, y0 + 12, 10, 7);
      c.fillStyle = '#f5b942';
      c.fillRect(x0 + 8, y0 + 6, 3, 3);
      c.fillStyle = '#34d399';
      c.fillRect(x0 + 17, y0 + 5, 3, 3);
      c.fillStyle = '#4fd1e8';
      c.fillRect(x0 + 13, y0 + 7, 3, 3);
    }
  }

  rebuildStaticBuffers();
  spawnAtDefault();
  resize();
  evaluateZones();

  window.addEventListener('resize', resize);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);

  let rafId = 0;
  let lastTs = performance.now();
  let destroyed = false;

  function loop(now: number) {
    if (destroyed) return;
    if (!document.hidden) {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      update(dt, now);
      render(now);
    }
    lastTs = now;
    rafId = requestAnimationFrame(loop);
  }
  rafId = requestAnimationFrame(loop);

  return {
    setMap(next) {
      map = next;
      rebuildStaticBuffers();
      spawnAtDefault();
      evaluateZones();
    },
    setLocalIdentity(info) {
      localName = info.name;
      localAvatar = { ...info.avatar };
      if (info.status) localStatus = info.status;
      if (info.customStatus !== undefined) localCustomStatus = info.customStatus;
    },
    setFocusAura(active, remainingSec = 0) {
      focusActive = active;
      focusRemainingSec = remainingSec;
    },
    setRoomLocked(zoneId, locked) {
      if (locked) lockedZones.add(zoneId);
      else lockedZones.delete(zoneId);
    },
    setLockedZones(lockedMap) {
      lockedZones.clear();
      for (const [id, val] of Object.entries(lockedMap)) {
        if (val) lockedZones.add(id);
      }
    },
    setAllowedLockedZones(zoneIds) {
      allowedLockedZones.clear();
      for (const id of zoneIds) allowedLockedZones.add(id);
    },
    showEmote(kind) {
      activeEmote = { kind, until: performance.now() + 2600 };
      if (kind === 'celebrate') {
        spawnConfetti(px * TILE_SIZE, py * TILE_SIZE - 16, 42);
      }
    },
    showBubble(text, durationMs = 4000) {
      activeBubble = { text, until: performance.now() + durationMs };
    },
    showRemoteEmote(id, kind) {
      const r = remotes.get(id);
      if (!r) return;
      r.emote = { kind, until: performance.now() + 2600 };
      if (kind === 'celebrate') {
        spawnConfetti(r.x * TILE_SIZE, r.y * TILE_SIZE - 16, 36);
      }
    },
    showRemoteBubble(id, text, durationMs = 4000) {
      const r = remotes.get(id);
      if (!r) return;
      r.bubble = { text, until: performance.now() + durationMs };
    },
    walkToTile(tx, ty) {
      const blockedZone = lockedZoneBlockingTile(tx, ty);
      if (blockedZone) {
        callbacks.onLockedZoneBump?.(blockedZone);
        return false;
      }
      const path = findPath(
        map.width,
        map.height,
        isTileBlocked,
        { x: Math.floor(px), y: Math.floor(py) },
        { x: tx, y: ty },
      );
      if (path.length === 0) return false;
      sitting = false;
      activePath = path;
      pathMarker = {
        x: path[path.length - 1].x,
        y: path[path.length - 1].y,
        until: performance.now() + 1000,
      };
      return true;
    },
    walkToZone(zoneId) {
      const z = map.zones.find((item) => item.id === zoneId);
      if (!z) return false;
      const cx = Math.floor(z.rect.x + z.rect.w / 2);
      const cy = Math.floor(z.rect.y + z.rect.h / 2);
      return this.walkToTile(cx, cy);
    },
    setZoom(next) {
      zoom = Math.max(0.75, Math.min(3, next));
      callbacks.onZoomChange?.(zoom);
    },
    getZoom() {
      return zoom;
    },
    getLocalPos() {
      return { x: px, y: py, facing, sitting, zoneId: currentPrimaryZoneId };
    },
    getLocalScreenPos() {
      return worldToScreen(px * TILE_SIZE, py * TILE_SIZE);
    },
    upsertRemote(remote) {
      const prev = remotes.get(remote.id);
      if (!prev) {
        remotes.set(remote.id, {
          ...remote,
          targetX: remote.x,
          targetY: remote.y,
          walkCycle: 0,
        });
      } else {
        remotes.set(remote.id, {
          ...prev,
          ...remote,
          x: prev.x,
          y: prev.y,
          targetX: remote.x,
          targetY: remote.y,
          emote: prev.emote,
          bubble: prev.bubble,
        });
      }
    },
    setConnectedAudioPeers(actorIds) {
      for (const r of remotes.values()) {
        r.connectedAudio = actorIds.has(r.id);
      }
    },
    removeRemote(id) {
      remotes.delete(id);
    },
    clearRemotes() {
      remotes.clear();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onPointerDown);
    },
  };
}

/**
 * Office map format (stored as JSON per floor in `floors.map_data_json`).
 * Coordinates are in tiles. 1 tile = TILE_SIZE px at zoom 1.
 */

export const TILE_SIZE = 32;

/** Ground materials painted per tile. */
export type FloorMaterial =
  | 'void'
  | 'wood'
  | 'wood_dark'
  | 'cobble'
  | 'tile_grey'
  | 'carpet_teal'
  | 'carpet_amber'
  | 'grass';

/** Wall style per tile (`none` = walkable unless blocked by an object). */
export type WallKind = 'none' | 'wall_wood' | 'wall_plaster' | 'window' | 'glass';

/**
 * Furniture / object catalog key. The web engine owns the sprite + footprint definitions
 * for every key (see apps/web/src/engine/catalog.ts).
 */
export type ObjectKind =
  | 'desk_pc'
  | 'chair'
  | 'meeting_table'
  | 'sofa'
  | 'coffee_table'
  | 'plant_small'
  | 'plant_tall'
  | 'whiteboard'
  | 'printer'
  | 'locker'
  | 'bookshelf'
  | 'bulletin_board'
  | 'trash_bin'
  | 'floor_lamp'
  | 'coffee_machine'
  | 'stairs'
  | 'spawn_rug'
  | 'reception_desk'
  | 'collectible';

export type Facing = 'down' | 'up' | 'left' | 'right';

export interface MapObject {
  id: string;
  kind: ObjectKind;
  x: number;
  y: number;
  /** Visual / sitting orientation (chairs face their desk). */
  facing?: Facing;
  /** Optional palette variant (e.g. chair colour index). */
  variant?: number;
  /** Free-form props, e.g. collectible id, whiteboard id, bulletin text. */
  props?: Record<string, string | number | boolean>;
}

export type ZoneKind =
  /** Audio/video isolated meeting room (Gather "Private Area"). */
  | 'private'
  /** Co-Focus pod: Pomodoro aura + quiet radius. */
  | 'focus'
  /** Casual lounge with ambient lighting & lo-fi audio. */
  | 'lounge'
  /** Claimable personal desk area. */
  | 'desk'
  /** Broadcast to whole floor when standing on it. */
  | 'spotlight'
  /** Teleport to another floor / map. */
  | 'portal'
  /** Where users appear on join. */
  | 'spawn'
  /** Named open area (labels only, proximity audio). */
  | 'area';

export interface ZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapZone {
  id: string;
  kind: ZoneKind;
  name: string;
  rect: ZoneRect;
  /** private zones: max occupancy (null = unlimited). */
  capacity?: number | null;
  /** private zones: members may lock the room. */
  lockable?: boolean;
  /** portal: target floor index + spawn zone id on that floor. */
  target?: { floorIndex: number; zoneId?: string; label?: string };
}

export interface MapData {
  version: 1;
  width: number;
  height: number;
  /** Row-major, length = width * height. */
  floor: FloorMaterial[];
  /** Row-major, length = width * height. */
  walls: WallKind[];
  objects: MapObject[];
  zones: MapZone[];
}

export function tileIndex(map: Pick<MapData, 'width'>, x: number, y: number): number {
  return y * map.width + x;
}

export function inBounds(map: Pick<MapData, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function pointInZone(zone: MapZone, x: number, y: number): boolean {
  const r = zone.rect;
  return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
}

/** Most specific zone first: private > focus > spotlight > portal > desk > lounge > spawn > area. */
const ZONE_PRIORITY: ZoneKind[] = ['private', 'focus', 'spotlight', 'portal', 'desk', 'lounge', 'spawn', 'area'];

export function zonesAt(map: MapData, x: number, y: number): MapZone[] {
  return map.zones
    .filter((z) => pointInZone(z, x, y))
    .sort((a, b) => ZONE_PRIORITY.indexOf(a.kind) - ZONE_PRIORITY.indexOf(b.kind));
}

export function countPrivateZones(map: MapData): number {
  return map.zones.filter((z) => z.kind === 'private').length;
}

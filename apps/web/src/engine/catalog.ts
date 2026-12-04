import type { Facing, ObjectKind } from '@playworks/shared';

export interface ObjectSpec {
  /** Width & height of sprite in tiles. */
  w: number;
  h: number;
  /** Tiles relative to (obj.x, obj.y) that block movement. */
  solid: Array<[number, number]>;
  /** Whether an avatar can sit on (obj.x, obj.y). */
  sittable?: boolean;
  /** Default facing when sitting if obj.facing is omitted. */
  defaultSitFacing?: Facing;
  /** Whether the object lies flat on the floor (drawn before Y-sorted sprites). */
  flat?: boolean;
  /** Whether the object can be interacted with (E / click). */
  interactable?: 'whiteboard' | 'bulletin' | 'collectible' | 'coffee';
  /** Y-sort offset in tiles from obj.y. */
  sortYOffset?: number;
}

export const OBJECT_CATALOG: Record<ObjectKind, ObjectSpec> = {
  desk_pc: { w: 1, h: 1, solid: [[0, 0]], sortYOffset: 0.85 },
  chair: { w: 1, h: 1, solid: [], sittable: true, defaultSitFacing: 'up', sortYOffset: 0.4 },
  meeting_table: {
    w: 3,
    h: 2,
    solid: [
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    sortYOffset: 1.5,
  },
  sofa: {
    w: 2,
    h: 1,
    solid: [
      [0, 0],
      [1, 0],
    ],
    sittable: true,
    defaultSitFacing: 'down',
    sortYOffset: 0.75,
  },
  coffee_table: {
    w: 2,
    h: 1,
    solid: [
      [0, 0],
      [1, 0],
    ],
    sortYOffset: 0.7,
  },
  plant_small: { w: 1, h: 1, solid: [[0, 0]], sortYOffset: 0.8 },
  plant_tall: { w: 1, h: 2, solid: [[0, 1]], sortYOffset: 1.75 },
  whiteboard: { w: 1, h: 2, solid: [[0, 1]], interactable: 'whiteboard', sortYOffset: 1.8 },
  printer: {
    w: 2,
    h: 2,
    solid: [
      [0, 1],
      [1, 1],
    ],
    sortYOffset: 1.7,
  },
  locker: { w: 1, h: 2, solid: [[0, 1]], sortYOffset: 1.8 },
  bookshelf: {
    w: 2,
    h: 2,
    solid: [
      [0, 1],
      [1, 1],
    ],
    sortYOffset: 1.8,
  },
  bulletin_board: { w: 2, h: 1, solid: [], interactable: 'bulletin', sortYOffset: 0.3 },
  trash_bin: { w: 1, h: 1, solid: [[0, 0]], sortYOffset: 0.6 },
  floor_lamp: { w: 1, h: 2, solid: [[0, 1]], sortYOffset: 1.85 },
  coffee_machine: { w: 1, h: 1, solid: [[0, 0]], interactable: 'coffee', sortYOffset: 0.8 },
  stairs: { w: 3, h: 2, solid: [], flat: true },
  spawn_rug: { w: 2, h: 2, solid: [], flat: true },
  reception_desk: {
    w: 4,
    h: 1,
    solid: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ],
    sortYOffset: 0.85,
  },
  collectible: { w: 1, h: 1, solid: [], interactable: 'collectible', sortYOffset: 0.5 },
};

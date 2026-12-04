import type { MapData } from './map';

/**
 * Default "Basic Layout" office used when a workspace / floor is created.
 * STUB — the engine owner replaces this with the full reference-inspired layout
 * (Engineering Pods, Ruang Sprint Alpha private zone, Breakout Lounge, Copy/Utility,
 * cobblestone corridor, spawn rug, stairs portal to Lt. 2).
 */
export function createBasicLayout(): MapData {
  const width = 40;
  const height = 26;
  const n = width * height;
  return {
    version: 1,
    width,
    height,
    floor: Array.from({ length: n }, () => 'wood'),
    walls: Array.from({ length: n }, (_, i) => {
      const x = i % width;
      const y = Math.floor(i / width);
      return x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 'wall_wood' : 'none';
    }),
    objects: [],
    zones: [{ id: 'spawn', kind: 'spawn', name: 'Pintu Masuk', rect: { x: 19, y: 22, w: 2, h: 2 } }],
  };
}

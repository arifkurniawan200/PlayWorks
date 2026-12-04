import {
  tileIndex,
  type FloorMaterial,
  type MapData,
  type MapObject,
  type MapZone,
  type WallKind,
} from '@playworks/shared';

/**
 * Deterministic 44×28 "Basic Layout" virtual office template inspired by the approved
 * PlayWorks Redesign 1:
 *  - Top-left: Engineering & Product Pods + Co-Focus Pomodoro Pod
 *  - Top-right: Ruang Sprint Alpha (Private Audio Zone, lockable, capacity 12)
 *  - Bottom-left: Breakout Lounge (ambient glow, sofas, coffee machine)
 *  - Bottom-right: Copy & Utility (grey tile floor, printers, lockers)
 *  - Center: Cobblestone corridor, red-gold Spawn Rug, Reception & Stairs to Lt. 2
 */
export function createBasicLayout(): MapData {
  const width = 44;
  const height = 28;
  const floor: FloorMaterial[] = Array.from({ length: width * height }, () => 'wood');
  const walls: WallKind[] = Array.from({ length: width * height }, () => 'none');
  const objects: MapObject[] = [];
  const zones: MapZone[] = [];

  const paintFloor = (x0: number, y0: number, w: number, h: number, mat: FloorMaterial) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x >= 0 && y >= 0 && x < width && y < height) {
          floor[tileIndex({ width }, x, y)] = mat;
        }
      }
    }
  };

  const setWall = (x: number, y: number, kind: WallKind) => {
    if (x >= 0 && y >= 0 && x < width && y < height) {
      walls[tileIndex({ width }, x, y)] = kind;
    }
  };

  let objSeq = 1;
  const addObj = (
    kind: MapObject['kind'],
    x: number,
    y: number,
    opts?: Pick<MapObject, 'facing' | 'variant' | 'props'>,
  ) => {
    objects.push({ id: `obj_${objSeq++}`, kind, x, y, ...opts });
  };

  // 1. Floor regions
  // Central cobblestone corridor
  paintFloor(20, 3, 4, 24, 'cobble');
  // Reception top apron
  paintFloor(17, 3, 10, 2, 'cobble');
  // Engineering & Product Pods subtle dark wood mat
  paintFloor(3, 5, 15, 11, 'wood_dark');
  // Ruang Sprint Alpha subtle teal-tinted meeting carpet
  paintFloor(26, 6, 15, 10, 'carpet_teal');
  // Breakout Lounge warm amber floor zone
  paintFloor(3, 18, 15, 8, 'carpet_amber');
  // Copy & Utility grey ceramic floor
  paintFloor(26, 18, 16, 8, 'tile_grey');

  // 2. Perimeter walls & top sunlit windows
  for (let x = 0; x < width; x++) {
    setWall(x, 0, 'wall_plaster');
    setWall(x, 1, 'wall_wood');
    setWall(x, height - 1, 'wall_wood');
  }
  for (let y = 0; y < height; y++) {
    setWall(0, y, 'wall_wood');
    setWall(width - 1, y, 'wall_wood');
  }
  // Entrance doorway gap at bottom center
  setWall(21, height - 1, 'none');
  setWall(22, height - 1, 'none');

  // Top windows (cast sunlit diagonal beams in the renderer!)
  for (const wx of [7, 8, 9, 13, 14, 30, 31, 32, 37, 38]) {
    setWall(wx, 0, 'window');
    setWall(wx, 1, 'window');
  }

  // Top wall decor
  addObj('bookshelf', 3, 2);
  addObj('bookshelf', 39, 2);
  addObj('bulletin_board', 16, 2, {
    props: { title: 'Papan Pengumuman', message: 'Selamat datang di PlayWorks! Tekan Space untuk emote & F untuk mode Fokus 25m.' },
  });
  addObj('plant_small', 6, 2);
  addObj('plant_small', 19, 3);
  addObj('plant_small', 24, 3);
  addObj('plant_small', 35, 2);

  // Reception desk + Stairs to Lt. 2
  addObj('reception_desk', 20, 3);
  addObj('stairs', 26, 2);

  // Bottom entrance Spawn Rug + plants
  addObj('spawn_rug', 21, 25);
  addObj('plant_tall', 19, 25);
  addObj('plant_tall', 24, 25);

  // 3. Engineering & Product Pods (4 neat clusters = 16 workstation seats)
  const podOrigins = [
    { ox: 4, oy: 6 },
    { ox: 12, oy: 6 },
    { ox: 4, oy: 11 },
    { ox: 12, oy: 11 },
  ];
  for (let p = 0; p < podOrigins.length; p++) {
    const { ox, oy } = podOrigins[p];
    for (let i = 0; i < 4; i++) {
      addObj('desk_pc', ox + i, oy, { variant: (p + i) % 3 });
      addObj('chair', ox + i, oy + 1, { facing: 'up', variant: (i + p) % 4 });
    }
    addObj('trash_bin', ox + 4, oy + 1);
  }
  // Corridor whiteboard near pods
  addObj('whiteboard', 19, 10, { facing: 'left', props: { boardId: 'board_pods' } });

  // 4. Ruang Sprint Alpha (Private Meeting Zone — top right)
  addObj('whiteboard', 25, 9, { facing: 'right', props: { boardId: 'board_sprint' } });
  // Two collaborative meeting tables with chairs
  addObj('meeting_table', 29, 9);
  addObj('chair', 29, 8, { facing: 'down', variant: 1 });
  addObj('chair', 30, 8, { facing: 'down', variant: 2 });
  addObj('chair', 31, 8, { facing: 'down', variant: 0 });
  addObj('chair', 29, 11, { facing: 'up', variant: 2 });
  addObj('chair', 30, 11, { facing: 'up', variant: 1 });
  addObj('chair', 31, 11, { facing: 'up', variant: 3 });

  addObj('meeting_table', 36, 9);
  addObj('chair', 36, 8, { facing: 'down', variant: 0 });
  addObj('chair', 37, 8, { facing: 'down', variant: 1 });
  addObj('chair', 38, 8, { facing: 'down', variant: 2 });
  addObj('chair', 36, 11, { facing: 'up', variant: 3 });
  addObj('chair', 37, 11, { facing: 'up', variant: 0 });
  addObj('chair', 38, 11, { facing: 'up', variant: 1 });

  addObj('plant_tall', 40, 14);

  // 5. Breakout Lounge (bottom left)
  addObj('plant_tall', 3, 19);
  addObj('floor_lamp', 2, 23);
  addObj('sofa', 7, 19, { variant: 0 });
  addObj('coffee_table', 7, 21);
  addObj('chair', 6, 23, { facing: 'up', variant: 3 });
  addObj('chair', 9, 23, { facing: 'up', variant: 2 });

  addObj('sofa', 13, 19, { variant: 1 });
  addObj('coffee_table', 13, 21);
  addObj('chair', 12, 23, { facing: 'up', variant: 3 });
  addObj('chair', 15, 23, { facing: 'up', variant: 2 });

  addObj('coffee_machine', 17, 21);

  // 6. Copy & Utility Area (bottom right)
  for (let i = 0; i < 4; i++) {
    addObj('locker', 28 + i, 19);
  }
  addObj('printer', 36, 19);
  addObj('printer', 39, 19);

  addObj('coffee_table', 29, 23);
  addObj('chair', 28, 23, { facing: 'right', variant: 3 });
  addObj('chair', 31, 23, { facing: 'left', variant: 1 });

  addObj('coffee_table', 36, 23);
  addObj('chair', 35, 23, { facing: 'right', variant: 2 });
  addObj('chair', 38, 23, { facing: 'left', variant: 1 });

  // 7. Hidden Collectibles (Gamification)
  addObj('collectible', 4, 24, { props: { collectibleId: 'c_mug', label: 'Kopi Pagi Legendaris' } });
  addObj('collectible', 40, 7, { props: { collectibleId: 'c_trophy', label: 'Trofi Deploy Zero-Bug' } });
  addObj('collectible', 40, 24, { props: { collectibleId: 'c_floppy', label: 'Disket Retro 1998' } });
  addObj('collectible', 18, 4, { props: { collectibleId: 'c_badge', label: 'Lencana Pionir PlayWorks' } });

  // 8. Zones (<= 2 private zones for Starter plan compatibility)
  zones.push(
    {
      id: 'zone_sprint_alpha',
      kind: 'private',
      name: 'Ruang Sprint Alpha',
      rect: { x: 26, y: 6, w: 15, h: 10 },
      capacity: 12,
      lockable: true,
    },
    {
      id: 'zone_cofocus_pod',
      kind: 'focus',
      name: 'Co-Focus Pods',
      rect: { x: 3, y: 10, w: 9, h: 5 },
    },
    {
      id: 'zone_eng_pods',
      kind: 'area',
      name: 'Engineering & Product Pods',
      rect: { x: 3, y: 5, w: 15, h: 11 },
    },
    {
      id: 'zone_lounge',
      kind: 'lounge',
      name: 'Breakout Lounge',
      rect: { x: 2, y: 18, w: 16, h: 8 },
    },
    {
      id: 'zone_utility',
      kind: 'area',
      name: 'Copy & Utility',
      rect: { x: 26, y: 18, w: 16, h: 8 },
    },
    {
      id: 'zone_stairs_lt2',
      kind: 'portal',
      name: 'Tangga Lt. 2',
      rect: { x: 26, y: 2, w: 3, h: 3 },
      target: { floorIndex: 1, label: 'Naik ke Lt. 2' },
    },
    {
      id: 'zone_spawn',
      kind: 'spawn',
      name: 'Pintu Masuk',
      rect: { x: 21, y: 24, w: 2, h: 2 },
    },
  );

  return {
    version: 1,
    width,
    height,
    floor,
    walls,
    objects,
    zones,
  };
}

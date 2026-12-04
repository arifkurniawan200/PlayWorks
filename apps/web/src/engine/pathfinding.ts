/**
 * Lightweight A* tile pathfinder with binary min-heap (zero deps).
 */

export interface TilePoint {
  x: number;
  y: number;
}

interface HeapNode {
  idx: number;
  f: number;
}

class MinHeap {
  private data: HeapNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(node: HeapNode): void {
    this.data.push(node);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      const tmp = this.data[p];
      this.data[p] = this.data[i];
      this.data[i] = tmp;
      i = p;
    }
  }

  pop(): HeapNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && this.data[l].f < this.data[best].f) best = l;
        if (r < n && this.data[r].f < this.data[best].f) best = r;
        if (best === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[best];
        this.data[best] = tmp;
        i = best;
      }
    }
    return top;
  }
}

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function findPath(
  width: number,
  height: number,
  isBlocked: (x: number, y: number) => boolean,
  start: TilePoint,
  goal: TilePoint,
  maxNodes = 2400,
): TilePoint[] {
  const sx = Math.round(start.x);
  const sy = Math.round(start.y);
  let gx = Math.round(goal.x);
  let gy = Math.round(goal.y);

  if (sx === gx && sy === gy) return [];
  if (gx < 0 || gy < 0 || gx >= width || gy >= height) return [];

  // If the clicked tile is blocked, snap to nearest walkable neighbor
  if (isBlocked(gx, gy)) {
    let bestNeighbor: TilePoint | null = null;
    let bestDist = Infinity;
    for (const [dx, dy] of DIRS) {
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && !isBlocked(nx, ny)) {
        const d = Math.abs(nx - sx) + Math.abs(ny - sy);
        if (d < bestDist) {
          bestDist = d;
          bestNeighbor = { x: nx, y: ny };
        }
      }
    }
    if (!bestNeighbor) return [];
    gx = bestNeighbor.x;
    gy = bestNeighbor.y;
    if (sx === gx && sy === gy) return [];
  }

  const total = width * height;
  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);

  const startIdx = sy * width + sx;
  const goalIdx = gy * width + gx;
  gScore[startIdx] = 0;

  const open = new MinHeap();
  open.push({ idx: startIdx, f: Math.abs(gx - sx) + Math.abs(gy - sy) });

  let visited = 0;
  while (open.size > 0 && visited < maxNodes) {
    const cur = open.pop()!;
    if (closed[cur.idx]) continue;
    closed[cur.idx] = 1;
    visited += 1;

    if (cur.idx === goalIdx) {
      const path: TilePoint[] = [];
      let trace = goalIdx;
      while (trace !== startIdx && trace !== -1) {
        path.push({ x: trace % width, y: Math.floor(trace / width) });
        trace = cameFrom[trace];
      }
      path.reverse();
      return path;
    }

    const cx = cur.idx % width;
    const cy = Math.floor(cur.idx / width);
    const nextG = gScore[cur.idx] + 1;

    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (isBlocked(nx, ny)) continue;
      const nIdx = ny * width + nx;
      if (closed[nIdx]) continue;
      if (nextG < gScore[nIdx]) {
        gScore[nIdx] = nextG;
        cameFrom[nIdx] = cur.idx;
        const h = Math.abs(gx - nx) + Math.abs(gy - ny);
        open.push({ idx: nIdx, f: nextG + h });
      }
    }
  }

  return [];
}

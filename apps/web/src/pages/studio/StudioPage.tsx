import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  MAPMAKER_ROLES,
  PLANS,
  TILE_SIZE,
  countPrivateZones,
  createBasicLayout,
  inBounds,
  tileIndex,
  type FloorDTO,
  type FloorMaterial,
  type MapData,
  type MapZone,
  type ObjectKind,
  type WallKind,
  type WorkspaceDetailDTO,
  type ZoneKind,
} from '@playworks/shared';
import { api, ApiClientError } from '../../lib/api';
import { useAuthStore } from '../../lib/auth';
import { getAtlas, getObjectSprite, paintMapBase } from '../../engine/assets';
import { OBJECT_CATALOG } from '../../engine/catalog';
import { BrandMark, ToggleSwitch } from '../../components/ui/Primitives';
import {
  IconCompass,
  IconLayers,
  IconLock,
  IconSofa,
  IconTrash,
  IconTrophy,
} from '../../components/ui/Icons';

type StudioMode = 'architecture' | 'furniture' | 'zones' | 'gamification';

const FLOOR_BRUSHES: Array<{ mat: FloorMaterial; label: string; swatch: string }> = [
  { mat: 'wood', label: 'Kayu Hangat', swatch: '#b97e45' },
  { mat: 'wood_dark', label: 'Kayu Gelap', swatch: '#9c693a' },
  { mat: 'cobble', label: 'Jalan Batu', swatch: '#85939d' },
  { mat: 'tile_grey', label: 'Keramik Abu', swatch: '#97a6a8' },
  { mat: 'carpet_teal', label: 'Karpet Privat', swatch: '#5f8b8e' },
  { mat: 'carpet_amber', label: 'Karpet Emas', swatch: '#d9a441' },
  { mat: 'grass', label: 'Taman Hijau', swatch: '#4d8a55' },
];

const WALL_BRUSHES: Array<{ kind: WallKind; label: string; swatch: string }> = [
  { kind: 'wall_wood', label: 'Dinding Kayu', swatch: '#5a3a25' },
  { kind: 'wall_plaster', label: 'Dinding Atas', swatch: '#e8d8b8' },
  { kind: 'window', label: 'Jendela Cahaya', swatch: '#9cd0eb' },
  { kind: 'glass', label: 'Partisi Kaca', swatch: '#4fd1e8' },
  { kind: 'none', label: 'Hapus Dinding', swatch: '#1f3a31' },
];

const FURNITURE_ITEMS: Array<{ kind: ObjectKind; label: string }> = [
  { kind: 'desk_pc', label: 'Meja Komputer' },
  { kind: 'chair', label: 'Kursi' },
  { kind: 'meeting_table', label: 'Meja Rapat' },
  { kind: 'sofa', label: 'Sofa Lounge' },
  { kind: 'coffee_table', label: 'Meja Kopi' },
  { kind: 'whiteboard', label: 'Whiteboard' },
  { kind: 'printer', label: 'Printer' },
  { kind: 'locker', label: 'Loker' },
  { kind: 'bookshelf', label: 'Rak Buku' },
  { kind: 'coffee_machine', label: 'Mesin Kopi' },
  { kind: 'floor_lamp', label: 'Lampu Lantai' },
  { kind: 'plant_tall', label: 'Tanaman Besar' },
  { kind: 'plant_small', label: 'Tanaman Kecil' },
  { kind: 'bulletin_board', label: 'Papan Info' },
  { kind: 'trash_bin', label: 'Tempat Sampah' },
];

const ZONE_BRUSHES: Array<{ kind: ZoneKind; label: string; color: string; desc: string }> = [
  { kind: 'private', label: 'Zona Privat', color: '#4fd1e8', desc: 'Suara terisolasi & bisa dikunci' },
  { kind: 'focus', label: 'Co-Focus Pod', color: '#f5b942', desc: 'Zona Pomodoro & kerja tenang' },
  { kind: 'lounge', label: 'Breakout Lounge', color: '#34d399', desc: 'Cahaya hangat & diskusi santai' },
  { kind: 'spotlight', label: 'Spotlight Stage', color: '#fb7185', desc: 'Siaran suara ke seluruh lantai' },
  { kind: 'portal', label: 'Portal Tangga', color: '#a78bfa', desc: 'Pindah lantai' },
];

function cloneMap(m: MapData): MapData {
  return {
    ...m,
    floor: [...m.floor],
    walls: [...m.walls],
    objects: m.objects.map((o) => ({ ...o, props: o.props ? { ...o.props } : undefined })),
    zones: m.zones.map((z) => ({
      ...z,
      rect: { ...z.rect },
      target: z.target ? { ...z.target } : undefined,
    })),
  };
}

function ObjectThumb({ kind }: { kind: ObjectKind }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const sprite = getObjectSprite(getAtlas(), kind, 0, 'up');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = false;
    const s = Math.min((c.width - 8) / sprite.width, (c.height - 8) / sprite.height);
    const dw = sprite.width * s;
    const dh = sprite.height * s;
    ctx.drawImage(sprite, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  }, [kind]);

  return <canvas ref={ref} width={44} height={44} className="pixelated mx-auto h-10 w-10" />;
}

export function StudioPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { user, loaded, refresh } = useAuthStore();

  const [ws, setWs] = useState<WorkspaceDetailDTO | null>(null);
  const [floors, setFloors] = useState<FloorDTO[]>([]);
  const [floorIndex, setFloorIndex] = useState(0);
  const [map, setMap] = useState<MapData | null>(null);
  const [undoStack, setUndoStack] = useState<MapData[]>([]);
  const [redoStack, setRedoStack] = useState<MapData[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'mint' | 'gold' | 'danger' } | null>(null);

  // Studio tool state (4-Step Segmented Bar from Redesign 3)
  const [mode, setMode] = useState<StudioMode>('zones');
  const [archBrush, setArchBrush] = useState<{ type: 'floor'; mat: FloorMaterial } | { type: 'wall'; kind: WallKind }>({
    type: 'floor',
    mat: 'wood',
  });
  const [selectedFurniture, setSelectedFurniture] = useState<ObjectKind | 'erase'>('desk_pc');
  const [zoneTool, setZoneTool] = useState<'select' | ZoneKind>('select');
  const [collectibleLabel, setCollectibleLabel] = useState('Trofi Rahasia');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.55);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [hoverTile, setHoverTile] = useState<{ x: number; y: number } | null>(null);
  const [zoneDraftRect, setZoneDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const toast = useCallback((text: string, tone: 'mint' | 'gold' | 'danger' = 'mint') => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice(null), 4000);
  }, []);

  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);

  const loadFloor = useCallback(
    async (idx: number) => {
      const res = await api.floors.get(slug, idx);
      setFloorIndex(res.floor.floorIndex);
      setMap(res.map);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedZoneId(res.map.zones.find((z) => z.kind === 'private')?.id ?? null);
    },
    [slug],
  );

  useEffect(() => {
    if (!loaded) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    setLoading(true);
    setError(null);
    Promise.all([api.workspaces.get(slug), api.floors.list(slug)])
      .then(async ([wsRes, flRes]) => {
        if (!MAPMAKER_ROLES.includes(wsRes.workspace.myRole)) {
          setError('PlayWorks Studio hanya dapat diakses oleh Owner, Admin, atau Mapmaker.');
          return;
        }
        setWs(wsRes.workspace);
        setFloors(flRes.floors);
        await loadFloor(flRes.floors[0]?.floorIndex ?? 0);
      })
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Gagal memuat PlayWorks Studio.');
      })
      .finally(() => setLoading(false));
  }, [loaded, user, slug, navigate, loadFloor]);

  const commitMapChange = useCallback((mutator: (draft: MapData) => void) => {
    setMap((prev) => {
      if (!prev) return prev;
      setUndoStack((st) => [...st.slice(-24), cloneMap(prev)]);
      setRedoStack([]);
      const next = cloneMap(prev);
      mutator(next);
      return next;
    });
  }, []);

  function handleUndo() {
    if (!map || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((st) => [...st, cloneMap(map)]);
    setUndoStack((st) => st.slice(0, -1));
    setMap(previous);
  }

  function handleRedo() {
    if (!map || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((st) => [...st, cloneMap(map)]);
    setRedoStack((st) => st.slice(0, -1));
    setMap(next);
  }

  // Render editable 2D pixel-art canvas + subtle 32x32 snap grid + selected zone handles
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !map) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const atlas = getAtlas();
    const W = map.width * TILE_SIZE;
    const H = map.height * TILE_SIZE;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);

    // 1. Floor, walls & ambient occlusion
    paintMapBase(ctx, map, atlas, { flatObjects: false });

    // 2. Subtle 32x32 snap grid
    ctx.strokeStyle = 'rgba(241, 245, 243, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= map.width; x++) {
      ctx.beginPath();
      ctx.moveTo(x * TILE_SIZE + 0.5, 0);
      ctx.lineTo(x * TILE_SIZE + 0.5, H);
      ctx.stroke();
    }
    for (let y = 0; y <= map.height; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * TILE_SIZE + 0.5);
      ctx.lineTo(W, y * TILE_SIZE + 0.5);
      ctx.stroke();
    }

    // 3. Objects
    const flat = map.objects.filter((o) => OBJECT_CATALOG[o.kind].flat);
    const standing = map.objects
      .filter((o) => !OBJECT_CATALOG[o.kind].flat)
      .sort((a, b) => a.y - b.y);
    for (const obj of [...flat, ...standing]) {
      const sprite = getObjectSprite(atlas, obj.kind, obj.variant ?? 0, obj.facing ?? 'up');
      ctx.drawImage(sprite, obj.x * TILE_SIZE, obj.y * TILE_SIZE);
    }

    // 4. Zones + selected zone resize handles
    for (const z of map.zones) {
      const zx = z.rect.x * TILE_SIZE;
      const zy = z.rect.y * TILE_SIZE;
      const zw = z.rect.w * TILE_SIZE;
      const zh = z.rect.h * TILE_SIZE;
      const isSelected = z.id === selectedZoneId;
      const col =
        z.kind === 'private'
          ? '#4fd1e8'
          : z.kind === 'focus'
            ? '#f5b942'
            : z.kind === 'lounge'
              ? '#34d399'
              : z.kind === 'spotlight'
                ? '#fb7185'
                : '#a78bfa';

      ctx.fillStyle = `${col}${isSelected ? '26' : '14'}`;
      ctx.fillRect(zx, zy, zw, zh);
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.setLineDash(z.kind === 'private' ? [6, 4] : []);
      ctx.strokeRect(zx + 1, zy + 1, zw - 2, zh - 2);
      ctx.restore();

      ctx.fillStyle = '#f1f5f3';
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(z.name, zx + 6, zy + 14);

      if (isSelected) {
        const handles = [
          [zx, zy],
          [zx + zw, zy],
          [zx, zy + zh],
          [zx + zw, zy + zh],
        ];
        ctx.fillStyle = '#091310';
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        for (const [hx, hy] of handles) {
          ctx.fillRect(hx - 4, hy - 4, 8, 8);
          ctx.strokeRect(hx - 4, hy - 4, 8, 8);
        }
      }
    }

    // 5. Draft zone rect while dragging
    if (zoneDraftRect) {
      ctx.fillStyle = 'rgba(245, 185, 66, 0.20)';
      ctx.fillRect(
        zoneDraftRect.x * TILE_SIZE,
        zoneDraftRect.y * TILE_SIZE,
        zoneDraftRect.w * TILE_SIZE,
        zoneDraftRect.h * TILE_SIZE,
      );
      ctx.strokeStyle = '#f5b942';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        zoneDraftRect.x * TILE_SIZE,
        zoneDraftRect.y * TILE_SIZE,
        zoneDraftRect.w * TILE_SIZE,
        zoneDraftRect.h * TILE_SIZE,
      );
    }

    // 6. Live hover tile / ghost furniture preview
    if (hoverTile && !zoneDraftRect) {
      let gw = 1;
      let gh = 1;
      if (mode === 'furniture' && selectedFurniture !== 'erase') {
        const spec = OBJECT_CATALOG[selectedFurniture];
        gw = spec.w;
        gh = spec.h;
        ctx.save();
        ctx.globalAlpha = 0.65;
        ctx.drawImage(
          getObjectSprite(atlas, selectedFurniture, 0, 'up'),
          hoverTile.x * TILE_SIZE,
          hoverTile.y * TILE_SIZE,
        );
        ctx.restore();
      } else if (mode === 'gamification') {
        ctx.save();
        ctx.globalAlpha = 0.7;
        ctx.drawImage(
          getObjectSprite(atlas, 'collectible', 0, 'up'),
          hoverTile.x * TILE_SIZE,
          hoverTile.y * TILE_SIZE,
        );
        ctx.restore();
      }
      ctx.strokeStyle =
        mode === 'furniture' && selectedFurniture === 'erase' ? '#fb7185' : '#f5b942';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        hoverTile.x * TILE_SIZE + 1,
        hoverTile.y * TILE_SIZE + 1,
        gw * TILE_SIZE - 2,
        gh * TILE_SIZE - 2,
      );
    }
  }, [map, selectedZoneId, zoneDraftRect, hoverTile, mode, selectedFurniture]);

  function pointerToTile(e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null {
    const c = canvasRef.current;
    if (!c || !map) return null;
    const rect = c.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * map.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * map.height);
    if (!inBounds(map, x, y)) return null;
    return { x, y };
  }

  function applyPaintAt(tx: number, ty: number) {
    if (!map) return;
    if (mode === 'architecture') {
      commitMapChange((draft) => {
        const idx = tileIndex(draft, tx, ty);
        if (archBrush.type === 'floor') {
          draft.floor[idx] = archBrush.mat;
        } else {
          draft.walls[idx] = archBrush.kind;
        }
      });
    } else if (mode === 'furniture') {
      commitMapChange((draft) => {
        if (selectedFurniture === 'erase') {
          draft.objects = draft.objects.filter((o) => {
            const spec = OBJECT_CATALOG[o.kind];
            return !(tx >= o.x && tx < o.x + spec.w && ty >= o.y && ty < o.y + spec.h);
          });
        } else {
          // Remove existing object at same origin first
          draft.objects = draft.objects.filter((o) => !(o.x === tx && o.y === ty));
          draft.objects.push({
            id: `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            kind: selectedFurniture,
            x: tx,
            y: ty,
            facing: 'up',
            variant: 0,
          });
        }
      });
    } else if (mode === 'gamification') {
      commitMapChange((draft) => {
        const existingIdx = draft.objects.findIndex(
          (o) => o.kind === 'collectible' && o.x === tx && o.y === ty,
        );
        if (existingIdx !== -1) {
          draft.objects.splice(existingIdx, 1);
        } else {
          const cid = `c_${Date.now().toString(36)}`;
          draft.objects.push({
            id: `obj_${cid}`,
            kind: 'collectible',
            x: tx,
            y: ty,
            props: { collectibleId: cid, label: collectibleLabel.trim() || 'Item Koleksi' },
          });
        }
      });
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = pointerToTile(e);
    if (!pt || !map) return;
    draggingRef.current = true;
    dragStartRef.current = pt;

    if (mode === 'zones') {
      if (zoneTool === 'select') {
        const hit = map.zones.find(
          (z) =>
            pt.x >= z.rect.x &&
            pt.y >= z.rect.y &&
            pt.x < z.rect.x + z.rect.w &&
            pt.y < z.rect.y + z.rect.h,
        );
        setSelectedZoneId(hit?.id ?? null);
      } else {
        setZoneDraftRect({ x: pt.x, y: pt.y, w: 1, h: 1 });
      }
      return;
    }

    applyPaintAt(pt.x, pt.y);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = pointerToTile(e);
    setHoverTile((prev) =>
      prev?.x === pt?.x && prev?.y === pt?.y ? prev : pt,
    );
    if (!draggingRef.current || !pt) return;

    if (mode === 'architecture') {
      applyPaintAt(pt.x, pt.y);
    } else if (mode === 'zones' && zoneTool !== 'select' && dragStartRef.current) {
      const s = dragStartRef.current;
      setZoneDraftRect({
        x: Math.min(s.x, pt.x),
        y: Math.min(s.y, pt.y),
        w: Math.abs(pt.x - s.x) + 1,
        h: Math.abs(pt.y - s.y) + 1,
      });
    }
  }

  function handlePointerUp() {
    if (!draggingRef.current) return;
    draggingRef.current = false;

    if (mode === 'zones' && zoneTool !== 'select' && zoneDraftRect) {
      const r = zoneDraftRect;
      setZoneDraftRect(null);
      if (r.w >= 2 && r.h >= 2) {
        const newId = `zone_${Date.now().toString(36)}`;
        const defaultName =
          zoneTool === 'private'
            ? 'Ruang Rapat Baru'
            : zoneTool === 'focus'
              ? 'Co-Focus Pod Baru'
              : zoneTool === 'lounge'
                ? 'Lounge Baru'
                : zoneTool === 'spotlight'
                  ? 'Panggung Spotlight'
                  : 'Portal Lantai';

        const newZone: MapZone = {
          id: newId,
          kind: zoneTool,
          name: defaultName,
          rect: r,
          ...(zoneTool === 'private' ? { capacity: 10, lockable: true } : {}),
          ...(zoneTool === 'portal' ? { target: { floorIndex: 1, label: 'Naik Lt. 2' } } : {}),
        };
        commitMapChange((draft) => {
          draft.zones.push(newZone);
        });
        setSelectedZoneId(newId);
        setZoneTool('select');
      }
    }
  }

  const selectedZone = useMemo(
    () => map?.zones.find((z) => z.id === selectedZoneId) ?? null,
    [map, selectedZoneId],
  );

  function updateSelectedZone(patch: Partial<MapZone>) {
    if (!selectedZoneId) return;
    commitMapChange((draft) => {
      const idx = draft.zones.findIndex((z) => z.id === selectedZoneId);
      if (idx !== -1) {
        draft.zones[idx] = { ...draft.zones[idx], ...patch };
      }
    });
  }

  function deleteSelectedZone() {
    if (!selectedZoneId) return;
    commitMapChange((draft) => {
      draft.zones = draft.zones.filter((z) => z.id !== selectedZoneId);
    });
    setSelectedZoneId(null);
  }

  function duplicateSelectedZone() {
    if (!selectedZone || !map) return;
    const copyId = `zone_${Date.now().toString(36)}`;
    const nextX = Math.min(map.width - selectedZone.rect.w, selectedZone.rect.x + 2);
    const nextY = Math.min(map.height - selectedZone.rect.h, selectedZone.rect.y + 2);
    const clone: MapZone = {
      ...selectedZone,
      id: copyId,
      name: `${selectedZone.name} (Salinan)`,
      rect: { ...selectedZone.rect, x: nextX, y: nextY },
    };
    commitMapChange((draft) => {
      draft.zones.push(clone);
    });
    setSelectedZoneId(copyId);
  }

  async function handlePublish() {
    if (!map) return;
    setSaving(true);
    try {
      await api.floors.save(slug, floorIndex, { map });
      toast('Tata ruang disimpan & disiarkan langsung ke seluruh pengguna di lantai ini!', 'mint');
    } catch (err) {
      toast(
        err instanceof ApiClientError ? err.message : 'Gagal menyimpan tata ruang.',
        err instanceof ApiClientError && err.code === 'QUOTA_EXCEEDED' ? 'gold' : 'danger',
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-ink-900 text-sm text-fog-400">
        Memuat PlayWorks Studio...
      </div>
    );
  }

  if (error || !ws || !map) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-ink-900 p-6 text-center">
        <BrandMark />
        <p className="text-sm text-fog-200">{error ?? 'Studio tidak dapat dibuka.'}</p>
        <Link to={`/room/${slug}`} className="btn-gold">
          Kembali ke Kantor
        </Link>
      </div>
    );
  }

  const privateCount = countPrivateZones(map);
  const maxPrivate = ws.limits.maxPrivateZones;
  const isBasicPlan = ws.limits.mapmakerLevel === 'basic';

  return (
    <div className="flex h-full flex-col bg-ink-950 text-fog-50 select-none">
      {/* TOP TOOLBAR (Redesign 3: Back + Floor | 4-Step Mode Bar | Undo/Redo + Gold Publish) */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/6 bg-ink-900/80 px-4 py-2.5 text-xs backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <Link to={`/room/${slug}`} className="btn-ghost h-8 px-3 text-xs">
            ← Kembali ke Kantor
          </Link>
          <select
            aria-label="Pilih Lantai"
            value={floorIndex}
            onChange={(e) => void loadFloor(Number(e.target.value))}
            className="input h-8 w-40 text-xs font-semibold"
          >
            {floors.map((f) => (
              <option key={f.id} value={f.floorIndex}>
                {f.name} • Layout
              </option>
            ))}
          </select>
        </div>

        {/* 4-STEP SEGMENTED BAR */}
        <div className="flex items-center gap-1 rounded-2xl border border-white/8 bg-ink-950/75 p-1 shadow-inner">
          {(
            [
              ['architecture', 'Arsitektur', <IconLayers key="a" size={13} />],
              ['furniture', 'Furnitur', <IconSofa key="f" size={13} />],
              ['zones', 'Zona & Audio', <IconCompass key="z" size={13} />],
              ['gamification', 'Gamifikasi', <IconTrophy key="g" size={13} />],
            ] as Array<[StudioMode, string, React.ReactNode]>
          ).map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold transition-all ${
                mode === k
                  ? 'bg-gradient-to-b from-gold-300 to-gold-400 text-ink-950 shadow-sm'
                  : 'text-fog-400 hover:bg-white/6 hover:text-fog-50'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
          <div className="mx-0.5 h-5 w-px bg-white/8" />
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('Muat ulang Basic Layout bawaan?')) return;
              commitMapChange((draft) => {
                const fresh = createBasicLayout();
                draft.floor = fresh.floor;
                draft.walls = fresh.walls;
                draft.objects = fresh.objects;
                draft.zones = fresh.zones;
              });
              toast('Basic Layout dimuat ulang (klik Publikasikan untuk simpan).', 'gold');
            }}
            className="rounded-xl px-2.5 py-1.5 text-fog-400 transition-colors hover:bg-white/6 hover:text-gold-300"
          >
            Template Dasar
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="btn-ghost h-8 px-2.5 text-xs"
          >
            ↶ Undo
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="btn-ghost h-8 px-2.5 text-xs"
          >
            ↷ Redo
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handlePublish()}
            className="btn-gold h-8 px-4 text-xs"
          >
            {saving ? 'Menyimpan...' : 'Publikasikan'}
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`border-b px-4 py-2 text-center text-xs font-medium ${
            notice.tone === 'gold'
              ? 'border-gold-400/40 bg-gold-400/10 text-gold-300'
              : notice.tone === 'danger'
                ? 'border-rose-400/40 bg-rose-400/10 text-rose-400'
                : 'border-mint-400/40 bg-mint-400/10 text-mint-400'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* MAIN STUDIO WORKSPACE */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT FLOATING ASSET & TOOL DRAWER */}
        <aside className="w-64 shrink-0 overflow-y-auto border-r border-white/6 bg-ink-900/65 p-3 space-y-4 backdrop-blur-xl">
          {mode === 'architecture' && (
            <>
              <div>
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-fog-400">
                  Kuas Lantai
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {FLOOR_BRUSHES.map((b) => {
                    const active = archBrush.type === 'floor' && archBrush.mat === b.mat;
                    return (
                      <button
                        key={b.mat}
                        type="button"
                        onClick={() => setArchBrush({ type: 'floor', mat: b.mat })}
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left text-[11px] font-semibold ${
                          active
                            ? 'border-gold-400 bg-ink-700 text-gold-300'
                            : 'border-line-soft bg-ink-900 text-fog-200 hover:border-line'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded border border-white/20"
                          style={{ backgroundColor: b.swatch }}
                        />
                        <span className="truncate">{b.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-fog-400">
                  Kuas Dinding & Jendela
                </div>
                <div className="space-y-1.5">
                  {WALL_BRUSHES.map((w) => {
                    const active = archBrush.type === 'wall' && archBrush.kind === w.kind;
                    return (
                      <button
                        key={w.kind}
                        type="button"
                        onClick={() => setArchBrush({ type: 'wall', kind: w.kind })}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          active
                            ? 'border-gold-400 bg-ink-700 text-gold-300'
                            : 'border-line-soft bg-ink-900 text-fog-200 hover:border-line'
                        }`}
                      >
                        <span
                          className="h-4 w-4 rounded border border-white/20"
                          style={{ backgroundColor: w.swatch }}
                        />
                        <span>{w.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {mode === 'furniture' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setSelectedFurniture('erase')}
                className={`flex w-full items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold ${
                  selectedFurniture === 'erase'
                    ? 'border-rose-400 bg-rose-400/15 text-rose-400'
                    : 'border-line bg-ink-900 text-fog-200 hover:border-rose-400/50'
                }`}
              >
                <IconTrash size={14} />
                Hapus Furnitur (Klik Objek)
              </button>

              <div className="grid grid-cols-2 gap-2">
                {FURNITURE_ITEMS.map((item) => {
                  const active = selectedFurniture === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => setSelectedFurniture(item.kind)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium ${
                        active
                          ? 'border-gold-400 bg-ink-700 text-gold-300'
                          : 'border-line-soft bg-ink-900 text-fog-200 hover:border-line'
                      }`}
                    >
                      <ObjectThumb kind={item.kind} />
                      <span className="truncate w-full text-center">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'zones' && (
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-fog-400">
                Alat Zona Spasial
              </div>
              <button
                type="button"
                onClick={() => setZoneTool('select')}
                className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold ${
                  zoneTool === 'select'
                    ? 'border-gold-400 bg-ink-700 text-gold-300'
                    : 'border-line-soft bg-ink-900 text-fog-200'
                }`}
              >
                Pilih & Edit Zona (Klik Zona)
              </button>

              {ZONE_BRUSHES.map((zb) => {
                const active = zoneTool === zb.kind;
                return (
                  <button
                    key={zb.kind}
                    type="button"
                    onClick={() => setZoneTool(zb.kind)}
                    className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-gold-400 bg-ink-700'
                        : 'border-line-soft bg-ink-900 hover:border-line'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-fog-50">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: zb.color }}
                      />
                      <span>Gambar {zb.label}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-fog-400">{zb.desc}</div>
                  </button>
                );
              })}

              <div className="rounded-xl border border-line-soft bg-ink-900/80 p-3 text-[11px] text-fog-400">
                Seret di atas peta untuk menggambar kotak zona baru. Ruang privat saat ini:{' '}
                <strong className="text-fog-50">
                  {privateCount} / {maxPrivate ?? '∞'}
                </strong>
                .
              </div>
            </div>
          )}

          {mode === 'gamification' && (
            <div className="space-y-3 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-fog-400">
                Item Koleksi Tersembunyi
              </div>
              <div className="rounded-xl border border-line bg-ink-900 p-3 text-center">
                <ObjectThumb kind="collectible" />
                <div className="mt-1 font-semibold text-gold-300">Trofi / Item Koleksi</div>
                <p className="mt-1 text-[11px] text-fog-400">
                  Klik tile kosong untuk menaruh koleksi, atau klik trofi yang sudah ada untuk menghapusnya.
                </p>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] text-fog-400">Label Item Baru</span>
                <input
                  value={collectibleLabel}
                  onChange={(e) => setCollectibleLabel(e.target.value)}
                  maxLength={40}
                  className="input h-9 text-xs"
                />
              </label>
              <div className="text-[11px] text-fog-400">
                Total koleksi di lantai ini:{' '}
                <strong className="text-gold-300">
                  {map.objects.filter((o) => o.kind === 'collectible').length}
                </strong>
              </div>
            </div>
          )}
        </aside>

        {/* CENTER EDITABLE CANVAS */}
        <div className="relative flex-1 overflow-auto bg-ink-950 grid-backdrop p-6">
          {/* Floating contextual quick actions above canvas when a zone is selected */}
          {selectedZone && (
            <div className="sticky top-0 z-20 mx-auto mb-3 flex w-fit items-center gap-2.5 island px-3.5 py-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              <span className="font-semibold text-cyan-400">{selectedZone.name}</span>
              <span className="text-fog-500">·</span>
              <button
                type="button"
                onClick={duplicateSelectedZone}
                className="font-semibold text-fog-200 hover:text-gold-300"
              >
                Duplikat
              </button>
              <button
                type="button"
                onClick={deleteSelectedZone}
                className="font-semibold text-rose-400 hover:opacity-80"
              >
                Hapus
              </button>
            </div>
          )}

          <div
            className="mx-auto w-fit overflow-hidden rounded-2xl border border-white/10 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.9)]"
            style={{
              width: map.width * TILE_SIZE * zoom,
              height: map.height * TILE_SIZE * zoom,
            }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                setHoverTile(null);
                handlePointerUp();
              }}
              className="block h-full w-full cursor-crosshair pixelated"
            />
          </div>

          {/* Bottom-left Zoom + Coordinate Pill */}
          <div className="fixed bottom-4 left-68 z-20 flex items-center gap-2">
            <div className="flex items-center gap-1 island px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.2) * 10) / 10))}
                className="px-2 py-0.5 text-fog-200 hover:text-gold-300"
              >
                −
              </button>
              <span className="w-11 text-center font-semibold text-gold-300">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.2) * 10) / 10))}
                className="px-2 py-0.5 text-fog-200 hover:text-gold-300"
              >
                +
              </button>
            </div>
            {hoverTile && (
              <div className="island px-2.5 py-1 font-mono text-[11px] text-fog-200">
                ({hoverTile.x}, {hoverTile.y})
              </div>
            )}
          </div>
        </div>

        {/* RIGHT CONTEXTUAL INSPECTOR PANEL */}
        <aside className="w-72 shrink-0 overflow-y-auto border-l border-white/6 bg-ink-900/65 p-4 space-y-4 text-xs backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-fog-50">Inspector Properti</h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-gold-400/35 bg-gold-400/12 px-2.5 py-0.5 text-[10px] font-bold text-gold-300">
              {isBasicPlan && <IconLock size={10} />}
              {PLANS[ws.planId].name}
            </span>
          </div>

          {selectedZone ? (
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-[11px] text-fog-400">Nama Zona</span>
                <input
                  value={selectedZone.name}
                  onChange={(e) => updateSelectedZone({ name: e.target.value })}
                  className="input h-9 text-xs"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-[11px] text-fog-400">Tipe Audio & Perilaku</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateSelectedZone({ kind: 'private', lockable: true })}
                    className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                      selectedZone.kind === 'private'
                        ? 'border-cyan-400 bg-cyan-400/15 text-cyan-400'
                        : 'border-line bg-ink-900 text-fog-400'
                    }`}
                  >
                    Privat Terisolasi
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelectedZone({ kind: 'area', lockable: false })}
                    className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                      selectedZone.kind === 'area'
                        ? 'border-mint-400 bg-mint-400/15 text-mint-400'
                        : 'border-line bg-ink-900 text-fog-400'
                    }`}
                  >
                    Terbuka Proximity
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelectedZone({ kind: 'focus', lockable: false })}
                    className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                      selectedZone.kind === 'focus'
                        ? 'border-gold-400 bg-gold-400/15 text-gold-300'
                        : 'border-line bg-ink-900 text-fog-400'
                    }`}
                  >
                    Co-Focus Pod
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelectedZone({ kind: 'lounge', lockable: false })}
                    className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                      selectedZone.kind === 'lounge'
                        ? 'border-mint-400 bg-mint-400/15 text-mint-400'
                        : 'border-line bg-ink-900 text-fog-400'
                    }`}
                  >
                    Breakout Lounge
                  </button>
                </div>
              </div>

              {selectedZone.kind === 'private' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-fog-400">Kapasitas Maksimal</span>
                    <input
                      type="number"
                      min={2}
                      max={100}
                      value={selectedZone.capacity ?? 12}
                      onChange={(e) =>
                        updateSelectedZone({ capacity: Math.max(2, Number(e.target.value) || 12) })
                      }
                      className="input h-9 text-xs"
                    />
                  </label>

                  <div className="flex items-center justify-between">
                    <span className="text-fog-200">Izinkan Kunci Ruangan</span>
                    <ToggleSwitch
                      label="Izinkan Kunci Ruangan"
                      checked={Boolean(selectedZone.lockable)}
                      onChange={(v) => updateSelectedZone({ lockable: v })}
                    />
                  </div>
                </>
              )}

              <div className="rounded-xl border border-line-soft bg-ink-900 p-3 text-[11px] text-fog-400 space-y-1">
                <div>
                  Posisi: ({selectedZone.rect.x}, {selectedZone.rect.y}) • Ukuran:{' '}
                  {selectedZone.rect.w}×{selectedZone.rect.h} tile
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line-soft p-4 text-center text-fog-400">
              Klik zona di peta (mode <strong>Zona & Audio</strong>) untuk mengedit propertinya.
            </div>
          )}

          <div className="border-t border-line-soft pt-3 space-y-1.5 text-[11px] text-fog-400">
            <div className="flex justify-between">
              <span>Ruang Privat</span>
              <span className="font-semibold text-fog-50">
                {privateCount} / {maxPrivate ?? '∞'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Total Furnitur</span>
              <span className="font-semibold text-fog-50">{map.objects.length}</span>
            </div>
            <div className="flex justify-between">
              <span>Dimensi Peta</span>
              <span className="font-semibold text-fog-50">
                {map.width}×{map.height} tile
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

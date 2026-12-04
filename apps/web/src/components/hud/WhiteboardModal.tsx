import { useEffect, useRef, useState } from 'react';
import type { WhiteboardStroke } from '@playworks/shared';
import { IconTrash } from '../ui/Icons';

const COLORS = [
  { hex: '#f5b942', label: 'Emas' },
  { hex: '#34d399', label: 'Emerald' },
  { hex: '#4fd1e8', label: 'Cyan' },
  { hex: '#fb7185', label: 'Merah' },
  { hex: '#f1f5f3', label: 'Putih' },
];

export function WhiteboardModal({
  open,
  boardId,
  title,
  authorName,
  strokes,
  onClose,
  onCommitStroke,
  onClearBoard,
}: {
  open: boolean;
  boardId: string;
  title: string;
  authorName: string;
  strokes: WhiteboardStroke[];
  onClose: () => void;
  onCommitStroke: (boardId: string, stroke: WhiteboardStroke) => void;
  onClearBoard: (boardId: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState('#f5b942');
  const [size, setSize] = useState(3);
  const [eraser, setEraser] = useState(false);

  const drawingRef = useRef(false);
  const draftPointsRef = useRef<Array<[number, number]>>([]);

  const drawStroke = (ctx: CanvasRenderingContext2D, s: WhiteboardStroke) => {
    if (s.points.length === 0) return;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s.points[0][0], s.points[0][1]);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i][0], s.points[i][1]);
    }
    if (s.points.length === 1) {
      ctx.lineTo(s.points[0][0] + 0.5, s.points[0][1] + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  };

  // Redraw all strokes whenever board updates
  useEffect(() => {
    if (!open) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0b1613';
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle dot grid
    ctx.fillStyle = 'rgba(241, 245, 243, 0.08)';
    for (let y = 24; y < c.height; y += 24) {
      for (let x = 24; x < c.width; x += 24) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    for (const s of strokes) {
      drawStroke(ctx, s);
    }
  }, [open, strokes]);

  if (!open) return null;

  function canvasPoint(e: React.PointerEvent<HTMLCanvasElement>): [number, number] {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    const sx = c.width / rect.width;
    const sy = c.height / rect.height;
    return [
      Math.round((e.clientX - rect.left) * sx),
      Math.round((e.clientY - rect.top) * sy),
    ];
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = canvasPoint(e);
    draftPointsRef.current = [pt];
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const pt = canvasPoint(e);
    const pts = draftPointsRef.current;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 3) return;
    pts.push(pt);

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && prev) {
      drawStroke(ctx, {
        id: 'draft',
        author: authorName,
        color: eraser ? '#0b1613' : color,
        size: eraser ? 18 : size,
        points: [prev, pt],
      });
    }
  }

  function handlePointerUp() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = draftPointsRef.current;
    draftPointsRef.current = [];
    if (pts.length === 0) return;

    onCommitStroke(boardId, {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      author: authorName,
      color: eraser ? '#0b1613' : color,
      size: eraser ? 18 : size,
      points: pts.slice(0, 380),
    });
  }

  function handleExportPng() {
    const c = canvasRef.current;
    if (!c) return;
    const link = document.createElement('a');
    link.download = `playworks-${boardId}.png`;
    link.href = c.toDataURL('image/png');
    link.click();
  }

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="island flex w-full max-w-4xl flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-fog-50">{title}</h2>
            <p className="text-[11px] text-fog-400">
              Papan tulis kolaboratif real-time ({strokes.length} goresan tersinkron)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-line bg-ink-900 px-2 py-1">
              {COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  aria-label={`Warna ${c.label}`}
                  onClick={() => {
                    setEraser(false);
                    setColor(c.hex);
                  }}
                  style={{ backgroundColor: c.hex }}
                  className={`h-5 w-5 rounded-full border-2 ${
                    !eraser && color === c.hex ? 'border-white scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>

            <select
              aria-label="Ketebalan pena"
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              className="input h-8 w-20 text-xs"
            >
              <option value={2}>Tipis</option>
              <option value={4}>Sedang</option>
              <option value={8}>Tebal</option>
            </select>

            <button
              type="button"
              onClick={() => setEraser(!eraser)}
              className={`h-8 rounded-lg border px-2.5 text-xs font-semibold ${
                eraser
                  ? 'border-gold-400 bg-gold-400 text-ink-950'
                  : 'border-line bg-ink-800 text-fog-200'
              }`}
            >
              Hapus
            </button>

            <button
              type="button"
              onClick={() => onClearBoard(boardId)}
              aria-label="Bersihkan papan"
              className="flex h-8 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-400/10 px-2.5 text-xs font-semibold text-rose-400 hover:bg-rose-400/20"
            >
              <IconTrash size={13} />
              <span>Bersihkan</span>
            </button>

            <button
              type="button"
              onClick={handleExportPng}
              className="h-8 rounded-lg border border-line bg-ink-800 px-2.5 text-xs font-semibold text-fog-200 hover:bg-ink-700"
            >
              Unduh PNG
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-fog-400 hover:bg-ink-700 hover:text-fog-50"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="relative bg-ink-950 p-2">
          <canvas
            ref={canvasRef}
            width={1120}
            height={620}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block w-full aspect-[1120/620] cursor-crosshair rounded-xl border border-line-soft touch-none"
          />
        </div>
      </div>
    </div>
  );
}

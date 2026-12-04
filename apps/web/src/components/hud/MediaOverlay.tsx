import { useEffect, useRef, useState } from 'react';
import type { VideoTileState } from '../../lib/livekitSpatial';

function LiveTrackVideo({
  tile,
  className = '',
}: {
  tile: VideoTileState;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    const track = tile.track;
    if (!el || !track) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [tile.track]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={tile.isLocal}
      className={`h-full w-full object-cover ${className}`}
    />
  );
}

/**
 * Renders:
 *  - Top-Center Floating Screen Share PiP ("Penjelajah Berbagi Layar") with Expand/Collapse
 *  - Compact Spatial Camera Bubbles strip when peers have cameras enabled
 */
export function MediaOverlay({ videos }: { videos: VideoTileState[] }) {
  const [expandedScreenId, setExpandedScreenId] = useState<string | null>(null);

  const screenShares = videos.filter((v) => v.isScreenShare);
  const cameras = videos.filter((v) => !v.isScreenShare);
  const activeScreen =
    screenShares.find((s) => s.id === expandedScreenId) ?? screenShares[0] ?? null;

  if (videos.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* TOP-CENTER FLOATING SCREEN SHARE PiP */}
      {activeScreen && (
        <div
          className={`pointer-events-auto fixed left-1/2 -translate-x-1/2 island overflow-hidden transition-all ${
            expandedScreenId
              ? 'top-16 h-[72vh] w-[min(90vw,1080px)]'
              : 'top-18 h-40 w-72'
          }`}
        >
          <LiveTrackVideo tile={activeScreen} className="bg-black object-contain" />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-ink-950/95 via-ink-950/70 to-transparent px-3 py-1.5 text-[11px]">
            <span className="truncate font-semibold text-fog-50">
              {activeScreen.name} <span className="text-gold-300">Berbagi Layar</span>
            </span>
            <button
              type="button"
              onClick={() =>
                setExpandedScreenId(expandedScreenId ? null : activeScreen.id)
              }
              className="rounded-md border border-line bg-ink-800/90 px-2 py-0.5 text-[10px] font-semibold text-fog-50 hover:border-gold-400"
            >
              {expandedScreenId ? 'Kecilkan' : 'Perbesar'}
            </button>
          </div>
        </div>
      )}

      {/* SPATIAL CAMERA BUBBLES (TOP-LEFT BELOW LOCATION PILL) */}
      {cameras.length > 0 && (
        <div className="pointer-events-auto fixed left-4 top-18 flex flex-wrap gap-2 max-w-md">
          {cameras.map((cam) => (
            <div
              key={cam.id}
              className="relative h-24 w-36 overflow-hidden rounded-xl border border-gold-400/40 bg-ink-950 shadow-lg"
            >
              <LiveTrackVideo tile={cam} />
              <div className="absolute bottom-1 left-1.5 rounded bg-ink-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-fog-50">
                {cam.name}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

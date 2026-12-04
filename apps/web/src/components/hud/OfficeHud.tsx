import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  DASHBOARD_ROLES,
  MAPMAKER_ROLES,
  type AvatarAppearance,
  type FloorDTO,
  type MapZone,
  type PresenceStatus,
  type Role,
} from '@playworks/shared';
import type { EmoteKind } from '../../engine/world';
import {
  IconBoard,
  IconChat,
  IconHeadphones,
  IconHelp,
  IconLock,
  IconMap,
  IconMicOff,
  IconScreen,
  IconSearch,
  IconSmile,
  IconSparkle,
  IconTimer,
  IconUnlock,
  IconUsers,
  IconVideo,
} from '../ui/Icons';
import { PixelAvatarBadge } from '../ui/Primitives';
import { useRoomStore } from '../../pages/room/roomStore';

function formatClock(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function OfficeHud({
  workspaceSlug,
  workspaceName,
  floors,
  zones,
  localUser,
  role,
  avatarScreenPos,
  onSelectFloor,
  onToggleLock,
  onToggleLofi,
  onWalkToZone,
  onTriggerEmote,
  onToggleFocus,
  onSetCustomStatus,
  onSetStatus,
}: {
  workspaceSlug: string;
  workspaceName: string;
  floors: FloorDTO[];
  zones: MapZone[];
  localUser: { name: string; avatar: AvatarAppearance };
  role: Role;
  avatarScreenPos: { x: number; y: number };
  onSelectFloor: (floorIndex: number) => void;
  onToggleLock: (zoneId: string) => void;
  onToggleLofi: () => void;
  onWalkToZone: (zoneId: string) => void;
  onTriggerEmote: (kind: EmoteKind) => void;
  onToggleFocus: () => void;
  onSetCustomStatus: (text: string) => void;
  onSetStatus: (status: PresenceStatus) => void;
}) {
  const {
    floorIndex,
    activeZone,
    lockedZones,
    status,
    customStatus,
    focusRemainingSec,
    lofiEnabled,
    drawerOpen,
    paletteOpen,
    emoteWheelOpen,
    helpOpen,
    collectedIds,
    toasts,
    setDrawerOpen,
    setPaletteOpen,
    setEmoteWheelOpen,
    setHelpOpen,
    pushToast,
  } = useRoomStore();

  const [paletteQuery, setPaletteQuery] = useState('');
  const [statusDraft, setStatusDraft] = useState(customStatus);

  const inLockablePrivate = Boolean(activeZone?.kind === 'private' && activeZone.lockable);
  const isZoneLocked = activeZone ? Boolean(lockedZones[activeZone.id]) : false;
  const canMapmaker = MAPMAKER_ROLES.includes(role);
  const canDashboard = DASHBOARD_ROLES.includes(role);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setEmoteWheelOpen(false);
        setHelpOpen(false);
        return;
      }
      if (typing) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setEmoteWheelOpen(!emoteWheelOpen);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onToggleFocus();
      } else if (e.key === '?') {
        setHelpOpen(!helpOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, emoteWheelOpen, helpOpen, setPaletteOpen, setEmoteWheelOpen, setHelpOpen, onToggleFocus]);

  const navigableZones = zones.filter((z) => z.kind !== 'spawn');
  const filteredZones = navigableZones.filter((z) =>
    z.name.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );

  const emotes: Array<{ kind: EmoteKind; label: string; angle: number; badge: string }> = [
    { kind: 'wave', label: 'Lambaikan', angle: -90, badge: 'Hai' },
    { kind: 'coffee', label: 'Ngopi', angle: 0, badge: 'Kopi' },
    { kind: 'sparkle', label: 'Keren', angle: 90, badge: 'Sip' },
    { kind: 'celebrate', label: 'Selebrasi', angle: 180, badge: 'Yay!' },
  ];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* TOP-LEFT SLIM FLOATING PILL */}
      <div className="pointer-events-auto fixed left-4 top-4 flex flex-wrap items-center gap-1.5 island px-2.5 py-1.5 text-xs">
        <select
          aria-label="Pilih Lantai"
          value={floorIndex}
          onChange={(e) => onSelectFloor(Number(e.target.value))}
          className="h-8 rounded-lg bg-ink-800 px-2.5 font-semibold text-fog-50 border border-line focus:border-gold-400 focus:outline-none"
        >
          {floors.map((f) => (
            <option key={f.id} value={f.floorIndex}>
              {f.name}
            </option>
          ))}
        </select>

        <div
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-medium ${
            activeZone?.kind === 'private'
              ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-400'
              : activeZone?.kind === 'focus'
                ? 'border-gold-400/40 bg-gold-400/10 text-gold-300'
                : 'border-line bg-ink-800/80 text-fog-200'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              activeZone?.kind === 'private'
                ? 'bg-cyan-400'
                : activeZone?.kind === 'focus'
                  ? 'bg-gold-400'
                  : 'bg-mint-400'
            }`}
          />
          <span>{activeZone?.name ?? workspaceName}</span>
        </div>

        {inLockablePrivate && activeZone && (
          <button
            type="button"
            onClick={() => onToggleLock(activeZone.id)}
            aria-label={isZoneLocked ? 'Buka kunci ruangan' : 'Kunci ruangan'}
            title={isZoneLocked ? 'Ruangan terkunci — klik untuk buka' : 'Kunci ruangan rapat'}
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-medium transition-colors ${
              isZoneLocked
                ? 'border-rose-400/50 bg-rose-400/15 text-rose-400'
                : 'border-line bg-ink-800 text-fog-200 hover:bg-ink-700'
            }`}
          >
            {isZoneLocked ? <IconLock size={14} /> : <IconUnlock size={14} />}
            <span className="hidden sm:inline">{isZoneLocked ? 'Terkunci' : 'Kunci'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLofi}
          aria-label="Toggle suara ambient Lo-Fi"
          title="Suara ambient Lo-Fi kantor"
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-medium transition-colors ${
            lofiEnabled
              ? 'border-mint-400/50 bg-mint-400/15 text-mint-400'
              : 'border-line bg-ink-800/70 text-fog-400 hover:text-fog-200'
          }`}
        >
          <IconHeadphones size={14} />
          <span className="hidden md:inline">Lo-Fi</span>
        </button>

        {collectedIds.length > 0 && (
          <div className="flex h-8 items-center gap-1 rounded-lg border border-gold-400/35 bg-gold-400/10 px-2.5 font-semibold text-gold-300">
            <IconSparkle size={13} />
            <span>{collectedIds.length}/4</span>
          </div>
        )}
      </div>

      {/* TOP-CENTER DYNAMIC ISLAND */}
      <div className="pointer-events-auto fixed left-1/2 top-4 -translate-x-1/2">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label="Buka pencarian cepat Command Palette"
          className="island flex h-11 items-center gap-3 px-4 text-xs text-fog-200 hover:border-gold-400/50 transition-colors"
        >
          {focusRemainingSec > 0 ? (
            <span className="flex items-center gap-1.5 font-semibold text-gold-300">
              <IconTimer size={15} />
              <span>Focus Pod {formatClock(focusRemainingSec)}</span>
              <span className="text-fog-500">•</span>
            </span>
          ) : null}
          <IconSearch size={14} className="text-fog-400" />
          <span className="hidden sm:inline text-fog-400">Cari rekan atau ruangan...</span>
          <kbd className="rounded-md border border-line bg-ink-900 px-1.5 py-0.5 font-mono text-[10px] text-fog-400">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* TOP-RIGHT QUICK TOOLBAR */}
      <div className="pointer-events-auto fixed right-4 top-4 flex items-center gap-1.5 island p-1.5">
        {canDashboard && (
          <Link
            to={`/dashboard/${workspaceSlug}`}
            className="flex h-8 items-center rounded-lg border border-line bg-ink-800 px-2.5 text-xs font-semibold text-fog-200 hover:border-gold-400/50 hover:text-gold-300"
          >
            Dashboard
          </Link>
        )}
        <button
          type="button"
          onClick={() => setHelpOpen(!helpOpen)}
          aria-label="Pintasan keyboard"
          title="Pintasan keyboard (?)"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-fog-400 hover:bg-ink-700 hover:text-fog-50"
        >
          <IconHelp size={16} />
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(!drawerOpen)}
          aria-label="Buka atau tutup daftar warga"
          className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
            drawerOpen
              ? 'bg-gold-400 text-ink-950'
              : 'bg-ink-800 text-fog-200 border border-line hover:bg-ink-700'
          }`}
        >
          <IconUsers size={14} />
          <span>1</span>
        </button>
      </div>

      {/* COLLAPSIBLE RIGHT DRAWER ("Warga") */}
      {drawerOpen && (
        <aside
          aria-label="Warga terhubung"
          className="pointer-events-auto fixed right-4 top-16 bottom-24 flex w-68 flex-col island overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-line-soft px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-fog-50">Warga • 1</span>
              <span className="h-2 w-2 rounded-full bg-mint-400" />
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="text-[11px] text-fog-400 hover:text-fog-50"
            >
              Tutup
            </button>
          </div>

          {/* Local status quick-controls */}
          <div className="border-b border-line-soft p-3 space-y-2">
            <div className="flex items-center gap-2">
              <select
                aria-label="Status kehadiran"
                value={status}
                onChange={(e) => onSetStatus(e.target.value as PresenceStatus)}
                className="input h-8 text-xs"
              >
                <option value="available">Available</option>
                <option value="focus">Fokus (Quiet)</option>
                <option value="busy">Sibuk</option>
                <option value="away">Away</option>
              </select>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSetCustomStatus(statusDraft.trim());
              }}
              className="flex gap-1.5"
            >
              <input
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value)}
                placeholder="Status singkat (mis. Deploy!)"
                maxLength={28}
                className="input h-8 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-ink-700 px-2.5 text-xs font-semibold text-fog-200 hover:bg-ink-600"
              >
                Set
              </button>
            </form>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
            <div>
              <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-fog-500">
                Di Zonamu
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-line-soft bg-ink-800/75 p-2">
                <PixelAvatarBadge appearance={localUser.avatar} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-fog-50">
                    {localUser.name} <span className="text-fog-400">(Kamu)</span>
                  </div>
                  <div className="truncate text-[11px] text-gold-300">
                    {focusRemainingSec > 0
                      ? `Fokus ${formatClock(focusRemainingSec)}`
                      : customStatus || activeZone?.name || 'Area Terbuka'}
                  </div>
                </div>
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    status === 'available'
                      ? 'bg-mint-400'
                      : status === 'focus'
                        ? 'bg-gold-400'
                        : status === 'busy'
                          ? 'bg-rose-400'
                          : 'bg-fog-500'
                  }`}
                />
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-line-soft p-3 text-center text-[11px] text-fog-400">
              Rekan satu tim akan muncul real-time di sini saat bergabung di ruangan.
            </div>
          </div>
        </aside>
      )}

      {/* BOTTOM-CENTER ERGONOMIC DOCK */}
      <nav
        aria-label="Kontrol ruang kantor"
        className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 island px-2.5 py-2"
      >
        <DockButton
          icon={<IconMicOff size={17} />}
          label="Mic"
          onClick={() => pushToast('Audio spasial LiveKit diaktifkan pada Fase 3.', 'info')}
        />
        <DockButton
          icon={<IconVideo size={17} />}
          label="Kamera"
          onClick={() => pushToast('Video LiveKit diaktifkan pada Fase 3.', 'info')}
        />
        <DockButton
          icon={<IconScreen size={17} />}
          label="Layar"
          onClick={() => pushToast('Berbagi layar PiP diaktifkan pada Fase 3.', 'info')}
        />
        <DockButton
          icon={<IconBoard size={17} />}
          label="Papan"
          onClick={() => pushToast('Whiteboard kolaboratif hadir pada Fase 3.', 'info')}
        />
        <div className="mx-1 h-7 w-px bg-line" />
        <DockButton
          icon={<IconTimer size={17} />}
          label={focusRemainingSec > 0 ? formatClock(focusRemainingSec) : 'Fokus 25m'}
          active={focusRemainingSec > 0}
          highlight="gold"
          onClick={onToggleFocus}
        />
        <DockButton
          icon={<IconSmile size={17} />}
          label="Emote"
          active={emoteWheelOpen}
          onClick={() => setEmoteWheelOpen(!emoteWheelOpen)}
        />
        <DockButton
          icon={<IconChat size={17} />}
          label="Chat"
          onClick={() => pushToast('Chat ruangan & DM hadir pada Fase 2.', 'info')}
        />
        {canMapmaker && (
          <DockButton
            icon={<IconMap size={17} />}
            label="Studio"
            onClick={() => pushToast('PlayWorks Studio Mapmaker hadir pada Fase 4.', 'gold')}
          />
        )}
      </nav>

      {/* IN-WORLD RADIAL EMOTE WHEEL (Space) */}
      {emoteWheelOpen && (
        <div
          style={{
            left: Math.max(96, Math.min(window.innerWidth - 96, avatarScreenPos.x)),
            top: Math.max(96, Math.min(window.innerHeight - 130, avatarScreenPos.y)),
          }}
          className="pointer-events-auto fixed -translate-x-1/2 -translate-y-1/2"
          role="menu"
          aria-label="Menu emote cepat"
        >
          <div className="relative h-36 w-36 rounded-full border border-gold-400/35 bg-ink-900/75 backdrop-blur-md shadow-2xl">
            <button
              type="button"
              onClick={() => setEmoteWheelOpen(false)}
              className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-ink-800 text-xs text-fog-400 hover:text-fog-50"
            >
              ✕
            </button>
            {emotes.map((em) => {
              const rad = (em.angle * Math.PI) / 180;
              const rx = Math.cos(rad) * 46;
              const ry = Math.sin(rad) * 46;
              return (
                <button
                  key={em.kind}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTriggerEmote(em.kind);
                    setEmoteWheelOpen(false);
                  }}
                  style={{ transform: `translate(calc(-50% + ${rx}px), calc(-50% + ${ry}px))` }}
                  className="absolute left-1/2 top-1/2 flex h-11 w-11 flex-col items-center justify-center rounded-full border border-line bg-ink-800/95 text-[10px] font-bold text-gold-300 shadow hover:scale-110 hover:border-gold-400 transition-transform"
                >
                  {em.badge}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* COMMAND PALETTE (⌘K) */}
      {paletteOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-start justify-center bg-black/55 pt-24 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPaletteOpen(false);
          }}
        >
          <div className="island w-full max-w-md overflow-hidden p-3">
            <div className="flex items-center gap-2 border-b border-line-soft pb-2.5">
              <IconSearch size={16} className="text-fog-400" />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Berjalan ke zona atau ruangan..."
                className="w-full bg-transparent text-sm text-fog-50 placeholder:text-fog-500 focus:outline-none"
              />
            </div>
            <div className="mt-2 max-h-64 overflow-y-auto space-y-1">
              {filteredZones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    onWalkToZone(z.id);
                    setPaletteOpen(false);
                    setPaletteQuery('');
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-ink-700/80"
                >
                  <span className="font-semibold text-fog-50">{z.name}</span>
                  <span className="rounded-md bg-ink-900 px-2 py-0.5 text-[10px] uppercase text-fog-400">
                    {z.kind}
                  </span>
                </button>
              ))}
              {filteredZones.length === 0 && (
                <div className="py-6 text-center text-xs text-fog-400">Tidak ada zona yang cocok.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HELP POPOVER (?) */}
      {helpOpen && (
        <div className="pointer-events-auto fixed right-4 top-16 z-30 w-64 island p-4 text-xs space-y-2">
          <div className="flex items-center justify-between font-bold text-fog-50">
            <span>Pintasan Keyboard</span>
            <button type="button" onClick={() => setHelpOpen(false)} className="text-fog-400">
              ✕
            </button>
          </div>
          <ul className="space-y-1.5 text-fog-200">
            <li className="flex justify-between"><span>Jalan</span><kbd className="text-gold-300">WASD / Panah</kbd></li>
            <li className="flex justify-between"><span>Jalan otomatis</span><kbd className="text-gold-300">Klik Lantai</kbd></li>
            <li className="flex justify-between"><span>Duduk / Interaksi</span><kbd className="text-gold-300">E</kbd></li>
            <li className="flex justify-between"><span>Emote Radial</span><kbd className="text-gold-300">Space</kbd></li>
            <li className="flex justify-between"><span>Fokus 25m</span><kbd className="text-gold-300">F</kbd></li>
            <li className="flex justify-between"><span>Cari & Pindah</span><kbd className="text-gold-300">⌘K / Ctrl+K</kbd></li>
            <li className="flex justify-between"><span>Zoom Kamera</span><kbd className="text-gold-300">+ / - / Scroll</kbd></li>
          </ul>
        </div>
      )}

      {/* TOAST STACK */}
      <div className="pointer-events-none fixed bottom-22 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`island px-4 py-2 text-xs font-medium shadow-lg ${
              t.tone === 'gold'
                ? 'border-gold-400/50 text-gold-300'
                : t.tone === 'mint'
                  ? 'border-mint-400/50 text-mint-400'
                  : t.tone === 'danger'
                    ? 'border-rose-400/50 text-rose-400'
                    : 'text-fog-50'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

function DockButton({
  icon,
  label,
  active,
  highlight,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  highlight?: 'gold';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`flex min-w-13 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[10px] font-semibold transition-colors ${
        active && highlight === 'gold'
          ? 'bg-gold-400 text-ink-950'
          : active
            ? 'bg-ink-700 text-gold-300 border border-gold-400/40'
            : 'text-fog-200 hover:bg-ink-700/80 hover:text-fog-50'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

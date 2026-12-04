import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  DASHBOARD_ROLES,
  MAPMAKER_ROLES,
  type AvatarAppearance,
  type ChatScope,
  type FloorDTO,
  type MapData,
  type MapZone,
  type PeerState,
  type PresenceStatus,
  type Role,
} from '@playworks/shared';
import { drawMapPreview, type PreviewDot } from '../../engine/preview';
import type { EmoteKind } from '../../engine/world';
import {
  IconBell,
  IconBoard,
  IconCelebrate,
  IconChat,
  IconCoffee,
  IconCompass,
  IconFollow,
  IconHeadphones,
  IconHelp,
  IconLock,
  IconMap,
  IconMic,
  IconMicOff,
  IconScreen,
  IconSearch,
  IconSmile,
  IconSparkle,
  IconTimer,
  IconTrophy,
  IconUnlock,
  IconUsers,
  IconVideo,
  IconWave,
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
  mapData,
  localUser,
  role,
  avatarScreenPos,
  micOn,
  camOn,
  screenOn,
  whiteboardOpen,
  onSelectFloor,
  onToggleLock,
  onToggleLofi,
  onWalkToZone,
  onWalkToPeer,
  onToggleFollowPeer,
  onRingPeer,
  onTriggerEmote,
  onToggleFocus,
  onJoinCoFocus,
  onSetCustomStatus,
  onSetStatus,
  onSendChat,
  onKnockZone,
  onRespondKnock,
  onAcceptRing,
  onToggleMic,
  onToggleCam,
  onToggleScreen,
  onOpenWhiteboard,
}: {
  workspaceSlug: string;
  workspaceName: string;
  floors: FloorDTO[];
  zones: MapZone[];
  mapData?: MapData;
  localUser: { name: string; avatar: AvatarAppearance };
  role: Role;
  avatarScreenPos: { x: number; y: number };
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  whiteboardOpen: boolean;
  onSelectFloor: (floorIndex: number) => void;
  onToggleLock: (zoneId: string) => void;
  onToggleLofi: () => void;
  onWalkToZone: (zoneId: string) => void;
  onWalkToPeer: (peer: PeerState) => void;
  onTriggerEmote: (kind: EmoteKind) => void;
  onToggleFocus: () => void;
  onJoinCoFocus: (endsAt: number, peerName: string) => void;
  onSetCustomStatus: (text: string) => void;
  onSetStatus: (status: PresenceStatus) => void;
  onSendChat: (scope: ChatScope, text: string, toActorId?: string) => void;
  onRingPeer: (peer: PeerState) => void;
  onToggleFollowPeer: (peer: PeerState) => void;
  onKnockZone: (zone: MapZone) => void;
  onRespondKnock: (knockId: string, allowed: boolean) => void;
  onAcceptRing: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreen: () => void;
  onOpenWhiteboard: () => void;
}) {
  const {
    selfActorId,
    wsConnected,
    floorIndex,
    activeZone,
    lockedZones,
    peers,
    status,
    customStatus,
    focusRemainingSec,
    lofiEnabled,
    drawerOpen,
    paletteOpen,
    emoteWheelOpen,
    helpOpen,
    chatOpen,
    chatScope,
    dmTargetId,
    chatMessages,
    unreadChat,
    followingActorId,
    incomingRing,
    incomingKnocks,
    bumpedLockedZone,
    collectedIds,
    toasts,
    setDrawerOpen,
    setPaletteOpen,
    setEmoteWheelOpen,
    setHelpOpen,
    setChatOpen,
    setChatScope,
    setIncomingRing,
    setBumpedLockedZone,
    pushToast,
  } = useRoomStore();

  const [paletteQuery, setPaletteQuery] = useState('');
  const [statusDraft, setStatusDraft] = useState(customStatus);
  const [peerSearch, setPeerSearch] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [minimapOpen, setMinimapOpen] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const inLockablePrivate = Boolean(activeZone?.kind === 'private' && activeZone.lockable);
  const isZoneLocked = activeZone ? Boolean(lockedZones[activeZone.id]) : false;
  const canMapmaker = MAPMAKER_ROLES.includes(role);
  const canDashboard = DASHBOARD_ROLES.includes(role);

  const remotePeers = Object.values(peers).filter((p) => p.actorId !== selfActorId);
  const totalOnline = remotePeers.length + 1;
  const zoneNameById = new Map(zones.map((z) => [z.id, z.name]));

  const nowMs = Date.now();
  const filteredPeers = remotePeers.filter((p) => {
    const q = peerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.customStatus.toLowerCase().includes(q) ||
      (p.zoneId && (zoneNameById.get(p.zoneId) ?? '').toLowerCase().includes(q))
    );
  });

  const peersInMyZone = filteredPeers.filter(
    (p) => p.floorIndex === floorIndex && activeZone && p.zoneId === activeZone.id,
  );
  const peersFocused = filteredPeers.filter(
    (p) => !peersInMyZone.includes(p) && p.focusEndsAt && p.focusEndsAt > nowMs,
  );
  const peersOther = filteredPeers.filter(
    (p) => !peersInMyZone.includes(p) && !peersFocused.includes(p),
  );

  useEffect(() => {
    if (chatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen, chatScope, dmTargetId]);

  // Update live minimap canvas when open
  useEffect(() => {
    if (!minimapOpen || !mapData || !minimapRef.current) return;
    const dots: PreviewDot[] = [];
    for (const p of remotePeers) {
      if (p.floorIndex !== floorIndex) continue;
      dots.push({ x: p.x, y: p.y, color: '#34d399' });
    }
    const self = selfActorId ? peers[selfActorId] : null;
    if (self) {
      dots.push({ x: self.x, y: self.y, color: '#f5b942' });
    }
    drawMapPreview(minimapRef.current, mapData, dots);
  }, [minimapOpen, mapData, remotePeers, peers, selfActorId, floorIndex]);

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
        setBumpedLockedZone(null);
        return;
      }
      if (typing) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setEmoteWheelOpen(!emoteWheelOpen);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onToggleFocus();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMinimapOpen((v) => !v);
      } else if (e.key === '?') {
        setHelpOpen(!helpOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    paletteOpen,
    emoteWheelOpen,
    helpOpen,
    setPaletteOpen,
    setEmoteWheelOpen,
    setHelpOpen,
    setBumpedLockedZone,
    onToggleFocus,
  ]);

  const navigableZones = zones.filter((z) => z.kind !== 'spawn');
  const filteredZones = navigableZones.filter((z) =>
    z.name.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );
  const palettePeers = remotePeers.filter((p) =>
    p.name.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );

  const visibleChatMessages = chatMessages.filter((m) => {
    if (chatScope === 'global') return m.scope === 'global';
    if (chatScope === 'zone') {
      return m.scope === 'zone' && (!activeZone || m.zoneId === activeZone.id);
    }
    if (!dmTargetId) return m.scope === 'dm';
    return (
      m.scope === 'dm' &&
      ((m.fromActorId === dmTargetId && m.toActorId === selfActorId) ||
        (m.fromActorId === selfActorId && m.toActorId === dmTargetId))
    );
  });

  const dmTargetPeer = dmTargetId ? peers[dmTargetId] : null;

  const emotes: Array<{
    kind: EmoteKind;
    label: string;
    angle: number;
    accent: string;
    icon: React.ReactNode;
  }> = [
    { kind: 'wave', label: 'Sapa', angle: -90, accent: 'text-gold-300', icon: <IconWave size={18} /> },
    { kind: 'coffee', label: 'Ngopi', angle: 0, accent: 'text-gold-300', icon: <IconCoffee size={18} /> },
    { kind: 'sparkle', label: 'Keren', angle: 90, accent: 'text-mint-400', icon: <IconSparkle size={18} /> },
    { kind: 'celebrate', label: 'Pesta', angle: 180, accent: 'text-rose-400', icon: <IconCelebrate size={18} /> },
  ];

  function handleSubmitChat(e: React.FormEvent) {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    if (chatScope === 'dm' && !dmTargetId) {
      pushToast('Pilih rekan di panel Warga (klik tombol DM) terlebih dahulu.', 'gold');
      return;
    }
    onSendChat(chatScope, text, chatScope === 'dm' ? dmTargetId ?? undefined : undefined);
    setChatDraft('');
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* TOP-LEFT SLIM FLOATING PILL */}
      <div className="pointer-events-auto fixed left-4 top-4 flex flex-wrap items-center gap-1.5 island px-2 py-1.5 text-xs">
        <select
          aria-label="Pilih Lantai"
          value={floorIndex}
          onChange={(e) => onSelectFloor(Number(e.target.value))}
          className="h-8 rounded-xl border border-white/8 bg-ink-950/60 px-2.5 text-xs font-semibold text-fog-50 focus:border-gold-400 focus:outline-none"
        >
          {floors.map((f) => (
            <option key={f.id} value={f.floorIndex}>
              {f.name}
            </option>
          ))}
        </select>

        <div
          className={`flex h-8 items-center gap-2 rounded-xl border px-3 font-semibold ${
            activeZone?.kind === 'private'
              ? 'border-cyan-400/35 bg-cyan-400/12 text-cyan-400'
              : activeZone?.kind === 'focus'
                ? 'border-gold-400/35 bg-gold-400/12 text-gold-300'
                : 'border-white/8 bg-white/4 text-fog-200'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              activeZone?.kind === 'private'
                ? 'bg-cyan-400 shadow-[0_0_8px_#4fd1e8]'
                : activeZone?.kind === 'focus'
                  ? 'bg-gold-400 shadow-[0_0_8px_#f5b942]'
                  : 'bg-mint-400 shadow-[0_0_8px_#34d399]'
            }`}
          />
          <span>{activeZone?.name ?? workspaceName}</span>
        </div>

        {inLockablePrivate && activeZone && (
          <button
            type="button"
            onClick={() => onToggleLock(activeZone.id)}
            aria-label={isZoneLocked ? 'Buka kunci ruangan' : 'Kunci ruangan'}
            className={`flex h-8 items-center gap-1.5 rounded-xl border px-2.5 font-semibold transition-all ${
              isZoneLocked
                ? 'border-rose-400/45 bg-rose-400/15 text-rose-400'
                : 'border-white/8 bg-white/4 text-fog-200 hover:bg-white/10'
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
          className={`flex h-8 items-center gap-1.5 rounded-xl border px-2.5 font-semibold transition-all ${
            lofiEnabled
              ? 'border-mint-400/45 bg-mint-400/15 text-mint-400 shadow-[0_0_16px_-6px_rgba(52,211,153,0.6)]'
              : 'border-white/8 bg-white/4 text-fog-400 hover:text-fog-200'
          }`}
        >
          <IconHeadphones size={14} />
          <span className="hidden md:inline">Lo-Fi</span>
        </button>

        {collectedIds.length > 0 && (
          <div
            title="Koleksi Harta Karun Kantor"
            className="flex h-8 items-center gap-1.5 rounded-xl border border-gold-400/35 bg-gold-400/12 px-2.5 font-pixel text-[10px] text-gold-300"
          >
            <IconTrophy size={13} />
            <span>{collectedIds.length}/4</span>
          </div>
        )}
      </div>

      {/* TOP-CENTER DYNAMIC ISLAND */}
      <div className="pointer-events-auto fixed left-1/2 top-4 -translate-x-1/2 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label="Buka pencarian cepat Command Palette"
          className={`island flex h-11 items-center gap-3 px-4 text-xs text-fog-200 transition-all hover:border-gold-400/40 ${
            focusRemainingSec > 0 ? 'glow-gold' : ''
          }`}
        >
          {focusRemainingSec > 0 ? (
            <span className="flex items-center gap-1.5 font-semibold text-gold-300">
              <span className="h-2 w-2 rounded-full bg-gold-400 animate-pulse-soft" />
              <IconTimer size={14} />
              <span className="font-mono">{formatClock(focusRemainingSec)}</span>
              <span className="text-fog-500">·</span>
            </span>
          ) : null}
          {followingActorId && peers[followingActorId] ? (
            <span className="font-semibold text-mint-400">
              Mengikuti {peers[followingActorId].name} ·
            </span>
          ) : null}
          <IconSearch size={14} className="text-fog-400" />
          <span className="hidden sm:inline text-fog-400">Cari rekan atau zona...</span>
          <kbd className="kbd">⌘K</kbd>
        </button>

        {/* INCOMING RING BANNER */}
        {incomingRing && (
          <div className="island glow-gold flex items-center gap-3 px-4 py-2.5 text-xs animate-fade-up">
            <IconBell size={14} className="text-gold-300" />
            <span className="font-semibold text-gold-300">
              {incomingRing.fromName} memanggil Anda ke {incomingRing.zoneName}
            </span>
            <button
              type="button"
              onClick={onAcceptRing}
              className="btn-gold h-7 px-2.5 text-[11px]"
            >
              Hampiri
            </button>
            <button
              type="button"
              onClick={() => setIncomingRing(null)}
              className="text-fog-400 hover:text-fog-50"
            >
              Abaikan
            </button>
          </div>
        )}

        {/* LOCKED ROOM BUMP PROMPT */}
        {bumpedLockedZone && (
          <div className="island flex items-center gap-3 border-rose-400/50 px-4 py-2.5 text-xs animate-fade-up">
            <IconLock size={14} className="text-rose-400" />
            <span className="text-fog-50">
              <strong>{bumpedLockedZone.name}</strong> sedang terkunci.
            </span>
            <button
              type="button"
              onClick={() => onKnockZone(bumpedLockedZone)}
              className="btn-gold h-7 px-2.5 text-[11px]"
            >
              Ketuk Pintu
            </button>
            <button
              type="button"
              onClick={() => setBumpedLockedZone(null)}
              className="text-fog-400 hover:text-fog-50"
            >
              ✕
            </button>
          </div>
        )}

        {/* INCOMING KNOCK REQUESTS */}
        {incomingKnocks.map((k) => (
          <div
            key={k.knockId}
            className="island flex items-center gap-3 border-cyan-400/45 px-4 py-2.5 text-xs animate-fade-up"
          >
            <span className="text-fog-50">
              <strong>{k.fromName}</strong> mengetuk pintu ruangan.
            </span>
            <button
              type="button"
              onClick={() => onRespondKnock(k.knockId, true)}
              className="rounded-lg bg-mint-500 px-2.5 py-1 text-[11px] font-bold text-ink-950 hover:bg-mint-400"
            >
              Izinkan
            </button>
            <button
              type="button"
              onClick={() => onRespondKnock(k.knockId, false)}
              className="btn-ghost h-7 px-2.5 text-[11px]"
            >
              Tolak
            </button>
          </div>
        ))}
      </div>

      {/* TOP-RIGHT QUICK TOOLBAR */}
      <div className="pointer-events-auto fixed right-4 top-4 flex items-center gap-1.5 island p-1.5">
        {canDashboard && (
          <Link
            to={`/dashboard/${workspaceSlug}`}
            className="flex h-8 items-center rounded-xl border border-white/8 bg-white/4 px-3 text-xs font-semibold text-fog-200 transition-colors hover:border-gold-400/40 hover:text-gold-300"
          >
            Dashboard
          </Link>
        )}
        {mapData && (
          <button
            type="button"
            onClick={() => setMinimapOpen((v) => !v)}
            aria-label="Tampilkan atau sembunyikan Minimap (M)"
            title="Minimap (M)"
            className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
              minimapOpen
                ? 'bg-mint-400/20 text-mint-400 border border-mint-400/40'
                : 'text-fog-400 hover:bg-white/8 hover:text-fog-50'
            }`}
          >
            <IconCompass size={16} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setHelpOpen(!helpOpen)}
          aria-label="Pintasan keyboard"
          title="Pintasan (?)"
          className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
            helpOpen ? 'bg-white/10 text-fog-50' : 'text-fog-400 hover:bg-white/8 hover:text-fog-50'
          }`}
        >
          <IconHelp size={16} />
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(!drawerOpen)}
          aria-label="Buka atau tutup daftar warga"
          className={`flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
            drawerOpen
              ? 'bg-gradient-to-b from-gold-300 to-gold-400 text-ink-950 shadow-sm'
              : 'border border-white/8 bg-white/4 text-fog-200 hover:bg-white/10'
          }`}
        >
          <IconUsers size={14} />
          <span>{totalOnline}</span>
        </button>
      </div>

      {/* LIVE MINIMAP POPOVER */}
      {minimapOpen && mapData && (
        <div
          aria-label="Peta Mini Kantor"
          style={{ right: drawerOpen ? '20rem' : '1rem' }}
          className="pointer-events-auto fixed bottom-22 z-20 island w-56 overflow-hidden p-2 animate-fade-up"
        >
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10px]">
            <span className="font-bold uppercase tracking-wider text-fog-400">
              Minimap • Lt. {floorIndex + 1}
            </span>
            <span className="flex items-center gap-2 text-fog-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-gold-400" />
                Kamu
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-mint-400" />
                Tim
              </span>
            </span>
          </div>
          <canvas
            ref={minimapRef}
            width={440}
            height={280}
            className="pixelated block w-full aspect-[44/28] rounded-lg border border-white/8"
          />
        </div>
      )}

      {/* COLLAPSIBLE RIGHT DRAWER ("Warga") */}
      {drawerOpen && (
        <aside
          aria-label="Warga terhubung"
          className="pointer-events-auto fixed right-4 top-16 bottom-22 flex w-72 flex-col island overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-white/6 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-fog-50">Warga Terhubung</span>
              <span className="rounded-full bg-mint-400/15 px-2 py-0.5 text-[10px] font-bold text-mint-400">
                {totalOnline}
              </span>
              <span
                title={wsConnected ? 'Tersinkron langsung' : 'Menyambung ulang...'}
                className={`h-2 w-2 rounded-full ${
                  wsConnected ? 'bg-mint-400 animate-pulse-soft' : 'bg-gold-400 animate-pulse'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg px-2 py-0.5 text-[11px] text-fog-400 hover:bg-white/6 hover:text-fog-50"
            >
              Tutup
            </button>
          </div>

          {/* Local status + search */}
          <div className="border-b border-white/6 p-3 space-y-2">
            <select
              aria-label="Status kehadiran"
              value={status}
              onChange={(e) => onSetStatus(e.target.value as PresenceStatus)}
              className="input h-8 text-xs"
            >
              <option value="available">Tersedia (Available)</option>
              <option value="focus">Fokus (Quiet)</option>
              <option value="busy">Sibuk (Do Not Disturb)</option>
              <option value="away">Sedang Pergi (Away)</option>
            </select>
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
              <button type="submit" className="btn-ghost h-8 px-2.5 text-xs">
                Set
              </button>
            </form>
            {remotePeers.length > 0 && (
              <input
                value={peerSearch}
                onChange={(e) => setPeerSearch(e.target.value)}
                placeholder="Cari rekan atau status..."
                className="input h-8 text-xs"
              />
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
            {/* Di Zonamu */}
            <div>
              <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-fog-500">
                Di Zonamu
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5 rounded-xl border border-gold-400/20 bg-gold-400/6 p-2">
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
                  <StatusDot status={status} />
                </div>

                {peersInMyZone.map((peer) => (
                  <PeerCard
                    key={peer.actorId}
                    peer={peer}
                    zoneLabel={peer.zoneId ? zoneNameById.get(peer.zoneId) : undefined}
                    following={followingActorId === peer.actorId}
                    onRing={() => onRingPeer(peer)}
                    onDm={() => setChatScope('dm', peer.actorId)}
                    onFollow={() => onToggleFollowPeer(peer)}
                    onJoinFocus={
                      peer.focusEndsAt && peer.focusEndsAt > nowMs
                        ? () => onJoinCoFocus(peer.focusEndsAt!, peer.name)
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            {peersFocused.length > 0 && (
              <div>
                <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-gold-400">
                  Sedang Co-Focus
                </div>
                <div className="space-y-1.5">
                  {peersFocused.map((peer) => (
                    <PeerCard
                      key={peer.actorId}
                      peer={peer}
                      zoneLabel={peer.zoneId ? zoneNameById.get(peer.zoneId) : undefined}
                      following={followingActorId === peer.actorId}
                      onRing={() => onRingPeer(peer)}
                      onDm={() => setChatScope('dm', peer.actorId)}
                      onFollow={() => onToggleFollowPeer(peer)}
                      onJoinFocus={
                        peer.focusEndsAt && peer.focusEndsAt > nowMs
                          ? () => onJoinCoFocus(peer.focusEndsAt!, peer.name)
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {peersOther.length > 0 && (
              <div>
                <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-fog-500">
                  Rekan Lainnya
                </div>
                <div className="space-y-1.5">
                  {peersOther.map((peer) => (
                    <PeerCard
                      key={peer.actorId}
                      peer={peer}
                      zoneLabel={peer.zoneId ? zoneNameById.get(peer.zoneId) : undefined}
                      following={followingActorId === peer.actorId}
                      onRing={() => onRingPeer(peer)}
                      onDm={() => setChatScope('dm', peer.actorId)}
                      onFollow={() => onToggleFollowPeer(peer)}
                    />
                  ))}
                </div>
              </div>
            )}

            {remotePeers.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/10 bg-ink-950/35 p-3.5 text-center text-[11px] leading-relaxed text-fog-400">
                Bagikan link <span className="font-mono text-gold-300">/room/{workspaceSlug}</span>{' '}
                agar rekan bergabung real-time!
              </div>
            )}
          </div>
        </aside>
      )}

      {/* FLOATING CHAT PANEL */}
      {chatOpen && (
        <section
          aria-label="Obrolan kantor"
          className="pointer-events-auto fixed bottom-22 left-4 flex h-84 w-80 flex-col island overflow-hidden animate-fade-up"
        >
          <div className="flex items-center justify-between border-b border-white/6 px-3 py-2">
            <div className="flex gap-1 rounded-xl bg-ink-950/60 p-0.5 text-[11px] font-semibold">
              {(['global', 'zone', 'dm'] as ChatScope[]).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setChatScope(sc)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition-all ${
                    chatScope === sc
                      ? 'bg-gold-400 text-ink-950 shadow-sm'
                      : 'text-fog-400 hover:text-fog-50'
                  }`}
                >
                  {sc === 'global' ? 'Kantor' : sc === 'zone' ? 'Zona' : 'DM'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="flex h-6 w-6 items-center justify-center rounded-lg text-xs text-fog-400 hover:bg-white/8 hover:text-fog-50"
            >
              ✕
            </button>
          </div>

          {chatScope === 'dm' && (
            <div className="border-b border-white/6 bg-ink-950/50 px-3 py-1.5 text-[11px] text-fog-300">
              {dmTargetPeer ? (
                <span>
                  Pesan privat dengan <strong className="text-gold-300">{dmTargetPeer.name}</strong>
                </span>
              ) : (
                <span className="text-fog-400">Pilih tombol DM pada rekan di panel Warga.</span>
              )}
            </div>
          )}

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            {visibleChatMessages.map((m) => {
              const mine = m.fromActorId === selfActorId;
              return (
                <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <span className="mb-0.5 px-1 text-[10px] text-fog-400">
                    {mine ? 'Kamu' : m.fromName}
                    {m.scope === 'zone' && m.zoneName ? ` · ${m.zoneName}` : ''}
                  </span>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 leading-relaxed ${
                      mine
                        ? 'border border-gold-400/35 bg-gold-400/18 text-fog-50'
                        : 'border border-white/8 bg-white/6 text-fog-200'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              );
            })}
            {visibleChatMessages.length === 0 && (
              <div className="py-10 text-center text-[11px] text-fog-500">
                Belum ada pesan di saluran ini.
              </div>
            )}
          </div>

          <form onSubmit={handleSubmitChat} className="flex gap-1.5 border-t border-white/6 p-2">
            <input
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder={
                chatScope === 'dm'
                  ? dmTargetPeer
                    ? `Kirim DM ke ${dmTargetPeer.name}...`
                    : 'Pilih rekan di Warga...'
                  : chatScope === 'zone'
                    ? `Pesan ke ${activeZone?.name ?? 'zona'}...`
                    : 'Pesan ke seluruh kantor...'
              }
              maxLength={400}
              className="input h-8 text-xs"
            />
            <button type="submit" className="btn-gold h-8 px-3 text-xs">
              Kirim
            </button>
          </form>
        </section>
      )}

      {/* BOTTOM-CENTER ERGONOMIC DOCK */}
      <nav
        aria-label="Kontrol ruang kantor"
        className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 island px-2.5 py-2"
      >
        <DockButton
          icon={micOn ? <IconMic size={17} /> : <IconMicOff size={17} />}
          label={micOn ? 'Mic Aktif' : 'Mic Mati'}
          active={micOn}
          onClick={onToggleMic}
        />
        <DockButton
          icon={<IconVideo size={17} />}
          label="Kamera"
          active={camOn}
          onClick={onToggleCam}
        />
        <DockButton
          icon={<IconScreen size={17} />}
          label="Layar"
          active={screenOn}
          highlight="gold"
          onClick={onToggleScreen}
        />
        <DockButton
          icon={<IconBoard size={17} />}
          label="Papan"
          active={whiteboardOpen}
          onClick={onOpenWhiteboard}
        />
        <div className="mx-1.5 h-7 w-px bg-white/8" />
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
          active={chatOpen}
          badge={unreadChat > 0 ? unreadChat : undefined}
          onClick={() => setChatOpen(!chatOpen)}
        />
        {canMapmaker && (
          <Link
            to={`/studio/${workspaceSlug}`}
            aria-label="Buka PlayWorks Studio Mapmaker"
            className="flex min-w-13 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[10px] font-semibold text-fog-200 transition-all hover:bg-white/8 hover:text-gold-300"
          >
            <IconMap size={17} />
            <span>Studio</span>
          </Link>
        )}
      </nav>

      {/* IN-WORLD RADIAL EMOTE WHEEL WITH ILLUSTRATED ICONS */}
      {emoteWheelOpen && (
        <div
          style={{
            left: Math.max(108, Math.min(window.innerWidth - 108, avatarScreenPos.x)),
            top: Math.max(108, Math.min(window.innerHeight - 140, avatarScreenPos.y)),
          }}
          className="pointer-events-auto fixed -translate-x-1/2 -translate-y-1/2"
          role="menu"
          aria-label="Menu emote cepat"
        >
          <div className="relative h-40 w-40 rounded-full border border-gold-400/35 bg-ink-900/75 shadow-2xl backdrop-blur-xl">
            <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/10" />
            <button
              type="button"
              onClick={() => setEmoteWheelOpen(false)}
              aria-label="Tutup menu emote"
              className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-ink-800 text-xs text-fog-400 transition-colors hover:bg-ink-700 hover:text-fog-50"
            >
              ✕
            </button>
            {emotes.map((em) => {
              const rad = (em.angle * Math.PI) / 180;
              const rx = Math.cos(rad) * 52;
              const ry = Math.sin(rad) * 52;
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
                  className={`group absolute left-1/2 top-1/2 flex h-12 w-12 flex-col items-center justify-center gap-0.5 rounded-full border border-white/12 bg-ink-850/95 shadow-lg transition-all hover:scale-110 hover:border-gold-400/70 ${em.accent}`}
                >
                  {em.icon}
                  <span className="text-[8px] font-bold uppercase tracking-wide text-fog-200">
                    {em.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* COMMAND PALETTE (⌘K) */}
      {paletteOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-start justify-center bg-ink-950/65 pt-24 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPaletteOpen(false);
          }}
        >
          <div className="island w-full max-w-md overflow-hidden p-3 animate-fade-up">
            <div className="flex items-center gap-2.5 border-b border-white/8 px-1 pb-2.5">
              <IconSearch size={16} className="text-gold-400" />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Berjalan ke rekan kerja atau ruangan..."
                className="w-full bg-transparent text-sm text-fog-50 placeholder:text-fog-500 focus:outline-none"
              />
              <kbd className="kbd">ESC</kbd>
            </div>
            <div className="mt-2 max-h-72 overflow-y-auto space-y-1">
              {palettePeers.length > 0 && (
                <>
                  <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-fog-500">
                    Rekan Online
                  </div>
                  {palettePeers.map((p) => (
                    <button
                      key={p.actorId}
                      type="button"
                      onClick={() => {
                        onWalkToPeer(p);
                        setPaletteOpen(false);
                        setPaletteQuery('');
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-white/6"
                    >
                      <span className="flex items-center gap-2 font-semibold text-fog-50">
                        <StatusDot status={p.status} />
                        {p.name}
                      </span>
                      <span className="text-[10px] font-semibold text-mint-400">Hampiri →</span>
                    </button>
                  ))}
                </>
              )}
              <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-fog-500">
                Zona Kantor
              </div>
              {filteredZones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    onWalkToZone(z.id);
                    setPaletteOpen(false);
                    setPaletteQuery('');
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-white/6"
                >
                  <span className="font-semibold text-fog-50">{z.name}</span>
                  <span className="chip text-[10px] uppercase">{z.kind}</span>
                </button>
              ))}
              {filteredZones.length === 0 && palettePeers.length === 0 && (
                <div className="py-6 text-center text-xs text-fog-400">
                  Tidak ada rekan atau zona yang cocok.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HELP POPOVER (?) */}
      {helpOpen && (
        <div className="pointer-events-auto fixed right-4 top-16 z-30 w-68 island p-4 text-xs space-y-2.5 animate-fade-up">
          <div className="flex items-center justify-between font-bold text-fog-50">
            <span>Pintasan Keyboard</span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="text-fog-400 hover:text-fog-50"
            >
              ✕
            </button>
          </div>
          <ul className="space-y-2 text-fog-200">
            <li className="flex items-center justify-between">
              <span>Jalan</span>
              <kbd className="kbd">WASD / Panah</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Jalan otomatis</span>
              <kbd className="kbd">Klik Lantai</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Duduk / Interaksi</span>
              <kbd className="kbd">E</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Emote Radial</span>
              <kbd className="kbd">Space</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Fokus 25m</span>
              <kbd className="kbd">F</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Peta Mini</span>
              <kbd className="kbd">M</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Cari & Pindah</span>
              <kbd className="kbd">⌘K / Ctrl+K</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Zoom Kamera</span>
              <kbd className="kbd">+ / - / Scroll</kbd>
            </li>
          </ul>
        </div>
      )}

      {/* TOAST STACK */}
      <div className="pointer-events-none fixed bottom-22 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`island px-4 py-2 text-xs font-medium shadow-lg animate-fade-up ${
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

function StatusDot({ status }: { status: PresenceStatus }) {
  return (
    <span
      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
        status === 'available'
          ? 'bg-mint-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
          : status === 'focus'
            ? 'bg-gold-400 shadow-[0_0_8px_rgba(245,185,66,0.65)]'
            : status === 'busy'
              ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.65)]'
              : 'bg-fog-500'
      }`}
    />
  );
}

function PeerCard({
  peer,
  zoneLabel,
  following,
  onRing,
  onDm,
  onFollow,
  onJoinFocus,
}: {
  peer: PeerState;
  zoneLabel?: string;
  following: boolean;
  onRing: () => void;
  onDm: () => void;
  onFollow: () => void;
  onJoinFocus?: () => void;
}) {
  return (
    <div className="group rounded-xl border border-white/6 bg-ink-950/45 p-2.5 space-y-2 transition-colors hover:border-white/14">
      <div className="flex items-center gap-2.5">
        <PixelAvatarBadge appearance={peer.avatar} size={32} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-fog-50">{peer.name}</div>
          <div className="truncate text-[11px] text-fog-400">
            {peer.customStatus || zoneLabel || `Lantai ${peer.floorIndex + 1}`}
          </div>
        </div>
        <StatusDot status={peer.status} />
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onRing}
          title="Panggil rekan ke mejamu"
          className="flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-white/8 bg-white/4 px-2 text-[10px] font-semibold text-fog-200 transition-colors hover:border-gold-400/50 hover:text-gold-300"
        >
          <IconBell size={11} />
          <span>Panggil</span>
        </button>
        <button
          type="button"
          onClick={onDm}
          title="Kirim pesan pribadi (DM)"
          className="flex h-7 items-center justify-center gap-1 rounded-lg border border-white/8 bg-white/4 px-2 text-[10px] font-semibold text-fog-200 transition-colors hover:border-gold-400/50 hover:text-gold-300"
        >
          <IconChat size={11} />
          <span>DM</span>
        </button>
        <button
          type="button"
          onClick={onFollow}
          title={following ? 'Berhenti mengikuti' : 'Ikuti langkah rekan'}
          className={`flex h-7 items-center justify-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition-colors ${
            following
              ? 'border-mint-400/50 bg-mint-400/15 text-mint-400'
              : 'border-white/8 bg-white/4 text-fog-200 hover:border-mint-400/40'
          }`}
        >
          <IconFollow size={11} />
          <span>{following ? 'Stop' : 'Ikuti'}</span>
        </button>
        {onJoinFocus && (
          <button
            type="button"
            onClick={onJoinFocus}
            title="Ikut Co-Focus"
            className="flex h-7 items-center justify-center gap-1 rounded-lg border border-gold-400/40 bg-gold-400/15 px-2 text-[10px] font-semibold text-gold-300 hover:bg-gold-400/25"
          >
            <IconTimer size={11} />
          </button>
        )}
      </div>
    </div>
  );
}

function DockButton({
  icon,
  label,
  active,
  highlight,
  badge,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  highlight?: 'gold';
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`relative flex min-w-13 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[10px] font-semibold transition-all ${
        active && highlight === 'gold'
          ? 'bg-gradient-to-b from-gold-300 to-gold-400 text-ink-950 shadow-[0_6px_18px_-6px_rgba(245,185,66,0.75)]'
          : active
            ? 'border border-gold-400/40 bg-white/10 text-gold-300'
            : 'text-fog-200 hover:bg-white/8 hover:text-fog-50'
      }`}
    >
      {icon}
      <span>{label}</span>
      {active && (
        <span
          className={`absolute -bottom-0.5 h-0.5 w-4 rounded-full ${
            highlight === 'gold' ? 'bg-ink-950/60' : 'bg-gold-400'
          }`}
        />
      )}
      {badge !== undefined && (
        <span className="absolute right-1.5 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-400 px-1 text-[9px] font-bold text-ink-950 shadow">
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </button>
  );
}

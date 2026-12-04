import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  DEFAULT_AVATAR,
  createBasicLayout,
  type AvatarAppearance,
  type FloorDTO,
  type MapData,
  type PresenceStatus,
  type Role,
  type RoomInfoResponse,
} from '@playworks/shared';
import { api, ApiClientError } from '../../lib/api';
import { ambientAudio } from '../../engine/audio';
import { createOfficeEngine, type EmoteKind, type OfficeEngine } from '../../engine/world';
import { BrandMark } from '../../components/ui/Primitives';
import { OfficeHud } from '../../components/hud/OfficeHud';
import { AvatarCustomizer } from './AvatarCustomizer';
import { useRoomStore } from './roomStore';

interface ActiveIdentity {
  name: string;
  avatar: AvatarAppearance;
  role: Role;
}

export function RoomPage() {
  const { slug = '' } = useParams();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<OfficeEngine | null>(null);

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [roomInfo, setRoomInfo] = useState<RoomInfoResponse | null>(null);
  const [identity, setIdentity] = useState<ActiveIdentity | null>(null);
  const [floors, setFloors] = useState<FloorDTO[]>([]);
  const [mapData, setMapData] = useState<MapData | null>(null);
  const [avatarScreenPos, setAvatarScreenPos] = useState({ x: 640, y: 360 });

  // Join form state
  const [guestName, setGuestName] = useState('');
  const [guestPassword, setGuestPassword] = useState('');
  const [guestAvatar, setGuestAvatar] = useState<AvatarAppearance>({ ...DEFAULT_AVATAR });
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const store = useRoomStore();

  const loadRoomMap = useCallback(async (targetSlug: string, floorIdx = 0) => {
    try {
      const [{ floors: floorList }, floorRes] = await Promise.all([
        api.floors.list(targetSlug),
        api.floors.get(targetSlug, floorIdx),
      ]);
      setFloors(floorList);
      setMapData(floorRes.map);
      useRoomStore.getState().setFloor(floorRes.floor.floorIndex, floorRes.floor.name);
    } catch (err) {
      if (import.meta.env.DEV) {
        setFloors([{ id: 'local-0', floorIndex: 0, name: 'Lt. 1', updatedAt: new Date().toISOString() }]);
        setMapData(createBasicLayout());
        useRoomStore.getState().setFloor(0, 'Lt. 1');
        return;
      }
      throw err;
    }
  }, []);

  // Initial room fetch
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFatalError(null);
    setIdentity(null);
    setMapData(null);

    api.rooms
      .info(slug)
      .then(async (info) => {
        if (!active) return;
        setRoomInfo(info);
        if (info.me) {
          const id: ActiveIdentity =
            info.me.kind === 'member'
              ? { name: info.me.user.name, avatar: info.me.user.avatar, role: info.me.role }
              : { name: info.me.name, avatar: info.me.avatar, role: 'guest' };
          setIdentity(id);
          await loadRoomMap(slug, 0);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
          setFatalError(`Kantor "${slug}" tidak ditemukan.`);
        } else if (import.meta.env.DEV) {
          // Offline dev fallback so the office engine can be previewed cleanly
          setRoomInfo({
            slug,
            name: 'PlayWorks Demo Office',
            allowGuests: true,
            requiresPassword: false,
            me: null,
          });
        } else {
          setFatalError(err instanceof Error ? err.message : 'Gagal memuat kantor.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      ambientAudio.stopLoFi();
    };
  }, [slug, loadRoomMap]);

  // Mount Canvas 2D engine once loading finishes and map & identity & canvas DOM are ready
  useEffect(() => {
    if (loading || !mapData || !identity || !canvasRef.current) return;
    const engine = createOfficeEngine(canvasRef.current, mapData, {
      onZoneChange: (_zones, primary) => {
        useRoomStore.getState().setActiveZone(primary);
      },
      onPortalEnter: (portal) => {
        const targetIdx = portal.target?.floorIndex ?? 1;
        const exists = floors.some((f) => f.floorIndex === targetIdx);
        if (exists) {
          void handleSelectFloor(targetIdx);
        } else {
          useRoomStore
            .getState()
            .pushToast('Lantai 2 belum dibuat — aktifkan di Dashboard > Tata Ruang (paket Pro).', 'gold');
        }
      },
      onInteractObject: (obj) => {
        if (obj.kind === 'bulletin_board') {
          useRoomStore
            .getState()
            .pushToast(String(obj.props?.message ?? 'Papan pengumuman kantor.'), 'info');
        } else if (obj.kind === 'whiteboard') {
          useRoomStore
            .getState()
            .pushToast('Whiteboard kolaboratif hadir di Fase 3!', 'gold');
        } else if (obj.kind === 'coffee_machine') {
          engine.showEmote('coffee');
          useRoomStore.getState().pushToast('Secangkir kopi panas siap menemani sprint!', 'mint');
        }
      },
      onCollectibleFound: (cid, label) => {
        useRoomStore.getState().addCollectible(cid);
        useRoomStore.getState().pushToast(`Koleksi ditemukan: ${label}!`, 'gold');
      },
      onLocalScreenPos: (x, y) => {
        setAvatarScreenPos((prev) =>
          Math.abs(prev.x - x) > 4 || Math.abs(prev.y - y) > 4 ? { x, y } : prev,
        );
      },
    });

    engine.setLocalIdentity({
      name: identity.name,
      avatar: identity.avatar,
      status: useRoomStore.getState().status,
      customStatus: useRoomStore.getState().customStatus,
    });
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [loading, mapData, identity]); // eslint-disable-line react-hooks/exhaustive-deps

  // Co-Focus Pomodoro 1-second ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      const s = useRoomStore.getState();
      if (s.focusRemainingSec > 0) {
        const finished = s.tickFocus();
        const nextSec = useRoomStore.getState().focusRemainingSec;
        engineRef.current?.setFocusAura(nextSec > 0, nextSec);
        if (finished) {
          ambientAudio.playFocusChime();
          s.pushToast('Sesi Fokus 25m selesai! Yuk rehat 5 menit di Breakout Lounge.', 'mint');
          engineRef.current?.showEmote('celebrate');
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleGuestJoin(e: React.FormEvent) {
    e.preventDefault();
    if (guestName.trim().length < 2) {
      setJoinError('Masukkan nama minimal 2 karakter.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const res = await api.rooms.joinGuest(slug, {
        name: guestName.trim(),
        avatar: guestAvatar,
        password: guestPassword || undefined,
      });
      setIdentity({ name: res.name, avatar: res.avatar, role: 'guest' });
      await loadRoomMap(slug, 0);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setJoinError(err.message);
      } else if (import.meta.env.DEV) {
        setIdentity({ name: guestName.trim(), avatar: guestAvatar, role: 'owner' });
        setFloors([{ id: 'local-0', floorIndex: 0, name: 'Lt. 1', updatedAt: new Date().toISOString() }]);
        setMapData(createBasicLayout());
      } else {
        setJoinError('Gagal masuk ke ruangan.');
      }
    } finally {
      setJoining(false);
    }
  }

  async function handleSelectFloor(targetIdx: number) {
    try {
      const res = await api.floors.get(slug, targetIdx);
      setMapData(res.map);
      store.setFloor(res.floor.floorIndex, res.floor.name);
      store.pushToast(`Berpindah ke ${res.floor.name}`, 'info');
    } catch {
      store.pushToast('Lantai tidak tersedia.', 'danger');
    }
  }

  const handleToggleFocus = useCallback(() => {
    const s = useRoomStore.getState();
    if (s.focusRemainingSec > 0) {
      s.stopFocus();
      engineRef.current?.setFocusAura(false, 0);
      engineRef.current?.setLocalIdentity({
        name: identity?.name ?? 'Anda',
        avatar: identity?.avatar ?? DEFAULT_AVATAR,
        status: 'available',
      });
      s.pushToast('Mode Fokus dihentikan.', 'info');
    } else {
      s.startFocus(25);
      engineRef.current?.setFocusAura(true, 25 * 60);
      engineRef.current?.setLocalIdentity({
        name: identity?.name ?? 'Anda',
        avatar: identity?.avatar ?? DEFAULT_AVATAR,
        status: 'focus',
      });
      s.pushToast('Mode Co-Focus 25 menit aktif! Audio luar diredam.', 'gold');
    }
  }, [identity]);

  function handleToggleLock(zoneId: string) {
    const locked = store.toggleZoneLock(zoneId);
    engineRef.current?.setRoomLocked(zoneId, locked);
    store.pushToast(
      locked ? 'Ruangan dikunci — tamu luar perlu mengetuk.' : 'Kunci ruangan dibuka.',
      locked ? 'gold' : 'mint',
    );
  }

  function handleToggleLofi() {
    const next = !store.lofiEnabled;
    ambientAudio.toggleLoFi(next);
    store.setLofiEnabled(next);
    store.pushToast(next ? 'Suara ambient Lo-Fi aktif.' : 'Suara ambient Lo-Fi dimatikan.', 'info');
  }

  function handleTriggerEmote(kind: EmoteKind) {
    engineRef.current?.showEmote(kind);
    if (kind === 'celebrate') {
      engineRef.current?.showBubble('Deploy sukses!', 3200);
    }
  }

  function handleSetCustomStatus(text: string) {
    store.setCustomStatus(text);
    if (identity) {
      engineRef.current?.setLocalIdentity({
        name: identity.name,
        avatar: identity.avatar,
        status: store.status,
        customStatus: text,
      });
    }
    if (text) engineRef.current?.showBubble(text, 3500);
  }

  function handleSetStatus(next: PresenceStatus) {
    store.setStatus(next);
    if (identity) {
      engineRef.current?.setLocalIdentity({
        name: identity.name,
        avatar: identity.avatar,
        status: next,
        customStatus: store.customStatus,
      });
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-ink-900 text-sm text-fog-400">
        Memuat ruang kantor...
      </div>
    );
  }

  if (fatalError || !roomInfo) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-ink-900 p-6 text-center">
        <BrandMark />
        <p className="text-sm text-fog-200">{fatalError ?? 'Ruang kantor tidak tersedia.'}</p>
        <Link to="/" className="btn-gold">
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  // PRE-JOIN SCREEN (Guest or Login)
  if (!identity || !mapData) {
    return (
      <div className="flex min-h-full items-center justify-center bg-ink-900 p-4">
        <div className="island w-full max-w-lg p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <BrandMark />
            <Link to="/" className="text-xs text-fog-400 hover:text-fog-50">
              ← Beranda
            </Link>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-gold-400">
              Masuk Kantor Virtual
            </div>
            <h1 className="mt-1 text-2xl font-bold text-fog-50">{roomInfo.name}</h1>
            <p className="mt-1 text-xs text-fog-400">
              Pilih karakter pixel-art Anda lalu masuk ke ruang kerja.
            </p>
          </div>

          <AvatarCustomizer value={guestAvatar} onChange={setGuestAvatar} />

          {roomInfo.allowGuests ? (
            <form onSubmit={handleGuestJoin} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-fog-400">Nama Tampilan</label>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Contoh: Arif Kurniawan"
                  className="input"
                />
              </div>

              {roomInfo.requiresPassword && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-fog-400">
                    Password Ruangan
                  </label>
                  <input
                    required
                    type="password"
                    value={guestPassword}
                    onChange={(e) => setGuestPassword(e.target.value)}
                    placeholder="Masukkan password dari admin"
                    className="input"
                  />
                </div>
              )}

              {joinError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs text-rose-400">
                  {joinError}
                </div>
              )}

              <button type="submit" disabled={joining} className="btn-gold w-full">
                {joining ? 'Memasuki Kantor...' : 'Masuk sebagai Tamu (Tanpa Login)'}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-gold-400/35 bg-gold-400/10 p-3 text-xs text-gold-300">
              Kantor ini membatasi akses tamu. Silakan masuk dengan akun anggota Anda.
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-line" />
            <span className="text-[11px] text-fog-500">atau anggota kantor</span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <div className="flex gap-2">
            <a
              href={`/api/auth/google?redirect=${encodeURIComponent(`/room/${slug}`)}`}
              className="btn-ghost flex-1 text-xs"
            >
              Masuk dengan Google
            </a>
            <Link to="/dashboard" className="btn-ghost text-xs">
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-ink-900">
      <canvas ref={canvasRef} className="block h-full w-full cursor-pointer pixelated" />
      <OfficeHud
        workspaceSlug={slug}
        workspaceName={roomInfo.name}
        floors={floors}
        zones={mapData.zones}
        localUser={{ name: identity.name, avatar: identity.avatar }}
        role={identity.role}
        avatarScreenPos={avatarScreenPos}
        onSelectFloor={handleSelectFloor}
        onToggleLock={handleToggleLock}
        onToggleLofi={handleToggleLofi}
        onWalkToZone={(zid) => {
          const ok = engineRef.current?.walkToZone(zid);
          if (ok) store.pushToast('Berjalan menuju zona...', 'info');
        }}
        onTriggerEmote={handleTriggerEmote}
        onToggleFocus={handleToggleFocus}
        onSetCustomStatus={handleSetCustomStatus}
        onSetStatus={handleSetStatus}
      />
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  DEFAULT_AVATAR,
  createBasicLayout,
  type AvatarAppearance,
  type ChatScope,
  type FloorDTO,
  type MapData,
  type MapZone,
  type PeerState,
  type PresenceStatus,
  type Role,
  type RoomInfoResponse,
  type WhiteboardStroke,
} from '@playworks/shared';
import { api, ApiClientError } from '../../lib/api';
import { connectOfficeWs, type OfficeWsClient } from '../../lib/wsClient';
import {
  LiveKitSpatialController,
  computeSpatialLinks,
  type VideoTileState,
} from '../../lib/livekitSpatial';
import { ambientAudio } from '../../engine/audio';
import { createOfficeEngine, type EmoteKind, type OfficeEngine } from '../../engine/world';
import { BrandMark } from '../../components/ui/Primitives';
import { OfficeHud } from '../../components/hud/OfficeHud';
import { MediaOverlay } from '../../components/hud/MediaOverlay';
import { WhiteboardModal } from '../../components/hud/WhiteboardModal';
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
  const wsRef = useRef<OfficeWsClient | null>(null);
  const lkRef = useRef<LiveKitSpatialController | null>(null);

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [roomInfo, setRoomInfo] = useState<RoomInfoResponse | null>(null);
  const [identity, setIdentity] = useState<ActiveIdentity | null>(null);
  const [floors, setFloors] = useState<FloorDTO[]>([]);
  const [mapData, setMapData] = useState<MapData | null>(null);
  const [currentFloorIdx, setCurrentFloorIdx] = useState(0);
  const [avatarScreenPos, setAvatarScreenPos] = useState({ x: 640, y: 360 });

  // LiveKit media UI state
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [videos, setVideos] = useState<VideoTileState[]>([]);

  // Collaborative Whiteboard state
  const [wbOpen, setWbOpen] = useState(false);
  const [wbBoardId, setWbBoardId] = useState('board_sprint');
  const [wbTitle, setWbTitle] = useState('Papan Tulis Kolaborasi');
  const [wbStrokesByBoard, setWbStrokesByBoard] = useState<Record<string, WhiteboardStroke[]>>({});

  // Join form state
  const [guestName, setGuestName] = useState('');
  const [guestPassword, setGuestPassword] = useState('');
  const [guestAvatar, setGuestAvatar] = useState<AvatarAppearance>({ ...DEFAULT_AVATAR });
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const refreshSpatialLinks = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !mapData) return;
    const pos = eng.getLocalPos();
    const s = useRoomStore.getState();
    const links = computeSpatialLinks(
      {
        x: pos.x,
        y: pos.y,
        zoneId: pos.zoneId,
        quietMode: s.status === 'focus' || s.focusRemainingSec > 0,
      },
      Object.values(s.peers),
      mapData.zones,
      currentFloorIdx,
      s.selfActorId,
    );
    eng.setConnectedAudioPeers(new Set(links.keys()));
    lkRef.current?.updateSpatialLinks(links);
  }, [mapData, currentFloorIdx]);

  const loadRoomMap = useCallback(async (targetSlug: string, floorIdx = 0) => {
    try {
      const [{ floors: floorList }, floorRes] = await Promise.all([
        api.floors.list(targetSlug),
        api.floors.get(targetSlug, floorIdx),
      ]);
      setFloors(floorList);
      setMapData(floorRes.map);
      setCurrentFloorIdx(floorRes.floor.floorIndex);
      useRoomStore.getState().setFloor(floorRes.floor.floorIndex, floorRes.floor.name);
    } catch (err) {
      if (import.meta.env.DEV) {
        setFloors([{ id: 'local-0', floorIndex: 0, name: 'Lt. 1', updatedAt: new Date().toISOString() }]);
        setMapData(createBasicLayout());
        setCurrentFloorIdx(0);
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
    useRoomStore.getState().resetRoomRuntime();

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

  const handleSelectFloor = useCallback(
    async (targetIdx: number) => {
      try {
        const res = await api.floors.get(slug, targetIdx);
        setMapData(res.map);
        setCurrentFloorIdx(res.floor.floorIndex);
        useRoomStore.getState().setFloor(res.floor.floorIndex, res.floor.name);
        useRoomStore.getState().pushToast(`Berpindah ke ${res.floor.name}`, 'info');
      } catch {
        useRoomStore.getState().pushToast('Lantai tidak tersedia.', 'danger');
      }
    },
    [slug],
  );

  const openWhiteboard = useCallback((boardId: string, title: string) => {
    setWbBoardId(boardId);
    setWbTitle(title);
    setWbOpen(true);
    wsRef.current?.send({ type: 'wb_request', boardId });
  }, []);

  // LiveKit Spatial Controller lifecycle per workspace + floor
  useEffect(() => {
    if (loading || !identity || !mapData) return;
    const ctrl = new LiveKitSpatialController(slug, currentFloorIdx, (st) => {
      setMicOn(st.micOn);
      setCamOn(st.camOn);
      setScreenOn(st.screenOn);
      setVideos(st.videos);
    });
    lkRef.current = ctrl;
    return () => {
      ctrl.disconnect();
      lkRef.current = null;
      setMicOn(false);
      setCamOn(false);
      setScreenOn(false);
      setVideos([]);
    };
  }, [loading, identity, mapData, slug, currentFloorIdx]);

  // Mount Canvas 2D engine once loading finishes and map & identity & canvas DOM are ready
  useEffect(() => {
    if (loading || !mapData || !identity || !canvasRef.current) return;
    const engine = createOfficeEngine(canvasRef.current, mapData, {
      onZoneChange: (_zones, primary) => {
        useRoomStore.getState().setActiveZone(primary);
        refreshSpatialLinks();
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
          const bid = String(obj.props?.boardId ?? obj.id);
          openWhiteboard(bid, bid === 'board_sprint' ? 'Papan Tulis — Ruang Sprint Alpha' : 'Papan Tulis — Pods');
        } else if (obj.kind === 'coffee_machine') {
          engine.showEmote('coffee');
          wsRef.current?.send({ type: 'emote', emote: 'coffee' });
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
      onLocalMove: (pos) => {
        wsRef.current?.send({
          type: 'move',
          x: pos.x,
          y: pos.y,
          facing: pos.facing,
          sitting: pos.sitting,
          zoneId: pos.zoneId,
        });
        refreshSpatialLinks();
      },
      onManualInput: () => {
        if (useRoomStore.getState().followingActorId) {
          useRoomStore.getState().setFollowingActorId(null);
        }
      },
      onLockedZoneBump: (zone) => {
        useRoomStore.getState().setBumpedLockedZone(zone);
      },
    });

    const s = useRoomStore.getState();
    engine.setLocalIdentity({
      name: identity.name,
      avatar: identity.avatar,
      status: s.status,
      customStatus: s.customStatus,
    });
    engine.setLockedZones(s.lockedZones);
    engine.setAllowedLockedZones(s.allowedLockedZones);
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [loading, mapData, identity, floors, handleSelectFloor, openWhiteboard, refreshSpatialLinks]);

  // Connect WebSocket for live multiplayer & whiteboard sync
  useEffect(() => {
    if (loading || !identity || !mapData) return;

    const client = connectOfficeWs(slug, currentFloorIdx, {
      onStatusChange: (connected) => {
        useRoomStore.getState().setWsConnected(connected);
        if (connected && engineRef.current) {
          const pos = engineRef.current.getLocalPos();
          client.send({
            type: 'move',
            x: pos.x,
            y: pos.y,
            facing: pos.facing,
            sitting: pos.sitting,
            zoneId: pos.zoneId,
          });
          const s = useRoomStore.getState();
          client.send({
            type: 'status',
            status: s.status,
            customStatus: s.customStatus,
            focusEndsAt: s.focusEndsAt,
          });
        }
      },
      onMessage: (msg) => {
        const s = useRoomStore.getState();
        const eng = engineRef.current;

        switch (msg.type) {
          case 'snapshot': {
            s.setSelfActorId(msg.selfActorId);
            s.setPeersSnapshot(msg.peers);
            s.setLockedZones(msg.lockedZones);
            s.setAllowedLockedZones(msg.allowedLockedZones);
            s.setChatHistory(msg.chatHistory);

            eng?.clearRemotes();
            eng?.setLockedZones(msg.lockedZones);
            eng?.setAllowedLockedZones(msg.allowedLockedZones);
            for (const p of msg.peers) {
              if (p.actorId === msg.selfActorId || p.floorIndex !== currentFloorIdx) continue;
              eng?.upsertRemote({
                id: p.actorId,
                name: p.name,
                avatar: p.avatar,
                x: p.x,
                y: p.y,
                facing: p.facing,
                sitting: p.sitting,
                status: p.status,
                customStatus: p.customStatus,
                focusEndsAt: p.focusEndsAt,
              });
            }
            refreshSpatialLinks();
            break;
          }

          case 'peer_join': {
            s.upsertPeer(msg.peer);
            if (msg.peer.actorId !== s.selfActorId && msg.peer.floorIndex === currentFloorIdx) {
              eng?.upsertRemote({
                id: msg.peer.actorId,
                name: msg.peer.name,
                avatar: msg.peer.avatar,
                x: msg.peer.x,
                y: msg.peer.y,
                facing: msg.peer.facing,
                sitting: msg.peer.sitting,
                status: msg.peer.status,
                customStatus: msg.peer.customStatus,
                focusEndsAt: msg.peer.focusEndsAt,
              });
              s.pushToast(`${msg.peer.name} bergabung ke kantor.`, 'mint');
              refreshSpatialLinks();
            }
            break;
          }

          case 'peer_leave': {
            const departing = s.peers[msg.actorId];
            s.removePeer(msg.actorId);
            eng?.removeRemote(msg.actorId);
            refreshSpatialLinks();
            if (departing && msg.actorId !== s.selfActorId) {
              s.pushToast(`${departing.name} keluar dari kantor.`, 'info');
            }
            break;
          }

          case 'peer_move': {
            s.updatePeerMove(msg.actorId, {
              x: msg.x,
              y: msg.y,
              facing: msg.facing,
              sitting: msg.sitting,
              zoneId: msg.zoneId,
            });
            const peer = useRoomStore.getState().peers[msg.actorId];
            if (peer && msg.actorId !== s.selfActorId && peer.floorIndex === currentFloorIdx) {
              eng?.upsertRemote({
                id: peer.actorId,
                name: peer.name,
                avatar: peer.avatar,
                x: msg.x,
                y: msg.y,
                facing: msg.facing,
                sitting: msg.sitting,
                status: peer.status,
                customStatus: peer.customStatus,
                focusEndsAt: peer.focusEndsAt,
              });
              refreshSpatialLinks();
              if (s.followingActorId === msg.actorId) {
                eng?.walkToTile(Math.floor(msg.x), Math.floor(msg.y));
              }
            }
            break;
          }

          case 'peer_status': {
            s.updatePeerStatus(msg.actorId, {
              status: msg.status,
              customStatus: msg.customStatus,
              focusEndsAt: msg.focusEndsAt,
            });
            const peer = useRoomStore.getState().peers[msg.actorId];
            if (peer && msg.actorId !== s.selfActorId && peer.floorIndex === currentFloorIdx) {
              eng?.upsertRemote({
                id: peer.actorId,
                name: peer.name,
                avatar: peer.avatar,
                x: peer.x,
                y: peer.y,
                facing: peer.facing,
                sitting: peer.sitting,
                status: msg.status,
                customStatus: msg.customStatus,
                focusEndsAt: msg.focusEndsAt,
              });
            }
            break;
          }

          case 'peer_emote': {
            eng?.showRemoteEmote(msg.actorId, msg.emote);
            break;
          }

          case 'peer_bubble': {
            eng?.showRemoteBubble(msg.actorId, msg.text);
            break;
          }

          case 'zone_lock_update': {
            s.setZoneLocked(msg.zoneId, msg.locked);
            eng?.setRoomLocked(msg.zoneId, msg.locked);
            if (!msg.locked && s.bumpedLockedZone?.id === msg.zoneId) {
              s.setBumpedLockedZone(null);
            }
            s.pushToast(
              msg.locked
                ? `Ruangan dikunci oleh ${msg.byName}.`
                : `Kunci ruangan dibuka oleh ${msg.byName}.`,
              msg.locked ? 'gold' : 'mint',
            );
            break;
          }

          case 'knock_request': {
            s.pushKnock({
              knockId: msg.knockId,
              zoneId: msg.zoneId,
              fromActorId: msg.fromActorId,
              fromName: msg.fromName,
            });
            ambientAudio.playFocusChime();
            break;
          }

          case 'knock_result': {
            if (msg.allowed) {
              s.grantLockedZonePass(msg.zoneId);
              eng?.setAllowedLockedZones(useRoomStore.getState().allowedLockedZones);
              s.pushToast(`${msg.byName} mengizinkan Anda masuk!`, 'mint');
              eng?.walkToZone(msg.zoneId);
            } else {
              s.setBumpedLockedZone(null);
              s.pushToast(`${msg.byName} belum dapat membuka pintu ruangan saat ini.`, 'danger');
            }
            break;
          }

          case 'ring_incoming': {
            s.setIncomingRing({
              fromActorId: msg.fromActorId,
              fromName: msg.fromName,
              floorIndex: msg.floorIndex,
              x: msg.x,
              y: msg.y,
              zoneName: msg.zoneName,
            });
            ambientAudio.playFocusChime();
            break;
          }

          case 'chat_message': {
            s.appendChatMessage(msg.message);
            if (msg.message.fromActorId !== s.selfActorId) {
              eng?.showRemoteBubble(msg.message.fromActorId, msg.message.text.slice(0, 36), 3600);
            }
            break;
          }

          case 'wb_snapshot': {
            setWbStrokesByBoard((prev) => ({ ...prev, [msg.boardId]: msg.strokes }));
            break;
          }

          case 'wb_stroke': {
            setWbStrokesByBoard((prev) => ({
              ...prev,
              [msg.boardId]: [...(prev[msg.boardId] ?? []), msg.stroke],
            }));
            break;
          }

          case 'wb_clear': {
            setWbStrokesByBoard((prev) => ({ ...prev, [msg.boardId]: [] }));
            s.pushToast(`Papan tulis dibersihkan oleh ${msg.byName}.`, 'info');
            break;
          }

          case 'map_updated': {
            if (msg.floorIndex === currentFloorIdx) {
              setMapData(msg.map);
              s.pushToast(`Tata ruang diperbarui oleh ${msg.byName}!`, 'gold');
            }
            break;
          }

          case 'error': {
            s.pushToast(msg.message, 'danger');
            break;
          }
        }
      },
    });

    wsRef.current = client;
    return () => {
      client.close();
      wsRef.current = null;
    };
  }, [loading, identity, mapData, slug, currentFloorIdx, refreshSpatialLinks]);

  // Co-Focus Pomodoro 1-second ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      const s = useRoomStore.getState();
      if (s.focusEndsAt) {
        const finished = s.tickFocus();
        const nextSec = useRoomStore.getState().focusRemainingSec;
        engineRef.current?.setFocusAura(nextSec > 0, nextSec);
        if (finished) {
          ambientAudio.playFocusChime();
          s.pushToast('Sesi Fokus 25m selesai! Yuk rehat 5 menit di Breakout Lounge.', 'mint');
          engineRef.current?.showEmote('celebrate');
          wsRef.current?.send({
            type: 'status',
            status: 'available',
            customStatus: useRoomStore.getState().customStatus,
            focusEndsAt: null,
          });
          wsRef.current?.send({ type: 'emote', emote: 'celebrate' });
          refreshSpatialLinks();
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [refreshSpatialLinks]);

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

  async function handleToggleMic() {
    try {
      const active = await lkRef.current?.toggleMic();
      useRoomStore.getState().pushToast(active ? 'Mikrofon aktif.' : 'Mikrofon dimatikan.', active ? 'mint' : 'info');
    } catch {
      useRoomStore
        .getState()
        .pushToast('LiveKit SFU belum terhubung — jalankan "npm run livekit" atau cek izin mikrofon.', 'gold');
    }
  }

  async function handleToggleCam() {
    try {
      const active = await lkRef.current?.toggleCamera();
      useRoomStore.getState().pushToast(active ? 'Kamera aktif.' : 'Kamera dimatikan.', active ? 'mint' : 'info');
    } catch {
      useRoomStore
        .getState()
        .pushToast('LiveKit SFU belum terhubung — jalankan "npm run livekit" atau cek izin kamera.', 'gold');
    }
  }

  async function handleToggleScreen() {
    try {
      const active = await lkRef.current?.toggleScreenShare();
      useRoomStore
        .getState()
        .pushToast(active ? 'Berbagi layar dimulai.' : 'Berbagi layar dihentikan.', active ? 'gold' : 'info');
    } catch {
      useRoomStore
        .getState()
        .pushToast('Gagal berbagi layar — pastikan LiveKit SFU aktif & izin layar diberikan.', 'gold');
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
      wsRef.current?.send({
        type: 'status',
        status: 'available',
        customStatus: s.customStatus,
        focusEndsAt: null,
      });
      refreshSpatialLinks();
      s.pushToast('Mode Fokus dihentikan.', 'info');
    } else {
      const endsAt = s.startFocus(25);
      engineRef.current?.setFocusAura(true, 25 * 60);
      engineRef.current?.setLocalIdentity({
        name: identity?.name ?? 'Anda',
        avatar: identity?.avatar ?? DEFAULT_AVATAR,
        status: 'focus',
      });
      wsRef.current?.send({
        type: 'status',
        status: 'focus',
        customStatus: s.customStatus,
        focusEndsAt: endsAt,
      });
      refreshSpatialLinks();
      s.pushToast('Mode Co-Focus 25 menit aktif! Audio luar diredam.', 'gold');
    }
  }, [identity, refreshSpatialLinks]);

  function handleJoinCoFocus(endsAt: number, peerName: string) {
    const s = useRoomStore.getState();
    s.startFocusUntil(endsAt);
    const rem = useRoomStore.getState().focusRemainingSec;
    engineRef.current?.setFocusAura(rem > 0, rem);
    wsRef.current?.send({
      type: 'status',
      status: 'focus',
      customStatus: s.customStatus,
      focusEndsAt: endsAt,
    });
    refreshSpatialLinks();
    s.pushToast(`Timer Co-Focus disinkronkan dengan ${peerName}!`, 'gold');
  }

  function handleToggleLock(zoneId: string) {
    const currentlyLocked = Boolean(useRoomStore.getState().lockedZones[zoneId]);
    const nextLocked = !currentlyLocked;
    wsRef.current?.send({ type: 'zone_lock', zoneId, locked: nextLocked });
    if (!useRoomStore.getState().wsConnected) {
      useRoomStore.getState().setZoneLocked(zoneId, nextLocked);
      engineRef.current?.setRoomLocked(zoneId, nextLocked);
    }
  }

  function handleToggleLofi() {
    const s = useRoomStore.getState();
    const next = !s.lofiEnabled;
    ambientAudio.toggleLoFi(next);
    s.setLofiEnabled(next);
    s.pushToast(next ? 'Suara ambient Lo-Fi aktif.' : 'Suara ambient Lo-Fi dimatikan.', 'info');
  }

  function handleTriggerEmote(kind: EmoteKind) {
    engineRef.current?.showEmote(kind);
    wsRef.current?.send({ type: 'emote', emote: kind });
    if (kind === 'celebrate') {
      engineRef.current?.showBubble('Deploy sukses!', 3200);
      wsRef.current?.send({ type: 'bubble', text: 'Deploy sukses!' });
    }
  }

  function handleSetCustomStatus(text: string) {
    const s = useRoomStore.getState();
    s.setCustomStatus(text);
    if (identity) {
      engineRef.current?.setLocalIdentity({
        name: identity.name,
        avatar: identity.avatar,
        status: s.status,
        customStatus: text,
      });
    }
    wsRef.current?.send({
      type: 'status',
      status: s.status,
      customStatus: text,
      focusEndsAt: s.focusEndsAt,
    });
    if (text) {
      engineRef.current?.showBubble(text, 3500);
      wsRef.current?.send({ type: 'bubble', text });
    }
  }

  function handleSetStatus(next: PresenceStatus) {
    const s = useRoomStore.getState();
    s.setStatus(next);
    if (identity) {
      engineRef.current?.setLocalIdentity({
        name: identity.name,
        avatar: identity.avatar,
        status: next,
        customStatus: s.customStatus,
      });
    }
    wsRef.current?.send({
      type: 'status',
      status: next,
      customStatus: s.customStatus,
      focusEndsAt: s.focusEndsAt,
    });
    refreshSpatialLinks();
  }

  function handleSendChat(scope: ChatScope, text: string, toActorId?: string) {
    const activeZone = useRoomStore.getState().activeZone;
    wsRef.current?.send({
      type: 'chat_send',
      scope,
      text,
      toActorId,
      zoneId: activeZone?.id,
      zoneName: activeZone?.name,
    });
    engineRef.current?.showBubble(text.slice(0, 36), 3400);
  }

  function handleRingPeer(peer: PeerState) {
    const activeZone = useRoomStore.getState().activeZone;
    wsRef.current?.send({
      type: 'ring_user',
      toActorId: peer.actorId,
      zoneName: activeZone?.name ?? 'Area Kantor',
    });
    useRoomStore.getState().pushToast(`Memanggil ${peer.name}...`, 'gold');
  }

  function handleToggleFollowPeer(peer: PeerState) {
    const s = useRoomStore.getState();
    if (s.followingActorId === peer.actorId) {
      s.setFollowingActorId(null);
      s.pushToast(`Berhenti mengikuti ${peer.name}.`, 'info');
      return;
    }
    s.setFollowingActorId(peer.actorId);
    s.pushToast(`Mengikuti ${peer.name} (tekan WASD untuk batal).`, 'mint');
    if (peer.floorIndex !== currentFloorIdx) {
      void handleSelectFloor(peer.floorIndex);
    } else {
      engineRef.current?.walkToTile(Math.floor(peer.x), Math.floor(peer.y));
    }
  }

  function handleWalkToPeer(peer: PeerState) {
    if (peer.floorIndex !== currentFloorIdx) {
      void handleSelectFloor(peer.floorIndex);
      return;
    }
    engineRef.current?.walkToTile(Math.floor(peer.x), Math.floor(peer.y));
    useRoomStore.getState().pushToast(`Menghampiri ${peer.name}...`, 'info');
  }

  function handleKnockZone(zone: MapZone) {
    wsRef.current?.send({ type: 'zone_knock', zoneId: zone.id });
    useRoomStore.getState().setBumpedLockedZone(null);
    useRoomStore.getState().pushToast(`Mengetuk pintu ${zone.name}...`, 'gold');
  }

  function handleRespondKnock(knockId: string, allowed: boolean) {
    wsRef.current?.send({ type: 'knock_response', knockId, allowed });
    useRoomStore.getState().removeKnock(knockId);
  }

  function handleAcceptRing() {
    const ring = useRoomStore.getState().incomingRing;
    if (!ring) return;
    useRoomStore.getState().setIncomingRing(null);
    if (ring.floorIndex !== currentFloorIdx) {
      void handleSelectFloor(ring.floorIndex);
    } else {
      engineRef.current?.walkToTile(Math.floor(ring.x), Math.floor(ring.y));
    }
    useRoomStore.getState().pushToast(`Menuju lokasi ${ring.fromName}...`, 'mint');
  }

  function handleCommitWbStroke(boardId: string, stroke: WhiteboardStroke) {
    setWbStrokesByBoard((prev) => ({
      ...prev,
      [boardId]: [...(prev[boardId] ?? []), stroke],
    }));
    wsRef.current?.send({ type: 'wb_stroke', boardId, stroke });
  }

  function handleClearWb(boardId: string) {
    setWbStrokesByBoard((prev) => ({ ...prev, [boardId]: [] }));
    wsRef.current?.send({ type: 'wb_clear', boardId });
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

  if (!identity || !mapData) {
    return (
      <div className="relative flex min-h-full items-center justify-center overflow-hidden p-4">
        <div className="pointer-events-none absolute inset-0 grid-backdrop opacity-50" />
        <div className="island relative w-full max-w-xl p-6 sm:p-8 space-y-6 animate-fade-up">
          <div className="flex items-center justify-between">
            <BrandMark />
            <Link to="/" className="btn-ghost h-8 px-3 text-xs">
              ← Beranda
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="eyebrow">Masuk Kantor Virtual</span>
              <span className="chip text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full bg-mint-400" />
                LiveKit Spatial Audio
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-fog-50 sm:text-3xl">
              {roomInfo.name}
            </h1>
            <p className="text-xs text-fog-400">
              Sesuaikan karakter 16-bit Anda sebelum melangkah ke ruang kerja bersama tim.
            </p>
          </div>

          <AvatarCustomizer value={guestAvatar} onChange={setGuestAvatar} />

          {roomInfo.allowGuests ? (
            <form onSubmit={handleGuestJoin} className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-fog-400">
                  Nama Tampilan
                </label>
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
                  <label className="mb-1.5 block text-xs font-medium text-fog-400">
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

              <button type="submit" disabled={joining} className="btn-gold h-11 w-full">
                {joining ? 'Memasuki Kantor...' : 'Masuk ke Ruang Kantor'}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-gold-400/35 bg-gold-400/10 p-3 text-xs text-gold-300">
              Kantor ini membatasi akses tamu. Silakan masuk dengan akun anggota Anda.
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-white/8" />
            <span className="text-[11px] text-fog-500">atau masuk sebagai anggota</span>
            <div className="h-px flex-1 bg-white/8" />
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
    <div className="relative h-full w-full overflow-hidden bg-ink-950">
      <canvas ref={canvasRef} className="block h-full w-full cursor-pointer pixelated" />
      <MediaOverlay videos={videos} />
      <OfficeHud
        workspaceSlug={slug}
        workspaceName={roomInfo.name}
        floors={floors}
        zones={mapData.zones}
        mapData={mapData}
        localUser={{ name: identity.name, avatar: identity.avatar }}
        role={identity.role}
        avatarScreenPos={avatarScreenPos}
        micOn={micOn}
        camOn={camOn}
        screenOn={screenOn}
        whiteboardOpen={wbOpen}
        onSelectFloor={handleSelectFloor}
        onToggleLock={handleToggleLock}
        onToggleLofi={handleToggleLofi}
        onWalkToZone={(zid) => {
          const ok = engineRef.current?.walkToZone(zid);
          if (ok) useRoomStore.getState().pushToast('Berjalan menuju zona...', 'info');
        }}
        onWalkToPeer={handleWalkToPeer}
        onTriggerEmote={handleTriggerEmote}
        onToggleFocus={handleToggleFocus}
        onJoinCoFocus={handleJoinCoFocus}
        onSetCustomStatus={handleSetCustomStatus}
        onSetStatus={handleSetStatus}
        onSendChat={handleSendChat}
        onRingPeer={handleRingPeer}
        onToggleFollowPeer={handleToggleFollowPeer}
        onKnockZone={handleKnockZone}
        onRespondKnock={handleRespondKnock}
        onAcceptRing={handleAcceptRing}
        onToggleMic={() => void handleToggleMic()}
        onToggleCam={() => void handleToggleCam()}
        onToggleScreen={() => void handleToggleScreen()}
        onOpenWhiteboard={() => {
          const z = useRoomStore.getState().activeZone;
          const bid = z ? `board_${z.id}` : 'board_sprint';
          openWhiteboard(bid, `Papan Tulis — ${z?.name ?? 'Kantor'}`);
        }}
      />
      <WhiteboardModal
        open={wbOpen}
        boardId={wbBoardId}
        title={wbTitle}
        authorName={identity.name}
        strokes={wbStrokesByBoard[wbBoardId] ?? []}
        onClose={() => setWbOpen(false)}
        onCommitStroke={handleCommitWbStroke}
        onClearBoard={handleClearWb}
      />
    </div>
  );
}

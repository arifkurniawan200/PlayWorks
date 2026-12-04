import { create } from 'zustand';
import type {
  ChatMessageDTO,
  ChatScope,
  MapZone,
  PeerState,
  PresenceStatus,
} from '@playworks/shared';

export interface ToastItem {
  id: number;
  message: string;
  tone?: 'info' | 'gold' | 'mint' | 'danger';
}

export interface IncomingRing {
  fromActorId: string;
  fromName: string;
  floorIndex: number;
  x: number;
  y: number;
  zoneName: string;
}

export interface IncomingKnock {
  knockId: string;
  zoneId: string;
  fromActorId: string;
  fromName: string;
}

interface RoomState {
  selfActorId: string | null;
  wsConnected: boolean;
  floorIndex: number;
  floorName: string;
  activeZone: MapZone | null;
  lockedZones: Record<string, boolean>;
  allowedLockedZones: string[];
  peers: Record<string, PeerState>;

  status: PresenceStatus;
  customStatus: string;
  focusEndsAt: number | null;
  focusRemainingSec: number;
  lofiEnabled: boolean;

  drawerOpen: boolean;
  paletteOpen: boolean;
  emoteWheelOpen: boolean;
  helpOpen: boolean;
  chatOpen: boolean;
  chatScope: ChatScope;
  dmTargetId: string | null;
  chatMessages: ChatMessageDTO[];
  unreadChat: number;

  followingActorId: string | null;
  incomingRing: IncomingRing | null;
  incomingKnocks: IncomingKnock[];
  bumpedLockedZone: MapZone | null;
  collectedIds: string[];
  toasts: ToastItem[];

  setSelfActorId: (id: string | null) => void;
  setWsConnected: (ok: boolean) => void;
  setFloor: (index: number, name: string) => void;
  setActiveZone: (zone: MapZone | null) => void;
  setLockedZones: (locked: Record<string, boolean>) => void;
  setZoneLocked: (zoneId: string, locked: boolean) => void;
  setAllowedLockedZones: (ids: string[]) => void;
  grantLockedZonePass: (zoneId: string) => void;

  setPeersSnapshot: (peers: PeerState[]) => void;
  upsertPeer: (peer: PeerState) => void;
  updatePeerMove: (
    actorId: string,
    patch: Pick<PeerState, 'x' | 'y' | 'facing' | 'sitting' | 'zoneId'>,
  ) => void;
  updatePeerStatus: (
    actorId: string,
    patch: Pick<PeerState, 'status' | 'customStatus' | 'focusEndsAt'>,
  ) => void;
  removePeer: (actorId: string) => void;

  setStatus: (status: PresenceStatus) => void;
  setCustomStatus: (text: string) => void;
  startFocusUntil: (endsAt: number) => void;
  startFocus: (minutes?: number) => number;
  stopFocus: () => void;
  tickFocus: () => boolean;
  setLofiEnabled: (on: boolean) => void;

  setDrawerOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setEmoteWheelOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setChatOpen: (open: boolean) => void;
  setChatScope: (scope: ChatScope, dmTargetId?: string | null) => void;
  setChatHistory: (msgs: ChatMessageDTO[]) => void;
  appendChatMessage: (msg: ChatMessageDTO) => void;

  setFollowingActorId: (id: string | null) => void;
  setIncomingRing: (ring: IncomingRing | null) => void;
  pushKnock: (knock: IncomingKnock) => void;
  removeKnock: (knockId: string) => void;
  setBumpedLockedZone: (zone: MapZone | null) => void;
  addCollectible: (id: string) => void;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: number) => void;
  resetRoomRuntime: () => void;
}

let toastSeq = 1;

export const useRoomStore = create<RoomState>((set, get) => ({
  selfActorId: null,
  wsConnected: false,
  floorIndex: 0,
  floorName: 'Lt. 1',
  activeZone: null,
  lockedZones: {},
  allowedLockedZones: [],
  peers: {},

  status: 'available',
  customStatus: '',
  focusEndsAt: null,
  focusRemainingSec: 0,
  lofiEnabled: false,

  drawerOpen: true,
  paletteOpen: false,
  emoteWheelOpen: false,
  helpOpen: false,
  chatOpen: false,
  chatScope: 'global',
  dmTargetId: null,
  chatMessages: [],
  unreadChat: 0,

  followingActorId: null,
  incomingRing: null,
  incomingKnocks: [],
  bumpedLockedZone: null,
  collectedIds: [],
  toasts: [],

  setSelfActorId: (selfActorId) => set({ selfActorId }),
  setWsConnected: (wsConnected) => set({ wsConnected }),
  setFloor: (floorIndex, floorName) => set({ floorIndex, floorName }),
  setActiveZone: (activeZone) => set({ activeZone }),
  setLockedZones: (lockedZones) => set({ lockedZones }),
  setZoneLocked: (zoneId, locked) =>
    set((s) => ({ lockedZones: { ...s.lockedZones, [zoneId]: locked } })),
  setAllowedLockedZones: (allowedLockedZones) => set({ allowedLockedZones }),
  grantLockedZonePass: (zoneId) =>
    set((s) => ({
      allowedLockedZones: s.allowedLockedZones.includes(zoneId)
        ? s.allowedLockedZones
        : [...s.allowedLockedZones, zoneId],
      bumpedLockedZone: s.bumpedLockedZone?.id === zoneId ? null : s.bumpedLockedZone,
    })),

  setPeersSnapshot: (list) => {
    const map: Record<string, PeerState> = {};
    for (const p of list) map[p.actorId] = p;
    set({ peers: map });
  },
  upsertPeer: (peer) =>
    set((s) => ({ peers: { ...s.peers, [peer.actorId]: peer } })),
  updatePeerMove: (actorId, patch) =>
    set((s) => {
      const existing = s.peers[actorId];
      if (!existing) return s;
      return { peers: { ...s.peers, [actorId]: { ...existing, ...patch } } };
    }),
  updatePeerStatus: (actorId, patch) =>
    set((s) => {
      const existing = s.peers[actorId];
      if (!existing) return s;
      return { peers: { ...s.peers, [actorId]: { ...existing, ...patch } } };
    }),
  removePeer: (actorId) =>
    set((s) => {
      const next = { ...s.peers };
      delete next[actorId];
      return {
        peers: next,
        followingActorId: s.followingActorId === actorId ? null : s.followingActorId,
      };
    }),

  setStatus: (status) => set({ status }),
  setCustomStatus: (customStatus) => set({ customStatus }),

  startFocusUntil: (endsAt) => {
    const rem = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    if (rem <= 0) {
      set({ focusEndsAt: null, focusRemainingSec: 0 });
      return;
    }
    set({ focusEndsAt: endsAt, focusRemainingSec: rem, status: 'focus' });
  },

  startFocus: (minutes = 25) => {
    const endsAt = Date.now() + minutes * 60_000;
    set({ focusEndsAt: endsAt, focusRemainingSec: minutes * 60, status: 'focus' });
    return endsAt;
  },

  stopFocus: () =>
    set((s) => ({
      focusEndsAt: null,
      focusRemainingSec: 0,
      status: s.status === 'focus' ? 'available' : s.status,
    })),

  tickFocus: () => {
    const endsAt = get().focusEndsAt;
    if (!endsAt) return false;
    const rem = Math.ceil((endsAt - Date.now()) / 1000);
    if (rem <= 0) {
      set({ focusEndsAt: null, focusRemainingSec: 0, status: 'available' });
      return true;
    }
    set({ focusRemainingSec: rem });
    return false;
  },

  setLofiEnabled: (lofiEnabled) => set({ lofiEnabled }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setEmoteWheelOpen: (emoteWheelOpen) => set({ emoteWheelOpen }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setChatOpen: (chatOpen) =>
    set((s) => ({ chatOpen, unreadChat: chatOpen ? 0 : s.unreadChat })),
  setChatScope: (chatScope, dmTargetId) =>
    set((s) => ({
      chatScope,
      dmTargetId: dmTargetId !== undefined ? dmTargetId : s.dmTargetId,
      chatOpen: true,
      unreadChat: 0,
    })),
  setChatHistory: (chatMessages) => set({ chatMessages }),
  appendChatMessage: (msg) =>
    set((s) => ({
      chatMessages: [...s.chatMessages.slice(-99), msg],
      unreadChat: s.chatOpen ? 0 : s.unreadChat + 1,
    })),

  setFollowingActorId: (followingActorId) => set({ followingActorId }),
  setIncomingRing: (incomingRing) => set({ incomingRing }),
  pushKnock: (knock) =>
    set((s) => ({
      incomingKnocks: [...s.incomingKnocks.filter((k) => k.knockId !== knock.knockId), knock],
    })),
  removeKnock: (knockId) =>
    set((s) => ({
      incomingKnocks: s.incomingKnocks.filter((k) => k.knockId !== knockId),
    })),
  setBumpedLockedZone: (bumpedLockedZone) => set({ bumpedLockedZone }),

  addCollectible: (id) =>
    set((s) => (s.collectedIds.includes(id) ? s : { collectedIds: [...s.collectedIds, id] })),

  pushToast: (message, tone = 'info') => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3800);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  resetRoomRuntime: () =>
    set({
      peers: {},
      lockedZones: {},
      allowedLockedZones: [],
      followingActorId: null,
      incomingRing: null,
      incomingKnocks: [],
      bumpedLockedZone: null,
      wsConnected: false,
    }),
}));

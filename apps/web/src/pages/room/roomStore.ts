import { create } from 'zustand';
import type { MapZone, PresenceStatus } from '@playworks/shared';

export interface ToastItem {
  id: number;
  message: string;
  tone?: 'info' | 'gold' | 'mint' | 'danger';
}

interface RoomState {
  floorIndex: number;
  floorName: string;
  activeZone: MapZone | null;
  lockedZones: Record<string, boolean>;
  status: PresenceStatus;
  customStatus: string;
  focusRemainingSec: number; // 0 = inactive
  lofiEnabled: boolean;
  drawerOpen: boolean;
  paletteOpen: boolean;
  emoteWheelOpen: boolean;
  helpOpen: boolean;
  collectedIds: string[];
  toasts: ToastItem[];

  setFloor: (index: number, name: string) => void;
  setActiveZone: (zone: MapZone | null) => void;
  toggleZoneLock: (zoneId: string) => boolean;
  setStatus: (status: PresenceStatus) => void;
  setCustomStatus: (text: string) => void;
  startFocus: (minutes?: number) => void;
  stopFocus: () => void;
  tickFocus: () => boolean; // returns true when finished
  setLofiEnabled: (on: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setEmoteWheelOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  addCollectible: (id: string) => void;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 1;

export const useRoomStore = create<RoomState>((set, get) => ({
  floorIndex: 0,
  floorName: 'Lt. 1',
  activeZone: null,
  lockedZones: {},
  status: 'available',
  customStatus: '',
  focusRemainingSec: 0,
  lofiEnabled: false,
  drawerOpen: true,
  paletteOpen: false,
  emoteWheelOpen: false,
  helpOpen: false,
  collectedIds: [],
  toasts: [],

  setFloor: (floorIndex, floorName) => set({ floorIndex, floorName }),
  setActiveZone: (activeZone) => set({ activeZone }),

  toggleZoneLock: (zoneId) => {
    const next = !get().lockedZones[zoneId];
    set((s) => ({ lockedZones: { ...s.lockedZones, [zoneId]: next } }));
    return next;
  },

  setStatus: (status) => set({ status }),
  setCustomStatus: (customStatus) => set({ customStatus }),

  startFocus: (minutes = 25) =>
    set({
      focusRemainingSec: minutes * 60,
      status: 'focus',
    }),

  stopFocus: () =>
    set((s) => ({
      focusRemainingSec: 0,
      status: s.status === 'focus' ? 'available' : s.status,
    })),

  tickFocus: () => {
    const cur = get().focusRemainingSec;
    if (cur <= 0) return false;
    if (cur === 1) {
      set({ focusRemainingSec: 0, status: 'available' });
      return true;
    }
    set({ focusRemainingSec: cur - 1 });
    return false;
  },

  setLofiEnabled: (lofiEnabled) => set({ lofiEnabled }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setEmoteWheelOpen: (emoteWheelOpen) => set({ emoteWheelOpen }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),

  addCollectible: (id) =>
    set((s) => (s.collectedIds.includes(id) ? s : { collectedIds: [...s.collectedIds, id] })),

  pushToast: (message, tone = 'info') => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3600);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

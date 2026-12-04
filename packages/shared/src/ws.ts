import type { AvatarAppearance, PresenceStatus, Role } from './api';
import type { Facing, MapData } from './map';

export type EmoteType = 'wave' | 'coffee' | 'sparkle' | 'celebrate';
export type ChatScope = 'global' | 'zone' | 'dm';

export interface PeerState {
  actorId: string;
  kind: 'member' | 'guest';
  role: Role;
  name: string;
  avatar: AvatarAppearance;
  floorIndex: number;
  x: number;
  y: number;
  facing: Facing;
  sitting: boolean;
  zoneId: string | null;
  status: PresenceStatus;
  customStatus: string;
  /** Epoch ms when Co-Focus Pomodoro ends, or null if inactive. */
  focusEndsAt: number | null;
}

export interface ChatMessageDTO {
  id: string;
  scope: ChatScope;
  fromActorId: string;
  fromName: string;
  toActorId?: string;
  zoneId?: string;
  zoneName?: string;
  text: string;
  createdAt: string;
}

export interface HeartbeatPeerDTO {
  actorId: string;
  name: string;
  kind: 'member' | 'guest';
  floorIndex: number;
  x: number;
  y: number;
  zoneId: string | null;
  status: PresenceStatus;
  focusEndsAt: number | null;
}

export interface WorkspaceHeartbeatResponse {
  onlineUsers: number;
  onlineGuests: number;
  peers: HeartbeatPeerDTO[];
  zoneCounts: Record<string, number>;
}

export interface WhiteboardStroke {
  id: string;
  author: string;
  color: string;
  size: number;
  points: Array<[number, number]>;
}

// ------------------------- Client -> Server -------------------------

export type ClientWsMessage =
  | {
      type: 'move';
      x: number;
      y: number;
      facing: Facing;
      sitting: boolean;
      zoneId: string | null;
    }
  | {
      type: 'status';
      status: PresenceStatus;
      customStatus: string;
      focusEndsAt: number | null;
    }
  | { type: 'emote'; emote: EmoteType }
  | { type: 'bubble'; text: string }
  | { type: 'zone_lock'; zoneId: string; locked: boolean }
  | { type: 'zone_knock'; zoneId: string }
  | { type: 'knock_response'; knockId: string; allowed: boolean }
  | { type: 'ring_user'; toActorId: string; zoneName?: string }
  | {
      type: 'chat_send';
      scope: ChatScope;
      text: string;
      toActorId?: string;
      zoneId?: string;
      zoneName?: string;
    }
  | { type: 'wb_request'; boardId: string }
  | { type: 'wb_stroke'; boardId: string; stroke: WhiteboardStroke }
  | { type: 'wb_clear'; boardId: string };

// ------------------------- Server -> Client -------------------------

export type ServerWsMessage =
  | {
      type: 'snapshot';
      selfActorId: string;
      workspace: string;
      floorIndex: number;
      peers: PeerState[];
      lockedZones: Record<string, boolean>;
      allowedLockedZones: string[];
      chatHistory: ChatMessageDTO[];
    }
  | { type: 'peer_join'; peer: PeerState }
  | { type: 'peer_leave'; actorId: string }
  | {
      type: 'peer_move';
      actorId: string;
      x: number;
      y: number;
      facing: Facing;
      sitting: boolean;
      zoneId: string | null;
    }
  | {
      type: 'peer_status';
      actorId: string;
      status: PresenceStatus;
      customStatus: string;
      focusEndsAt: number | null;
    }
  | { type: 'peer_emote'; actorId: string; emote: EmoteType }
  | { type: 'peer_bubble'; actorId: string; text: string }
  | { type: 'zone_lock_update'; zoneId: string; locked: boolean; byName: string }
  | {
      type: 'knock_request';
      knockId: string;
      zoneId: string;
      fromActorId: string;
      fromName: string;
    }
  | {
      type: 'knock_result';
      zoneId: string;
      allowed: boolean;
      byName: string;
    }
  | {
      type: 'ring_incoming';
      fromActorId: string;
      fromName: string;
      floorIndex: number;
      x: number;
      y: number;
      zoneName: string;
    }
  | { type: 'chat_message'; message: ChatMessageDTO }
  | { type: 'wb_snapshot'; boardId: string; strokes: WhiteboardStroke[] }
  | { type: 'wb_stroke'; boardId: string; stroke: WhiteboardStroke }
  | { type: 'wb_clear'; boardId: string; byName: string }
  | { type: 'map_updated'; floorIndex: number; map: MapData; byName: string }
  | { type: 'error'; message: string };

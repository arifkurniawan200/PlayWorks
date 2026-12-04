import type { WebSocket } from 'ws';
import type {
  ChatMessageDTO,
  HeartbeatPeerDTO,
  PeerState,
  ServerWsMessage,
  WhiteboardStroke,
  WorkspaceHeartbeatResponse,
} from '@playworks/shared';

export interface LiveClient {
  connectionId: string;
  workspaceId: string;
  workspaceSlug: string;
  socket: WebSocket;
  peer: PeerState;
  isAlive: boolean;
}

interface PendingKnock {
  knockId: string;
  workspaceId: string;
  floorIndex: number;
  zoneId: string;
  fromActorId: string;
  fromName: string;
  createdAt: number;
}

interface WorkspaceRuntime {
  clients: Map<string, LiveClient>;
  /** floorIndex -> zoneId -> locked */
  lockedZones: Map<number, Set<string>>;
  /** `${floorIndex}:${zoneId}` -> Set<actorId> granted entry via knock approval */
  zonePasses: Map<string, Set<string>>;
  pendingKnocks: Map<string, PendingKnock>;
  chatHistory: ChatMessageDTO[];
  whiteboards: Map<string, WhiteboardStroke[]>;
}

const MAX_CHAT_HISTORY = 50;
const MAX_WB_STROKES = 400;

function passKey(floorIndex: number, zoneId: string): string {
  return `${floorIndex}:${zoneId}`;
}

function sendJson(ws: WebSocket, payload: ServerWsMessage): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

class InMemoryRoomHub {
  private rooms = new Map<string, WorkspaceRuntime>();

  private getOrCreate(workspaceId: string): WorkspaceRuntime {
    let rt = this.rooms.get(workspaceId);
    if (!rt) {
      rt = {
        clients: new Map(),
        lockedZones: new Map(),
        zonePasses: new Map(),
        pendingKnocks: new Map(),
        chatHistory: [],
        whiteboards: new Map(),
      };
      this.rooms.set(workspaceId, rt);
    }
    return rt;
  }

  connect(client: LiveClient): void {
    const rt = this.getOrCreate(client.workspaceId);
    rt.clients.set(client.connectionId, client);
  }

  disconnect(workspaceId: string, connectionId: string): LiveClient | null {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return null;
    const removed = rt.clients.get(connectionId) ?? null;
    if (!removed) return null;
    rt.clients.delete(connectionId);

    // Clean up empty workspace runtime if no clients & no locked zones
    if (rt.clients.size === 0 && rt.lockedZones.size === 0) {
      this.rooms.delete(workspaceId);
    }
    return removed;
  }

  hasOtherConnectionForActor(workspaceId: string, actorId: string): boolean {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return false;
    for (const c of rt.clients.values()) {
      if (c.peer.actorId === actorId) return true;
    }
    return false;
  }

  getPeers(workspaceId: string): PeerState[] {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return [];
    const byActor = new Map<string, PeerState>();
    for (const c of rt.clients.values()) {
      byActor.set(c.peer.actorId, c.peer);
    }
    return Array.from(byActor.values());
  }

  getLockedZonesMap(workspaceId: string, floorIndex: number): Record<string, boolean> {
    const rt = this.rooms.get(workspaceId);
    const set = rt?.lockedZones.get(floorIndex);
    const out: Record<string, boolean> = {};
    if (set) {
      for (const id of set) out[id] = true;
    }
    return out;
  }

  getAllowedLockedZones(workspaceId: string, floorIndex: number, actorId: string): string[] {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return [];
    const out: string[] = [];
    for (const [k, set] of rt.zonePasses.entries()) {
      if (k.startsWith(`${floorIndex}:`) && set.has(actorId)) {
        out.push(k.slice(`${floorIndex}:`.length));
      }
    }
    return out;
  }

  setZoneLocked(
    workspaceId: string,
    floorIndex: number,
    zoneId: string,
    locked: boolean,
  ): void {
    const rt = this.getOrCreate(workspaceId);
    let set = rt.lockedZones.get(floorIndex);
    if (!set) {
      set = new Set();
      rt.lockedZones.set(floorIndex, set);
    }
    const key = passKey(floorIndex, zoneId);
    if (locked) {
      set.add(zoneId);
      // Grant current occupants inside the zone a pass automatically
      const passSet = new Set<string>();
      for (const c of rt.clients.values()) {
        if (c.peer.floorIndex === floorIndex && c.peer.zoneId === zoneId) {
          passSet.add(c.peer.actorId);
        }
      }
      rt.zonePasses.set(key, passSet);
    } else {
      set.delete(zoneId);
      rt.zonePasses.delete(key);
    }
  }

  createKnock(knock: PendingKnock): LiveClient[] {
    const rt = this.getOrCreate(knock.workspaceId);
    rt.pendingKnocks.set(knock.knockId, knock);
    // Prune stale knocks older than 2 minutes
    const cutoff = Date.now() - 120_000;
    for (const [id, item] of rt.pendingKnocks.entries()) {
      if (item.createdAt < cutoff) rt.pendingKnocks.delete(id);
    }
    const recipients: LiveClient[] = [];
    for (const c of rt.clients.values()) {
      if (c.peer.floorIndex === knock.floorIndex && c.peer.zoneId === knock.zoneId) {
        recipients.push(c);
      }
    }
    return recipients;
  }

  resolveKnock(
    workspaceId: string,
    knockId: string,
    allowed: boolean,
  ): PendingKnock | null {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return null;
    const knock = rt.pendingKnocks.get(knockId) ?? null;
    if (!knock) return null;
    rt.pendingKnocks.delete(knockId);
    if (allowed) {
      const key = passKey(knock.floorIndex, knock.zoneId);
      let passSet = rt.zonePasses.get(key);
      if (!passSet) {
        passSet = new Set();
        rt.zonePasses.set(key, passSet);
      }
      passSet.add(knock.fromActorId);
    }
    return knock;
  }

  pushGlobalChat(workspaceId: string, msg: ChatMessageDTO): void {
    const rt = this.getOrCreate(workspaceId);
    rt.chatHistory.push(msg);
    if (rt.chatHistory.length > MAX_CHAT_HISTORY) {
      rt.chatHistory.splice(0, rt.chatHistory.length - MAX_CHAT_HISTORY);
    }
  }

  getChatHistory(workspaceId: string): ChatMessageDTO[] {
    return this.rooms.get(workspaceId)?.chatHistory ?? [];
  }

  getWhiteboardStrokes(workspaceId: string, boardId: string): WhiteboardStroke[] {
    return this.rooms.get(workspaceId)?.whiteboards.get(boardId) ?? [];
  }

  addWhiteboardStroke(workspaceId: string, boardId: string, stroke: WhiteboardStroke): void {
    const rt = this.getOrCreate(workspaceId);
    let list = rt.whiteboards.get(boardId);
    if (!list) {
      list = [];
      rt.whiteboards.set(boardId, list);
    }
    list.push(stroke);
    if (list.length > MAX_WB_STROKES) {
      list.splice(0, list.length - MAX_WB_STROKES);
    }
  }

  clearWhiteboard(workspaceId: string, boardId: string): void {
    this.rooms.get(workspaceId)?.whiteboards.set(boardId, []);
  }

  send(client: LiveClient, msg: ServerWsMessage): void {
    sendJson(client.socket, msg);
  }

  broadcastWorkspace(
    workspaceId: string,
    msg: ServerWsMessage,
    excludeConnectionId?: string,
  ): void {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return;
    for (const c of rt.clients.values()) {
      if (c.connectionId === excludeConnectionId) continue;
      sendJson(c.socket, msg);
    }
  }

  broadcastFloor(
    workspaceId: string,
    floorIndex: number,
    msg: ServerWsMessage,
    excludeConnectionId?: string,
  ): void {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return;
    for (const c of rt.clients.values()) {
      if (c.connectionId === excludeConnectionId) continue;
      if (c.peer.floorIndex !== floorIndex) continue;
      sendJson(c.socket, msg);
    }
  }

  broadcastZone(
    workspaceId: string,
    floorIndex: number,
    zoneId: string,
    msg: ServerWsMessage,
  ): void {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return;
    for (const c of rt.clients.values()) {
      if (c.peer.floorIndex === floorIndex && c.peer.zoneId === zoneId) {
        sendJson(c.socket, msg);
      }
    }
  }

  sendToActor(workspaceId: string, actorId: string, msg: ServerWsMessage): number {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return 0;
    let delivered = 0;
    for (const c of rt.clients.values()) {
      if (c.peer.actorId === actorId) {
        sendJson(c.socket, msg);
        delivered += 1;
      }
    }
    return delivered;
  }

  getWorkspaceCounts(workspaceId: string): { onlineUsers: number; onlineGuests: number } {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return { onlineUsers: 0, onlineGuests: 0 };
    const uniqueActors = new Set<string>();
    const uniqueGuests = new Set<string>();
    for (const c of rt.clients.values()) {
      uniqueActors.add(c.peer.actorId);
      if (c.peer.kind === 'guest') {
        uniqueGuests.add(c.peer.actorId);
      }
    }
    return {
      onlineUsers: uniqueActors.size,
      onlineGuests: uniqueGuests.size,
    };
  }

  isUserOnline(workspaceId: string, userId: string): boolean {
    const rt = this.rooms.get(workspaceId);
    if (!rt) return false;
    for (const c of rt.clients.values()) {
      if (c.peer.kind === 'member' && c.peer.actorId === userId) return true;
    }
    return false;
  }

  getHeartbeat(workspaceId: string): WorkspaceHeartbeatResponse {
    const peers = this.getPeers(workspaceId);
    const zoneCounts: Record<string, number> = {};
    const out: HeartbeatPeerDTO[] = peers.map((p) => {
      if (p.zoneId) {
        zoneCounts[p.zoneId] = (zoneCounts[p.zoneId] ?? 0) + 1;
      }
      return {
        actorId: p.actorId,
        name: p.name,
        kind: p.kind,
        floorIndex: p.floorIndex,
        x: p.x,
        y: p.y,
        zoneId: p.zoneId,
        status: p.status,
        focusEndsAt: p.focusEndsAt,
      };
    });
    const counts = this.getWorkspaceCounts(workspaceId);
    return {
      ...counts,
      peers: out,
      zoneCounts,
    };
  }

  allClients(): LiveClient[] {
    const all: LiveClient[] = [];
    for (const rt of this.rooms.values()) {
      for (const c of rt.clients.values()) all.push(c);
    }
    return all;
  }
}

export const presenceStore = new InMemoryRoomHub();

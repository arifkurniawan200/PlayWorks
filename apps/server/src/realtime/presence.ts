/**
 * In-memory spatial presence store (Redis-ready interface).
 * Tracks connected member & guest counts per workspace.
 * Phase 2 extends this with live avatar coordinates, status, room locks, and knock queues.
 */

export interface PresenceEntry {
  connectionId: string;
  actorId: string;
  kind: 'member' | 'guest';
  floorIndex: number;
}

export interface PresenceStore {
  connect(workspaceId: string, entry: PresenceEntry): void;
  disconnect(workspaceId: string, connectionId: string): void;
  getWorkspaceCounts(workspaceId: string): { onlineUsers: number; onlineGuests: number };
  isUserOnline(workspaceId: string, userId: string): boolean;
}

class InMemoryPresenceStore implements PresenceStore {
  private rooms = new Map<string, Map<string, PresenceEntry>>();

  connect(workspaceId: string, entry: PresenceEntry): void {
    let map = this.rooms.get(workspaceId);
    if (!map) {
      map = new Map();
      this.rooms.set(workspaceId, map);
    }
    map.set(entry.connectionId, entry);
  }

  disconnect(workspaceId: string, connectionId: string): void {
    const map = this.rooms.get(workspaceId);
    if (!map) return;
    map.delete(connectionId);
    if (map.size === 0) {
      this.rooms.delete(workspaceId);
    }
  }

  getWorkspaceCounts(workspaceId: string): { onlineUsers: number; onlineGuests: number } {
    const map = this.rooms.get(workspaceId);
    if (!map) return { onlineUsers: 0, onlineGuests: 0 };
    const uniqueActors = new Set<string>();
    const uniqueGuests = new Set<string>();
    for (const entry of map.values()) {
      uniqueActors.add(`${entry.kind}:${entry.actorId}`);
      if (entry.kind === 'guest') {
        uniqueGuests.add(entry.actorId);
      }
    }
    return {
      onlineUsers: uniqueActors.size,
      onlineGuests: uniqueGuests.size,
    };
  }

  isUserOnline(workspaceId: string, userId: string): boolean {
    const map = this.rooms.get(workspaceId);
    if (!map) return false;
    for (const entry of map.values()) {
      if (entry.kind === 'member' && entry.actorId === userId) return true;
    }
    return false;
  }
}

export const presenceStore: PresenceStore = new InMemoryPresenceStore();

import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { eq } from 'drizzle-orm';
import { WS_PATH } from '@playworks/shared';
import { db } from '../db';
import { workspaces } from '../db/schema';
import {
  SESSION_COOKIE,
  getGuestPassFromToken,
  getUserIdFromToken,
  guestCookieName,
} from '../lib/auth';
import { randomId } from '../lib/crypto';
import { getMemberRole } from '../lib/workspaceData';
import { presenceStore } from './presence';

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  }
  return out;
}

export function attachWebSocketServer(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname !== WS_PATH) {
        socket.destroy();
        return;
      }

      const slug = url.searchParams.get('workspace') ?? '';
      const floorIndex = Math.max(0, Number(url.searchParams.get('floor') ?? 0) || 0);
      if (!slug) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const wsRow = db.select().from(workspaces).where(eq(workspaces.slug, slug)).get();
      if (!wsRow) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      let actor: { kind: 'member' | 'guest'; actorId: string } | null = null;

      const userId = await getUserIdFromToken(cookies[SESSION_COOKIE]);
      if (userId && getMemberRole(wsRow.id, userId)) {
        actor = { kind: 'member', actorId: userId };
      }

      if (!actor) {
        const guest = await getGuestPassFromToken(cookies[guestCookieName(slug)], wsRow.id);
        if (guest) {
          actor = { kind: 'guest', actorId: guest.guestId };
        }
      }

      if (!actor) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        const connectionId = randomId();
        presenceStore.connect(wsRow.id, {
          connectionId,
          actorId: actor.actorId,
          kind: actor.kind,
          floorIndex,
        });

        ws.send(
          JSON.stringify({
            type: 'hello',
            phase: 2,
            workspace: slug,
            floorIndex,
            actor,
          }),
        );

        ws.on('close', () => {
          presenceStore.disconnect(wsRow.id, connectionId);
        });
      });
    } catch {
      socket.destroy();
    }
  });

  return wss;
}

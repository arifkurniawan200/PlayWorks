import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  DASHBOARD_ROLES,
  WS_PATH,
  withinQuota,
  type ChatMessageDTO,
  type PeerState,
} from '@playworks/shared';
import { db } from '../db';
import { users, workspaces } from '../db/schema';
import { getPlanLimits } from '../entitlements';
import {
  SESSION_COOKIE,
  getGuestPassFromToken,
  getUserIdFromToken,
  guestCookieName,
  parseAvatar,
} from '../lib/auth';
import { randomId } from '../lib/crypto';
import { getMemberRole } from '../lib/workspaceData';
import { presenceStore, type LiveClient } from './presence';

const clientMsgSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move'),
    x: z.number().min(0).max(250),
    y: z.number().min(0).max(250),
    facing: z.enum(['down', 'up', 'left', 'right']),
    sitting: z.boolean(),
    zoneId: z.string().max(64).nullable(),
  }),
  z.object({
    type: z.literal('status'),
    status: z.enum(['available', 'busy', 'focus', 'away']),
    customStatus: z.string().max(40),
    focusEndsAt: z.number().int().nullable(),
  }),
  z.object({
    type: z.literal('emote'),
    emote: z.enum(['wave', 'coffee', 'sparkle', 'celebrate']),
  }),
  z.object({
    type: z.literal('bubble'),
    text: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal('zone_lock'),
    zoneId: z.string().min(1).max(64),
    locked: z.boolean(),
  }),
  z.object({
    type: z.literal('zone_knock'),
    zoneId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal('knock_response'),
    knockId: z.string().min(1).max(64),
    allowed: z.boolean(),
  }),
  z.object({
    type: z.literal('ring_user'),
    toActorId: z.string().min(1).max(80),
    zoneName: z.string().max(80).optional(),
  }),
  z.object({
    type: z.literal('chat_send'),
    scope: z.enum(['global', 'zone', 'dm']),
    text: z.string().trim().min(1).max(400),
    toActorId: z.string().max(80).optional(),
    zoneId: z.string().max(64).optional(),
    zoneName: z.string().max(80).optional(),
  }),
  z.object({
    type: z.literal('wb_request'),
    boardId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal('wb_stroke'),
    boardId: z.string().min(1).max(64),
    stroke: z.object({
      id: z.string().min(1).max(64),
      author: z.string().max(60),
      color: z.string().max(24),
      size: z.number().min(1).max(24),
      points: z.array(z.tuple([z.number(), z.number()])).min(1).max(400),
    }),
  }),
  z.object({
    type: z.literal('wb_clear'),
    boardId: z.string().min(1).max(64),
  }),
]);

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

  // 30-second ping/pong keepalive to clean up zombie sockets
  const pingInterval = setInterval(() => {
    for (const client of presenceStore.allClients()) {
      if (!client.isAlive) {
        client.socket.terminate();
        continue;
      }
      client.isAlive = false;
      client.socket.ping();
    }
  }, 30_000);
  wss.on('close', () => clearInterval(pingInterval));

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

      const wsRow = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).get();
      if (!wsRow) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      let initialPeer: PeerState | null = null;

      const userId = await getUserIdFromToken(cookies[SESSION_COOKIE]);
      if (userId) {
        const role = await getMemberRole(wsRow.id, userId);
        const userRow = role
          ? await db.select().from(users).where(eq(users.id, userId)).get()
          : null;
        if (role && userRow) {
          initialPeer = {
            actorId: userRow.id,
            kind: 'member',
            role,
            name: userRow.name,
            avatar: parseAvatar(userRow.avatarJson),
            floorIndex,
            x: 21.5,
            y: 24.5,
            facing: 'up',
            sitting: false,
            zoneId: 'zone_spawn',
            status: 'available',
            customStatus: '',
            focusEndsAt: null,
          };
        }
      }

      if (!initialPeer) {
        const guest = await getGuestPassFromToken(cookies[guestCookieName(slug)], wsRow.id);
        if (guest) {
          initialPeer = {
            actorId: `guest_${guest.guestId}`,
            kind: 'guest',
            role: 'guest',
            name: guest.name,
            avatar: guest.avatar,
            floorIndex,
            x: 21.5,
            y: 24.5,
            facing: 'up',
            sitting: false,
            zoneId: 'zone_spawn',
            status: 'available',
            customStatus: '',
            focusEndsAt: null,
          };
        }
      }

      if (!initialPeer) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      // Enforce concurrent user quota on new unique actors
      const limits = await getPlanLimits(wsRow.planId);
      const counts = presenceStore.getWorkspaceCounts(wsRow.id);
      const alreadyConnected = presenceStore.hasOtherConnectionForActor(wsRow.id, initialPeer.actorId);
      if (!alreadyConnected && !withinQuota(limits, 'maxConcurrentUsers', counts.onlineUsers, 1)) {
        socket.write('HTTP/1.1 402 Payment Required\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        const client: LiveClient = {
          connectionId: randomId(),
          workspaceId: wsRow.id,
          workspaceSlug: slug,
          socket: ws,
          peer: initialPeer!,
          isAlive: true,
        };

        presenceStore.connect(client);

        // 1. Send immediate state snapshot to newly joined client
        presenceStore.send(client, {
          type: 'snapshot',
          selfActorId: client.peer.actorId,
          workspace: slug,
          floorIndex,
          peers: presenceStore.getPeers(wsRow.id),
          lockedZones: presenceStore.getLockedZonesMap(wsRow.id, floorIndex),
          allowedLockedZones: presenceStore.getAllowedLockedZones(
            wsRow.id,
            floorIndex,
            client.peer.actorId,
          ),
          chatHistory: presenceStore.getChatHistory(wsRow.id),
        });

        // 2. Notify all other clients in workspace
        presenceStore.broadcastWorkspace(
          wsRow.id,
          { type: 'peer_join', peer: client.peer },
          client.connectionId,
        );

        ws.on('pong', () => {
          client.isAlive = true;
        });

        ws.on('message', (rawBuf) => {
          let rawObj: unknown;
          try {
            rawObj = JSON.parse(rawBuf.toString());
          } catch {
            return;
          }
          const parsed = clientMsgSchema.safeParse(rawObj);
          if (!parsed.success) return;
          const msg = parsed.data;

          switch (msg.type) {
            case 'move': {
              client.peer.x = msg.x;
              client.peer.y = msg.y;
              client.peer.facing = msg.facing;
              client.peer.sitting = msg.sitting;
              client.peer.zoneId = msg.zoneId;
              presenceStore.broadcastFloor(
                wsRow.id,
                client.peer.floorIndex,
                {
                  type: 'peer_move',
                  actorId: client.peer.actorId,
                  x: msg.x,
                  y: msg.y,
                  facing: msg.facing,
                  sitting: msg.sitting,
                  zoneId: msg.zoneId,
                },
                client.connectionId,
              );
              break;
            }

            case 'status': {
              client.peer.status = msg.status;
              client.peer.customStatus = msg.customStatus;
              client.peer.focusEndsAt = msg.focusEndsAt;
              presenceStore.broadcastWorkspace(
                wsRow.id,
                {
                  type: 'peer_status',
                  actorId: client.peer.actorId,
                  status: msg.status,
                  customStatus: msg.customStatus,
                  focusEndsAt: msg.focusEndsAt,
                },
                client.connectionId,
              );
              break;
            }

            case 'emote': {
              presenceStore.broadcastFloor(
                wsRow.id,
                client.peer.floorIndex,
                {
                  type: 'peer_emote',
                  actorId: client.peer.actorId,
                  emote: msg.emote,
                },
                client.connectionId,
              );
              break;
            }

            case 'bubble': {
              presenceStore.broadcastFloor(
                wsRow.id,
                client.peer.floorIndex,
                {
                  type: 'peer_bubble',
                  actorId: client.peer.actorId,
                  text: msg.text,
                },
                client.connectionId,
              );
              break;
            }

            case 'zone_lock': {
              const insideZone = client.peer.zoneId === msg.zoneId;
              const isAdmin = DASHBOARD_ROLES.includes(client.peer.role);
              if (!insideZone && !isAdmin) {
                presenceStore.send(client, {
                  type: 'error',
                  message: 'Masuk ke ruangan rapat terlebih dahulu untuk mengunci/membuka pintu.',
                });
                return;
              }
              presenceStore.setZoneLocked(
                wsRow.id,
                client.peer.floorIndex,
                msg.zoneId,
                msg.locked,
              );
              presenceStore.broadcastFloor(wsRow.id, client.peer.floorIndex, {
                type: 'zone_lock_update',
                zoneId: msg.zoneId,
                locked: msg.locked,
                byName: client.peer.name,
              });
              break;
            }

            case 'zone_knock': {
              const knockId = randomId();
              const occupants = presenceStore.createKnock({
                knockId,
                workspaceId: wsRow.id,
                floorIndex: client.peer.floorIndex,
                zoneId: msg.zoneId,
                fromActorId: client.peer.actorId,
                fromName: client.peer.name,
                createdAt: Date.now(),
              });
              if (occupants.length === 0) {
                // Nobody inside — auto-unlock so room never stays orphaned
                presenceStore.setZoneLocked(wsRow.id, client.peer.floorIndex, msg.zoneId, false);
                presenceStore.broadcastFloor(wsRow.id, client.peer.floorIndex, {
                  type: 'zone_lock_update',
                  zoneId: msg.zoneId,
                  locked: false,
                  byName: 'Sistem',
                });
                return;
              }
              for (const occ of occupants) {
                presenceStore.send(occ, {
                  type: 'knock_request',
                  knockId,
                  zoneId: msg.zoneId,
                  fromActorId: client.peer.actorId,
                  fromName: client.peer.name,
                });
              }
              break;
            }

            case 'knock_response': {
              const resolved = presenceStore.resolveKnock(wsRow.id, msg.knockId, msg.allowed);
              if (!resolved) return;
              presenceStore.sendToActor(wsRow.id, resolved.fromActorId, {
                type: 'knock_result',
                zoneId: resolved.zoneId,
                allowed: msg.allowed,
                byName: client.peer.name,
              });
              break;
            }

            case 'ring_user': {
              const delivered = presenceStore.sendToActor(wsRow.id, msg.toActorId, {
                type: 'ring_incoming',
                fromActorId: client.peer.actorId,
                fromName: client.peer.name,
                floorIndex: client.peer.floorIndex,
                x: client.peer.x,
                y: client.peer.y,
                zoneName: msg.zoneName ?? 'Area Kantor',
              });
              if (delivered === 0) {
                presenceStore.send(client, {
                  type: 'error',
                  message: 'Pengguna sedang offline.',
                });
              }
              break;
            }

            case 'chat_send': {
              const chatMsg: ChatMessageDTO = {
                id: randomId(),
                scope: msg.scope,
                fromActorId: client.peer.actorId,
                fromName: client.peer.name,
                toActorId: msg.toActorId,
                zoneId: msg.zoneId ?? client.peer.zoneId ?? undefined,
                zoneName: msg.zoneName,
                text: msg.text,
                createdAt: new Date().toISOString(),
              };

              if (msg.scope === 'global') {
                presenceStore.pushGlobalChat(wsRow.id, chatMsg);
                presenceStore.broadcastWorkspace(wsRow.id, {
                  type: 'chat_message',
                  message: chatMsg,
                });
              } else if (msg.scope === 'zone') {
                const targetZone = chatMsg.zoneId;
                if (targetZone) {
                  presenceStore.broadcastZone(wsRow.id, client.peer.floorIndex, targetZone, {
                    type: 'chat_message',
                    message: chatMsg,
                  });
                } else {
                  presenceStore.broadcastFloor(wsRow.id, client.peer.floorIndex, {
                    type: 'chat_message',
                    message: chatMsg,
                  });
                }
              } else if (msg.scope === 'dm' && msg.toActorId) {
                presenceStore.sendToActor(wsRow.id, msg.toActorId, {
                  type: 'chat_message',
                  message: chatMsg,
                });
                if (msg.toActorId !== client.peer.actorId) {
                  presenceStore.send(client, { type: 'chat_message', message: chatMsg });
                }
              }
              break;
            }

            case 'wb_request': {
              presenceStore.send(client, {
                type: 'wb_snapshot',
                boardId: msg.boardId,
                strokes: presenceStore.getWhiteboardStrokes(wsRow.id, msg.boardId),
              });
              break;
            }

            case 'wb_stroke': {
              const stroke = { ...msg.stroke, author: client.peer.name };
              presenceStore.addWhiteboardStroke(wsRow.id, msg.boardId, stroke);
              presenceStore.broadcastWorkspace(
                wsRow.id,
                { type: 'wb_stroke', boardId: msg.boardId, stroke },
                client.connectionId,
              );
              break;
            }

            case 'wb_clear': {
              presenceStore.clearWhiteboard(wsRow.id, msg.boardId);
              presenceStore.broadcastWorkspace(wsRow.id, {
                type: 'wb_clear',
                boardId: msg.boardId,
                byName: client.peer.name,
              });
              break;
            }
          }
        });

        ws.on('close', () => {
          presenceStore.disconnect(wsRow.id, client.connectionId);
          if (!presenceStore.hasOtherConnectionForActor(wsRow.id, client.peer.actorId)) {
            presenceStore.broadcastWorkspace(wsRow.id, {
              type: 'peer_leave',
              actorId: client.peer.actorId,
            });
          }
        });
      });
    } catch {
      socket.destroy();
    }
  });

  return wss;
}

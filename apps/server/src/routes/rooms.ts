import { Hono } from 'hono';
import { and, count, eq, gt } from 'drizzle-orm';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import type {
  GuestJoinResponse,
  LiveKitTokenResponse,
  RoomInfoResponse,
} from '@playworks/shared';
import { config } from '../config';
import { db } from '../db';
import { guestPasses } from '../db/schema';
import { assertQuota, getPlanLimits } from '../entitlements';
import {
  getCurrentUser,
  getGuestSession,
  issueGuestCookie,
} from '../lib/auth';
import { assertRateLimit, randomId, verifyPassword } from '../lib/crypto';
import { HttpApiError } from '../lib/errors';
import {
  getMemberRole,
  getWorkspaceBySlugOrThrow,
} from '../lib/workspaceData';
import { presenceStore } from '../realtime/presence';

const avatarSchema = z.object({
  skin: z.number().int().min(0).max(12),
  hair: z.number().int().min(0).max(12),
  hairColor: z.number().int().min(0).max(12),
  hat: z.number().int().min(0).max(12),
  outfit: z.number().int().min(0).max(12),
  outfitColor: z.number().int().min(0).max(12),
});

const guestJoinSchema = z.object({
  name: z.string().trim().min(2).max(40),
  avatar: avatarSchema,
  password: z.string().max(64).optional(),
});

const livekitTokenSchema = z.object({
  floorIndex: z.number().int().min(0).max(50).default(0),
});

export const roomRoutes = new Hono()
  .get('/:slug', async (c) => {
    const slug = c.req.param('slug');
    const ws = getWorkspaceBySlugOrThrow(slug);

    let me: RoomInfoResponse['me'] = null;
    const user = await getCurrentUser(c);
    if (user) {
      const role = getMemberRole(ws.id, user.id);
      if (role) {
        me = { kind: 'member', role, user };
      }
    }
    if (!me) {
      const guest = await getGuestSession(c, slug, ws.id);
      if (guest) {
        me = { kind: 'guest', ...guest };
      }
    }

    const res: RoomInfoResponse = {
      slug: ws.slug,
      name: ws.name,
      allowGuests: ws.allowGuests,
      requiresPassword: Boolean(ws.passwordHash),
      me,
    };
    return c.json(res);
  })
  .post('/:slug/guest', async (c) => {
    const slug = c.req.param('slug');
    assertRateLimit(`guest-join:${slug}:${c.req.header('x-forwarded-for') ?? 'local'}`, 20, 60_000);
    const ws = getWorkspaceBySlugOrThrow(slug);

    if (!ws.allowGuests) {
      throw new HttpApiError(403, 'GUESTS_DISABLED', 'Kantor ini tidak mengizinkan tamu tanpa login.');
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = guestJoinSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Masukkan nama tamu minimal 2 karakter.', parsed.error.flatten());
    }

    if (ws.passwordHash) {
      if (!parsed.data.password || !verifyPassword(parsed.data.password, ws.passwordHash)) {
        throw new HttpApiError(401, 'PASSWORD_REQUIRED', 'Password ruangan diperlukan atau tidak sesuai.');
      }
    }

    const limits = getPlanLimits(ws.planId);
    const { onlineGuests } = presenceStore.getWorkspaceCounts(ws.id);
    assertQuota(
      limits,
      'maxGuestsConcurrent',
      onlineGuests,
      1,
      `Kapasitas tamu online sudah penuh (${limits.maxGuestsConcurrent}).`,
    );

    // Prevent pass-minting abuse (cap unexpired passes at 10x concurrent limit)
    if (limits.maxGuestsConcurrent !== null) {
      const nowIso = new Date().toISOString();
      const activePassesRow = db
        .select({ total: count() })
        .from(guestPasses)
        .where(and(eq(guestPasses.workspaceId, ws.id), gt(guestPasses.expiresAt, nowIso)))
        .get();
      const activePasses = Number(activePassesRow?.total ?? 0);
      if (activePasses >= limits.maxGuestsConcurrent * 10) {
        throw new HttpApiError(
          402,
          'QUOTA_EXCEEDED',
          'Terlalu banyak pas tamu aktif dalam 24 jam terakhir.',
          { quota: 'maxGuestsConcurrent', limit: limits.maxGuestsConcurrent, current: activePasses },
        );
      }
    }

    const id = randomId();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    db.insert(guestPasses)
      .values({
        id,
        workspaceId: ws.id,
        name: parsed.data.name,
        avatarJson: JSON.stringify(parsed.data.avatar),
        expiresAt,
        createdAt: now.toISOString(),
      })
      .run();

    await issueGuestCookie(c, slug, id, ws.id);

    const res: GuestJoinResponse = {
      guestId: id,
      name: parsed.data.name,
      avatar: parsed.data.avatar,
      expiresAt,
    };
    return c.json(res);
  });

export const mediaRoutes = new Hono().post('/:slug/livekit-token', async (c) => {
  const slug = c.req.param('slug');
  const ws = getWorkspaceBySlugOrThrow(slug);

  const raw = await c.req.json().catch(() => ({}));
  const parsed = livekitTokenSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw new HttpApiError(422, 'VALIDATION', 'floorIndex tidak valid.');
  }

  let identity: string | null = null;
  let name = '';
  let metadata: Record<string, unknown> = {};

  const user = await getCurrentUser(c);
  if (user) {
    const role = getMemberRole(ws.id, user.id);
    if (role) {
      identity = user.id;
      name = user.name;
      metadata = { name: user.name, avatar: user.avatar, role };
    }
  }
  if (!identity) {
    const guest = await getGuestSession(c, slug, ws.id);
    if (guest) {
      identity = `guest_${guest.guestId}`;
      name = guest.name;
      metadata = { name: guest.name, avatar: guest.avatar, role: 'guest' };
    }
  }

  if (!identity) {
    throw new HttpApiError(401, 'UNAUTHORIZED', 'Masuk sebagai anggota atau tamu untuk terhubung ke audio/video.');
  }

  const limits = getPlanLimits(ws.planId);
  const { onlineUsers } = presenceStore.getWorkspaceCounts(ws.id);
  assertQuota(
    limits,
    'maxConcurrentUsers',
    onlineUsers,
    1,
    `Kapasitas pengguna serentak kantor ini sudah penuh (${limits.maxConcurrentUsers}).`,
  );

  const room = `ws_${ws.id}_f${parsed.data.floorIndex}`;
  const at = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
    identity,
    name,
    ttl: '2h',
    metadata: JSON.stringify(metadata),
  });
  at.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
  });

  const token = await at.toJwt();
  const res: LiveKitTokenResponse = {
    url: config.livekitUrl,
    token,
    room,
    videoQuality: limits.videoQuality,
  };
  return c.json(res);
});

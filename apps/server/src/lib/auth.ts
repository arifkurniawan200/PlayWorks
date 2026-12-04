import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import { eq } from 'drizzle-orm';
import {
  DEFAULT_AVATAR,
  type AvatarAppearance,
  type UserDTO,
} from '@playworks/shared';
import { config } from '../config';
import { db } from '../db';
import { guestPasses, users } from '../db/schema';
import { HttpApiError } from './errors';

export const SESSION_COOKIE = 'pw_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const GUEST_MAX_AGE_SEC = 60 * 60 * 24; // 24 hours

export function guestCookieName(slug: string): string {
  return `pw_guest_${slug.replace(/[^a-z0-9_-]/gi, '')}`;
}

export function parseAvatar(raw: string | null | undefined): AvatarAppearance {
  if (!raw) return { ...DEFAULT_AVATAR };
  try {
    const parsed = JSON.parse(raw) as Partial<AvatarAppearance>;
    return {
      skin: Number(parsed.skin ?? DEFAULT_AVATAR.skin),
      hair: Number(parsed.hair ?? DEFAULT_AVATAR.hair),
      hairColor: Number(parsed.hairColor ?? DEFAULT_AVATAR.hairColor),
      hat: Number(parsed.hat ?? DEFAULT_AVATAR.hat),
      outfit: Number(parsed.outfit ?? DEFAULT_AVATAR.outfit),
      outfitColor: Number(parsed.outfitColor ?? DEFAULT_AVATAR.outfitColor),
    };
  } catch {
    return { ...DEFAULT_AVATAR };
  }
}

export function toUserDTO(row: typeof users.$inferSelect): UserDTO {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    pictureUrl: row.pictureUrl,
    avatar: parseAvatar(row.avatarJson),
    provider: row.provider === 'google' ? 'google' : 'dev',
  };
}

export async function issueSessionCookie(c: Context, userId: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const token = await sign(
    { sub: userId, kind: 'user', iat: now, exp: now + SESSION_MAX_AGE_SEC },
    config.sessionSecret,
    'HS256',
  );
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.isProduction,
    path: '/',
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

export async function issueGuestCookie(
  c: Context,
  slug: string,
  guestPassId: string,
  workspaceId: string,
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const token = await sign(
    {
      sub: guestPassId,
      kind: 'guest',
      ws: workspaceId,
      slug,
      iat: now,
      exp: now + GUEST_MAX_AGE_SEC,
    },
    config.sessionSecret,
    'HS256',
  );
  setCookie(c, guestCookieName(slug), token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.isProduction,
    path: '/',
    maxAge: GUEST_MAX_AGE_SEC,
  });
}

export async function getUserIdFromToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const payload = await verify(token, config.sessionSecret, 'HS256');
    if (payload.kind !== 'user' || typeof payload.sub !== 'string') return null;
    return payload.sub;
  } catch {
    return null;
  }
}

export async function getGuestPassFromToken(
  token: string | undefined,
  workspaceId: string,
): Promise<{ guestId: string; name: string; avatar: AvatarAppearance } | null> {
  if (!token) return null;
  try {
    const payload = await verify(token, config.sessionSecret, 'HS256');
    if (
      payload.kind !== 'guest' ||
      typeof payload.sub !== 'string' ||
      payload.ws !== workspaceId
    ) {
      return null;
    }
    const row = await db
      .select()
      .from(guestPasses)
      .where(eq(guestPasses.id, payload.sub))
      .get();
    if (!row || row.workspaceId !== workspaceId) return null;
    if (new Date(row.expiresAt).getTime() <= Date.now()) return null;
    return {
      guestId: row.id,
      name: row.name,
      avatar: parseAvatar(row.avatarJson),
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(c: Context): Promise<UserDTO | null> {
  const token = getCookie(c, SESSION_COOKIE);
  const userId = await getUserIdFromToken(token);
  if (!userId) return null;
  const row = await db.select().from(users).where(eq(users.id, userId)).get();
  return row ? toUserDTO(row) : null;
}

export async function requireUser(c: Context): Promise<UserDTO> {
  const user = await getCurrentUser(c);
  if (!user) {
    throw new HttpApiError(401, 'UNAUTHORIZED', 'Silakan masuk terlebih dahulu.');
  }
  return user;
}

export async function getGuestSession(
  c: Context,
  slug: string,
  workspaceId: string,
): Promise<{ guestId: string; name: string; avatar: AvatarAppearance } | null> {
  const token = getCookie(c, guestCookieName(slug));
  return getGuestPassFromToken(token, workspaceId);
}

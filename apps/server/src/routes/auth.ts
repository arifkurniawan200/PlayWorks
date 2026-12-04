import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { Google, generateState, generateCodeVerifier, decodeIdToken } from 'arctic';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { DEFAULT_AVATAR, type MeResponse } from '@playworks/shared';
import { config } from '../config';
import { db } from '../db';
import { users } from '../db/schema';
import {
  clearSessionCookie,
  getCurrentUser,
  issueSessionCookie,
  requireUser,
  toUserDTO,
} from '../lib/auth';
import { assertRateLimit, randomId, safeRelativeRedirect } from '../lib/crypto';
import { HttpApiError } from '../lib/errors';

const avatarSchema = z.object({
  skin: z.number().int().min(0).max(12),
  hair: z.number().int().min(0).max(12),
  hairColor: z.number().int().min(0).max(12),
  hat: z.number().int().min(0).max(12),
  outfit: z.number().int().min(0).max(12),
  outfitColor: z.number().int().min(0).max(12),
});

const devLoginSchema = z.object({
  name: z.string().trim().min(2).max(48),
  email: z.string().trim().email().optional(),
});

const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(48).optional(),
  avatar: avatarSchema.optional(),
});

function createGoogleClient(): Google {
  if (!config.googleEnabled) {
    throw new HttpApiError(400, 'VALIDATION', 'Google OAuth belum dikonfigurasi di server.');
  }
  return new Google(
    config.googleClientId,
    config.googleClientSecret,
    `${config.publicUrl}/api/auth/google/callback`,
  );
}

export const authRoutes = new Hono()
  .get('/me', async (c) => {
    const user = await getCurrentUser(c);
    const body: MeResponse = {
      user,
      googleEnabled: config.googleEnabled,
      devLoginEnabled: config.devLoginEnabled,
    };
    return c.json(body);
  })
  .patch('/me', async (c) => {
    const user = await requireUser(c);
    const raw = await c.req.json().catch(() => null);
    const parsed = updateMeSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Data profil tidak valid.', parsed.error.flatten());
    }
    const updates: Partial<typeof users.$inferInsert> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.avatar !== undefined) updates.avatarJson = JSON.stringify(parsed.data.avatar);

    if (Object.keys(updates).length > 0) {
      db.update(users).set(updates).where(eq(users.id, user.id)).run();
    }
    const fresh = db.select().from(users).where(eq(users.id, user.id)).get()!;
    return c.json({ user: toUserDTO(fresh) });
  })
  .post('/dev-login', async (c) => {
    if (!config.devLoginEnabled) {
      throw new HttpApiError(403, 'FORBIDDEN', 'Dev login tidak aktif di environment ini.');
    }
    assertRateLimit(`dev-login:${c.req.header('x-forwarded-for') ?? 'local'}`, 30, 60_000);
    const raw = await c.req.json().catch(() => null);
    const parsed = devLoginSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Masukkan nama minimal 2 karakter.', parsed.error.flatten());
    }

    const email = (parsed.data.email ?? `${parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@dev.playworks.local`).toLowerCase();
    let row = db.select().from(users).where(eq(users.email, email)).get();
    if (!row) {
      const id = randomId();
      db.insert(users)
        .values({
          id,
          email,
          name: parsed.data.name,
          pictureUrl: null,
          avatarJson: JSON.stringify(DEFAULT_AVATAR),
          provider: 'dev',
          googleSub: null,
          createdAt: new Date().toISOString(),
        })
        .run();
      row = db.select().from(users).where(eq(users.id, id)).get()!;
    } else if (row.name !== parsed.data.name) {
      db.update(users).set({ name: parsed.data.name }).where(eq(users.id, row.id)).run();
      row = db.select().from(users).where(eq(users.id, row.id)).get()!;
    }

    await issueSessionCookie(c, row.id);
    return c.json({ user: toUserDTO(row) });
  })
  .post('/logout', (c) => {
    clearSessionCookie(c);
    return c.body(null, 204);
  })
  .get('/google', (c) => {
    assertRateLimit(`google-init:${c.req.header('x-forwarded-for') ?? 'local'}`, 20, 60_000);
    const google = createGoogleClient();
    const state = generateState();
    const codeVerifier = generateCodeVerifier();
    const redirectPath = safeRelativeRedirect(c.req.query('redirect'), '/dashboard');

    const url = google.createAuthorizationURL(state, codeVerifier, ['openid', 'profile', 'email']);
    const cookieOpts = {
      httpOnly: true,
      sameSite: 'Lax' as const,
      secure: config.isProduction,
      path: '/',
      maxAge: 60 * 10,
    };
    setCookie(c, 'pw_oauth_state', state, cookieOpts);
    setCookie(c, 'pw_oauth_verifier', codeVerifier, cookieOpts);
    setCookie(c, 'pw_oauth_redirect', redirectPath, cookieOpts);
    return c.redirect(url.toString(), 302);
  })
  .get('/google/callback', async (c) => {
    const code = c.req.query('code');
    const state = c.req.query('state');
    const storedState = getCookie(c, 'pw_oauth_state');
    const codeVerifier = getCookie(c, 'pw_oauth_verifier');
    const redirectPath = safeRelativeRedirect(getCookie(c, 'pw_oauth_redirect'), '/dashboard');

    deleteCookie(c, 'pw_oauth_state', { path: '/' });
    deleteCookie(c, 'pw_oauth_verifier', { path: '/' });
    deleteCookie(c, 'pw_oauth_redirect', { path: '/' });

    if (!code || !state || !storedState || !codeVerifier || state !== storedState) {
      throw new HttpApiError(400, 'VALIDATION', 'State OAuth Google tidak valid atau kedaluwarsa.');
    }

    const google = createGoogleClient();
    const tokens = await google.validateAuthorizationCode(code, codeVerifier);
    const claims = decodeIdToken(tokens.idToken()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!claims.sub) {
      throw new HttpApiError(400, 'VALIDATION', 'Token ID Google tidak memiliki identitas user.');
    }

    const email = claims.email?.toLowerCase() ?? null;
    const displayName = claims.name?.trim() || email?.split('@')[0] || 'Pengguna PlayWorks';
    const pictureUrl = claims.picture ?? null;

    let row = db.select().from(users).where(eq(users.googleSub, claims.sub)).get();
    if (!row && email) {
      row = db.select().from(users).where(eq(users.email, email)).get();
    }

    if (!row) {
      const id = randomId();
      db.insert(users)
        .values({
          id,
          email,
          name: displayName,
          pictureUrl,
          avatarJson: JSON.stringify(DEFAULT_AVATAR),
          provider: 'google',
          googleSub: claims.sub,
          createdAt: new Date().toISOString(),
        })
        .run();
      row = db.select().from(users).where(eq(users.id, id)).get()!;
    } else {
      db.update(users)
        .set({
          googleSub: claims.sub,
          provider: 'google',
          name: row.name || displayName,
          pictureUrl: pictureUrl ?? row.pictureUrl,
        })
        .where(eq(users.id, row.id))
        .run();
    }

    await issueSessionCookie(c, row.id);
    return c.redirect(redirectPath, 302);
  });

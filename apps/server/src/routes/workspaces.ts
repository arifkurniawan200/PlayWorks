import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  DASHBOARD_ROLES,
  PLANS,
  createBasicLayout,
  type PlanId,
  type Role,
} from '@playworks/shared';
import { config } from '../config';
import { db } from '../db';
import { floors, workspaceMembers, workspaces } from '../db/schema';
import { assertFeature, getPlanLimits } from '../entitlements';
import { requireUser } from '../lib/auth';
import { hashPassword, randomCode, randomId, slugify } from '../lib/crypto';
import { HttpApiError } from '../lib/errors';
import {
  computeWorkspaceUsage,
  getWorkspaceBySlugOrThrow,
  requireWorkspaceRole,
  toWorkspaceDetail,
  toWorkspaceSummary,
} from '../lib/workspaceData';
import { presenceStore } from '../realtime/presence';

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,40}$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung (3-40 karakter).')
    .optional(),
});

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  allowGuests: z.boolean().optional(),
  guestCheckinEnabled: z.boolean().optional(),
  password: z.string().min(4).max(64).nullable().optional(),
  allowedDomains: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'Format domain tidak valid (contoh: perusahaan.com).'),
    )
    .max(20)
    .optional(),
  customSeatLimit: z.number().int().min(1).max(10000).nullable().optional(),
});

const changePlanSchema = z.object({
  planId: z.enum(['starter', 'pro', 'business']),
});

async function allocateUniqueSlug(desired: string): Promise<string> {
  const existing = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, desired)).get();
  if (!existing) return desired;
  for (let i = 0; i < 6; i++) {
    const suffix = randomCode(2).toLowerCase().replace(/[^a-z0-9]/g, 'x').slice(0, 4);
    const candidate = `${desired.slice(0, 35)}-${suffix}`;
    const taken = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, candidate)).get();
    if (!taken) return candidate;
  }
  throw new HttpApiError(409, 'CONFLICT', 'Slug kantor sudah digunakan.');
}

export const workspaceRoutes = new Hono()
  .get('/', async (c) => {
    const user = await requireUser(c);
    const rows = await db
      .select({
        workspace: workspaces,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, user.id))
      .all();

    return c.json({
      workspaces: rows.map((r) => toWorkspaceSummary(r.workspace, r.role as Role)),
    });
  })
  .post('/', async (c) => {
    const user = await requireUser(c);
    const raw = await c.req.json().catch(() => null);
    const parsed = createWorkspaceSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Data pembuatan kantor tidak valid.', parsed.error.flatten());
    }

    const desiredSlug = parsed.data.slug ?? slugify(parsed.data.name);
    if (parsed.data.slug) {
      const taken = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, desiredSlug)).get();
      if (taken) {
        throw new HttpApiError(409, 'CONFLICT', `Slug "${desiredSlug}" sudah dipakai kantor lain.`);
      }
    }
    const slug = await allocateUniqueSlug(desiredSlug);
    const workspaceId = randomId();
    const now = new Date().toISOString();

    await db.insert(workspaces).values({
      id: workspaceId,
      slug,
      name: parsed.data.name,
      ownerId: user.id,
      planId: 'starter',
      customSeatLimit: null,
      allowGuests: true,
      guestCheckinEnabled: false,
      passwordHash: null,
      allowedDomainsJson: '[]',
      createdAt: now,
    });

    await db.insert(workspaceMembers).values({
      workspaceId,
      userId: user.id,
      role: 'owner',
      deskLabel: null,
      joinedAt: now,
    });

    await db.insert(floors).values({
      id: randomId(),
      workspaceId,
      floorIndex: 0,
      name: 'Lt. 1',
      mapDataJson: JSON.stringify(createBasicLayout()),
      updatedAt: now,
    });

    const ws = (await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).get())!;
    return c.json({ workspace: await toWorkspaceDetail(ws, 'owner') }, 201);
  })
  .get('/:slug', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    const role = await requireWorkspaceRole(ws.id, user.id);
    return c.json({ workspace: await toWorkspaceDetail(ws, role) });
  })
  .get('/:slug/heartbeat', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);
    return c.json(presenceStore.getHeartbeat(ws.id));
  })
  .patch('/:slug', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    const role = await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const raw = await c.req.json().catch(() => null);
    const parsed = updateWorkspaceSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Pengaturan kantor tidak valid.', parsed.error.flatten());
    }

    const { limits, usage } = await computeWorkspaceUsage(ws);
    const updates: Partial<typeof workspaces.$inferInsert> = {};

    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.allowGuests !== undefined) updates.allowGuests = parsed.data.allowGuests;

    if (parsed.data.guestCheckinEnabled !== undefined) {
      if (parsed.data.guestCheckinEnabled) {
        assertFeature(
          limits,
          'guestCheckinApproval',
          'pro',
          'Guest Check-In Approval hanya tersedia di paket Pro Team ke atas.',
        );
      }
      updates.guestCheckinEnabled = parsed.data.guestCheckinEnabled;
    }

    if (parsed.data.allowedDomains !== undefined) {
      if (parsed.data.allowedDomains.length > 0) {
        assertFeature(
          limits,
          'domainWhitelist',
          'pro',
          'Whitelist Domain Email hanya tersedia di paket Pro Team ke atas.',
        );
      }
      updates.allowedDomainsJson = JSON.stringify(Array.from(new Set(parsed.data.allowedDomains)));
    }

    if (parsed.data.password !== undefined) {
      updates.passwordHash = parsed.data.password === null ? null : hashPassword(parsed.data.password);
    }

    if (parsed.data.customSeatLimit !== undefined) {
      if (parsed.data.customSeatLimit !== null) {
        if (limits.maxMembers !== null && parsed.data.customSeatLimit > limits.maxMembers) {
          throw new HttpApiError(
            402,
            'QUOTA_EXCEEDED',
            `Batas kursi tidak boleh melebihi kuota paket (${limits.maxMembers} kursi).`,
            { quota: 'maxMembers', limit: limits.maxMembers, current: parsed.data.customSeatLimit },
          );
        }
        if (parsed.data.customSeatLimit < usage.members) {
          throw new HttpApiError(
            422,
            'VALIDATION',
            `Batas kursi tidak boleh lebih kecil dari jumlah anggota saat ini (${usage.members}).`,
          );
        }
      }
      updates.customSeatLimit = parsed.data.customSeatLimit;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(workspaces).set(updates).where(eq(workspaces.id, ws.id));
    }

    const fresh = (await db.select().from(workspaces).where(eq(workspaces.id, ws.id)).get())!;
    return c.json({ workspace: await toWorkspaceDetail(fresh, role) });
  })
  .delete('/:slug', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, ['owner']);
    await db.delete(workspaces).where(eq(workspaces.id, ws.id));
    return c.body(null, 204);
  })
  .post('/:slug/plan', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, ['owner']);

    if (config.isProduction) {
      throw new HttpApiError(403, 'FEATURE_LOCKED', 'Payment gateway belum aktif.', {
        feature: 'billing',
        requiredPlan: 'pro',
      });
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = changePlanSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Paket tidak valid.', parsed.error.flatten());
    }

    const targetPlanId: PlanId = parsed.data.planId;
    const newLimits = await getPlanLimits(targetPlanId);
    const { usage } = await computeWorkspaceUsage(ws);

    if (newLimits.maxMembers !== null && usage.members > newLimits.maxMembers) {
      throw new HttpApiError(
        402,
        'QUOTA_EXCEEDED',
        `Tidak bisa downgrade ke ${PLANS[targetPlanId].name}: anggota saat ini (${usage.members}) melebihi batas (${newLimits.maxMembers}).`,
        { quota: 'maxMembers', limit: newLimits.maxMembers, current: usage.members },
      );
    }
    if (newLimits.maxFloors !== null && usage.floors > newLimits.maxFloors) {
      throw new HttpApiError(
        402,
        'QUOTA_EXCEEDED',
        `Tidak bisa downgrade ke ${PLANS[targetPlanId].name}: jumlah lantai (${usage.floors}) melebihi batas (${newLimits.maxFloors}).`,
        { quota: 'maxFloors', limit: newLimits.maxFloors, current: usage.floors },
      );
    }
    if (newLimits.maxPrivateZones !== null && usage.privateZones > newLimits.maxPrivateZones) {
      throw new HttpApiError(
        402,
        'QUOTA_EXCEEDED',
        `Tidak bisa downgrade ke ${PLANS[targetPlanId].name}: ruang privat (${usage.privateZones}) melebihi batas (${newLimits.maxPrivateZones}).`,
        { quota: 'maxPrivateZones', limit: newLimits.maxPrivateZones, current: usage.privateZones },
      );
    }

    const nextSeatLimit =
      ws.customSeatLimit !== null && newLimits.maxMembers !== null
        ? Math.min(ws.customSeatLimit, newLimits.maxMembers)
        : ws.customSeatLimit;

    await db
      .update(workspaces)
      .set({
        planId: targetPlanId,
        customSeatLimit: nextSeatLimit,
        guestCheckinEnabled: newLimits.guestCheckinApproval ? ws.guestCheckinEnabled : false,
        allowedDomainsJson: newLimits.domainWhitelist ? ws.allowedDomainsJson : '[]',
      })
      .where(eq(workspaces.id, ws.id));

    const fresh = (await db.select().from(workspaces).where(eq(workspaces.id, ws.id)).get())!;
    return c.json({ workspace: await toWorkspaceDetail(fresh, 'owner') });
  });

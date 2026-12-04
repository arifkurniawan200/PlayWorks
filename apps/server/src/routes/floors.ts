import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  DASHBOARD_ROLES,
  MAPMAKER_ROLES,
  countPrivateZones,
  createBasicLayout,
  type FloorDTO,
  type FloorWithMapResponse,
  type MapData,
} from '@playworks/shared';
import { db } from '../db';
import { floors } from '../db/schema';
import { assertQuota, getPlanLimits } from '../entitlements';
import { getCurrentUser, getGuestSession, requireUser } from '../lib/auth';
import { randomId } from '../lib/crypto';
import { HttpApiError } from '../lib/errors';
import {
  getMemberRole,
  getWorkspaceBySlugOrThrow,
  requireWorkspaceRole,
} from '../lib/workspaceData';
import { presenceStore } from '../realtime/presence';

const floorMaterialEnum = z.enum([
  'void',
  'wood',
  'wood_dark',
  'cobble',
  'tile_grey',
  'carpet_teal',
  'carpet_amber',
  'grass',
]);

const wallKindEnum = z.enum(['none', 'wall_wood', 'wall_plaster', 'window', 'glass']);

const objectKindEnum = z.enum([
  'desk_pc',
  'chair',
  'meeting_table',
  'sofa',
  'coffee_table',
  'plant_small',
  'plant_tall',
  'whiteboard',
  'printer',
  'locker',
  'bookshelf',
  'bulletin_board',
  'trash_bin',
  'floor_lamp',
  'coffee_machine',
  'stairs',
  'spawn_rug',
  'reception_desk',
  'collectible',
]);

const zoneKindEnum = z.enum([
  'private',
  'focus',
  'lounge',
  'desk',
  'spotlight',
  'portal',
  'spawn',
  'area',
]);

const mapDataSchema = z
  .object({
    version: z.literal(1),
    width: z.number().int().min(8).max(200),
    height: z.number().int().min(8).max(200),
    floor: z.array(floorMaterialEnum),
    walls: z.array(wallKindEnum),
    objects: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          kind: objectKindEnum,
          x: z.number().int().min(0),
          y: z.number().int().min(0),
          facing: z.enum(['down', 'up', 'left', 'right']).optional(),
          variant: z.number().int().min(0).max(16).optional(),
          props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
        }),
      )
      .max(5000),
    zones: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          kind: zoneKindEnum,
          name: z.string().trim().min(1).max(80),
          rect: z.object({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            w: z.number().int().min(1),
            h: z.number().int().min(1),
          }),
          capacity: z.number().int().min(1).max(500).nullable().optional(),
          lockable: z.boolean().optional(),
          target: z
            .object({
              floorIndex: z.number().int().min(0).max(50),
              zoneId: z.string().max(64).optional(),
              label: z.string().max(64).optional(),
            })
            .optional(),
        }),
      )
      .max(500),
  })
  .superRefine((val, ctx) => {
    const expected = val.width * val.height;
    if (val.floor.length !== expected) {
      ctx.addIssue({ code: 'custom', message: `floor length must be ${expected}` });
    }
    if (val.walls.length !== expected) {
      ctx.addIssue({ code: 'custom', message: `walls length must be ${expected}` });
    }
    for (const zItem of val.zones) {
      if (zItem.rect.x + zItem.rect.w > val.width || zItem.rect.y + zItem.rect.h > val.height) {
        ctx.addIssue({ code: 'custom', message: `zone "${zItem.id}" rect exceeds map bounds` });
      }
    }
  });

const createFloorSchema = z.object({
  name: z.string().trim().min(1).max(50),
});

const putFloorSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  map: mapDataSchema,
});

function toFloorDTO(row: typeof floors.$inferSelect): FloorDTO {
  return {
    id: row.id,
    floorIndex: row.floorIndex,
    name: row.name,
    updatedAt: row.updatedAt,
  };
}

async function requireMemberOrGuest(c: Parameters<typeof getCurrentUser>[0], slug: string, workspaceId: string) {
  const user = await getCurrentUser(c);
  if (user) {
    const role = getMemberRole(workspaceId, user.id);
    if (role) return { kind: 'member' as const, role, user };
  }
  const guest = await getGuestSession(c, slug, workspaceId);
  if (guest) return { kind: 'guest' as const, guest };
  throw new HttpApiError(401, 'UNAUTHORIZED', 'Anda harus menjadi anggota atau tamu terdaftar untuk mengakses peta ini.');
}

export const floorRoutes = new Hono()
  .get('/:slug/floors', async (c) => {
    const slug = c.req.param('slug');
    const ws = getWorkspaceBySlugOrThrow(slug);
    await requireMemberOrGuest(c, slug, ws.id);

    const rows = db
      .select()
      .from(floors)
      .where(eq(floors.workspaceId, ws.id))
      .orderBy(asc(floors.floorIndex))
      .all();

    return c.json({ floors: rows.map(toFloorDTO) });
  })
  .get('/:slug/floors/:floorIndex', async (c) => {
    const slug = c.req.param('slug');
    const ws = getWorkspaceBySlugOrThrow(slug);
    await requireMemberOrGuest(c, slug, ws.id);

    const idx = Number(c.req.param('floorIndex'));
    if (!Number.isInteger(idx) || idx < 0) {
      throw new HttpApiError(422, 'VALIDATION', 'floorIndex tidak valid.');
    }

    const row = db
      .select()
      .from(floors)
      .where(and(eq(floors.workspaceId, ws.id), eq(floors.floorIndex, idx)))
      .get();

    if (!row) {
      throw new HttpApiError(404, 'NOT_FOUND', `Lantai ${idx + 1} tidak ditemukan.`);
    }

    const res: FloorWithMapResponse = {
      floor: toFloorDTO(row),
      map: JSON.parse(row.mapDataJson) as MapData,
    };
    return c.json(res);
  })
  .post('/:slug/floors', async (c) => {
    const user = await requireUser(c);
    const ws = getWorkspaceBySlugOrThrow(c.req.param('slug'));
    requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const raw = await c.req.json().catch(() => null);
    const parsed = createFloorSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Nama lantai tidak valid.', parsed.error.flatten());
    }

    const existing = db
      .select()
      .from(floors)
      .where(eq(floors.workspaceId, ws.id))
      .orderBy(asc(floors.floorIndex))
      .all();

    const limits = getPlanLimits(ws.planId);
    assertQuota(
      limits,
      'maxFloors',
      existing.length,
      1,
      `Batas maksimal lantai untuk paket ini (${limits.maxFloors}) telah tercapai. Upgrade paket untuk menambah lantai.`,
    );

    const nextIndex = existing.length > 0 ? existing[existing.length - 1].floorIndex + 1 : 0;
    const baseMap = createBasicLayout();

    // Check total private zones across workspace including new floor
    let existingPrivate = 0;
    for (const f of existing) {
      try {
        existingPrivate += countPrivateZones(JSON.parse(f.mapDataJson) as MapData);
      } catch {
        // ignore
      }
    }
    const newPrivate = countPrivateZones(baseMap);
    if (limits.maxPrivateZones !== null && existingPrivate + newPrivate > limits.maxPrivateZones) {
      // Strip extra private zones from newly seeded floor so floor creation succeeds cleanly
      let remaining = Math.max(0, limits.maxPrivateZones - existingPrivate);
      baseMap.zones = baseMap.zones.filter((z) => {
        if (z.kind !== 'private') return true;
        if (remaining > 0) {
          remaining -= 1;
          return true;
        }
        return false;
      });
    }

    const id = randomId();
    const now = new Date().toISOString();
    db.insert(floors)
      .values({
        id,
        workspaceId: ws.id,
        floorIndex: nextIndex,
        name: parsed.data.name,
        mapDataJson: JSON.stringify(baseMap),
        updatedAt: now,
      })
      .run();

    const row = db.select().from(floors).where(eq(floors.id, id)).get()!;
    return c.json({ floor: toFloorDTO(row) }, 201);
  })
  .put('/:slug/floors/:floorIndex', async (c) => {
    const user = await requireUser(c);
    const ws = getWorkspaceBySlugOrThrow(c.req.param('slug'));
    requireWorkspaceRole(ws.id, user.id, MAPMAKER_ROLES);

    const idx = Number(c.req.param('floorIndex'));
    if (!Number.isInteger(idx) || idx < 0) {
      throw new HttpApiError(422, 'VALIDATION', 'floorIndex tidak valid.');
    }

    const row = db
      .select()
      .from(floors)
      .where(and(eq(floors.workspaceId, ws.id), eq(floors.floorIndex, idx)))
      .get();

    if (!row) {
      throw new HttpApiError(404, 'NOT_FOUND', `Lantai ${idx + 1} tidak ditemukan.`);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = putFloorSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Data peta tidak valid.', parsed.error.flatten());
    }

    const limits = getPlanLimits(ws.planId);
    const otherFloors = db
      .select()
      .from(floors)
      .where(eq(floors.workspaceId, ws.id))
      .all()
      .filter((f) => f.id !== row.id);

    let otherPrivate = 0;
    for (const f of otherFloors) {
      try {
        otherPrivate += countPrivateZones(JSON.parse(f.mapDataJson) as MapData);
      } catch {
        // ignore
      }
    }

    const incomingPrivate = countPrivateZones(parsed.data.map as MapData);
    assertQuota(
      limits,
      'maxPrivateZones',
      otherPrivate,
      incomingPrivate,
      `Jumlah ruang rapat privat (${otherPrivate + incomingPrivate}) melebihi batas paket (${limits.maxPrivateZones}).`,
    );

    const now = new Date().toISOString();
    db.update(floors)
      .set({
        name: parsed.data.name ?? row.name,
        mapDataJson: JSON.stringify(parsed.data.map),
        updatedAt: now,
      })
      .where(eq(floors.id, row.id))
      .run();

    const fresh = db.select().from(floors).where(eq(floors.id, row.id)).get()!;
    presenceStore.broadcastFloor(ws.id, idx, {
      type: 'map_updated',
      floorIndex: idx,
      map: parsed.data.map as MapData,
      byName: user.name,
    });
    return c.json({ floor: toFloorDTO(fresh) });
  });

import { Hono } from 'hono';
import { and, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  DASHBOARD_ROLES,
  type InviteDTO,
  type MemberDTO,
  type Role,
} from '@playworks/shared';
import { config } from '../config';
import { db } from '../db';
import { invites, users, workspaceMembers, workspaces } from '../db/schema';
import { assertEmailDomainAllowed, assertSeatQuota, getPlanLimits } from '../entitlements';
import { parseAvatar, requireUser } from '../lib/auth';
import { randomCode, randomId } from '../lib/crypto';
import { HttpApiError } from '../lib/errors';
import {
  getMemberRole,
  getWorkspaceBySlugOrThrow,
  parseAllowedDomains,
  requireWorkspaceRole,
  toWorkspaceSummary,
} from '../lib/workspaceData';
import { presenceStore } from '../realtime/presence';

const assignableRoleSchema = z.enum(['admin', 'mapmaker', 'member', 'guest']);

const updateMemberSchema = z.object({
  role: assignableRoleSchema.optional(),
  deskLabel: z.string().trim().max(40).nullable().optional(),
});

const createInviteSchema = z.object({
  role: assignableRoleSchema.default('member'),
  expiresInHours: z.number().int().min(1).max(24 * 30).nullable().optional(),
  maxUses: z.number().int().min(1).max(500).nullable().optional(),
});

function toInviteDTO(row: typeof invites.$inferSelect): InviteDTO {
  return {
    id: row.id,
    code: row.code,
    role: row.role as Exclude<Role, 'owner'>,
    url: `${config.publicUrl}/invite/${row.code}`,
    expiresAt: row.expiresAt,
    maxUses: row.maxUses,
    uses: row.uses,
  };
}

export const memberRoutes = new Hono()
  .get('/:slug/members', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const rows = await db
      .select({
        member: workspaceMembers,
        user: users,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, ws.id))
      .all();

    const members: MemberDTO[] = rows.map((r) => ({
      userId: r.user.id,
      name: r.user.name,
      email: r.user.email,
      pictureUrl: r.user.pictureUrl,
      avatar: parseAvatar(r.user.avatarJson),
      role: r.member.role as Role,
      deskLabel: r.member.deskLabel,
      joinedAt: r.member.joinedAt,
      online: presenceStore.isUserOnline(ws.id, r.user.id),
    }));

    return c.json({ members });
  })
  .patch('/:slug/members/:userId', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const targetUserId = c.req.param('userId');
    const target = await db
      .select({ member: workspaceMembers, user: users })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.workspaceId, ws.id), eq(workspaceMembers.userId, targetUserId)))
      .get();

    if (!target) {
      throw new HttpApiError(404, 'NOT_FOUND', 'Anggota tidak ditemukan.');
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = updateMemberSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Data anggota tidak valid.', parsed.error.flatten());
    }

    if (parsed.data.role !== undefined && target.member.role === 'owner') {
      throw new HttpApiError(403, 'FORBIDDEN', 'Peran Owner tidak dapat diubah.');
    }

    const updates: Partial<typeof workspaceMembers.$inferInsert> = {};
    if (parsed.data.role !== undefined) updates.role = parsed.data.role;
    if (parsed.data.deskLabel !== undefined) updates.deskLabel = parsed.data.deskLabel;

    if (Object.keys(updates).length > 0) {
      await db
        .update(workspaceMembers)
        .set(updates)
        .where(and(eq(workspaceMembers.workspaceId, ws.id), eq(workspaceMembers.userId, targetUserId)));
    }

    const fresh = (await db
      .select({ member: workspaceMembers, user: users })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.workspaceId, ws.id), eq(workspaceMembers.userId, targetUserId)))
      .get())!;

    const dto: MemberDTO = {
      userId: fresh.user.id,
      name: fresh.user.name,
      email: fresh.user.email,
      pictureUrl: fresh.user.pictureUrl,
      avatar: parseAvatar(fresh.user.avatarJson),
      role: fresh.member.role as Role,
      deskLabel: fresh.member.deskLabel,
      joinedAt: fresh.member.joinedAt,
      online: presenceStore.isUserOnline(ws.id, fresh.user.id),
    };
    return c.json({ member: dto });
  })
  .delete('/:slug/members/:userId', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const targetUserId = c.req.param('userId');
    const targetRole = await getMemberRole(ws.id, targetUserId);
    if (!targetRole) {
      throw new HttpApiError(404, 'NOT_FOUND', 'Anggota tidak ditemukan.');
    }
    if (targetRole === 'owner') {
      throw new HttpApiError(403, 'FORBIDDEN', 'Owner tidak dapat dihapus dari kantor.');
    }

    await db
      .delete(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, ws.id), eq(workspaceMembers.userId, targetUserId)));
    return c.body(null, 204);
  })
  .get('/:slug/invites', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const rows = await db.select().from(invites).where(eq(invites.workspaceId, ws.id)).all();
    return c.json({ invites: rows.map(toInviteDTO) });
  })
  .post('/:slug/invites', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const raw = await c.req.json().catch(() => ({}));
    const parsed = createInviteSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw new HttpApiError(422, 'VALIDATION', 'Parameter undangan tidak valid.', parsed.error.flatten());
    }

    const id = randomId();
    const code = randomCode(7);
    const expiresAt =
      parsed.data.expiresInHours != null
        ? new Date(Date.now() + parsed.data.expiresInHours * 3600_000).toISOString()
        : null;

    await db.insert(invites).values({
      id,
      workspaceId: ws.id,
      code,
      role: parsed.data.role,
      expiresAt,
      maxUses: parsed.data.maxUses ?? null,
      uses: 0,
      createdBy: user.id,
      createdAt: new Date().toISOString(),
    });

    const row = (await db.select().from(invites).where(eq(invites.id, id)).get())!;
    return c.json({ invite: toInviteDTO(row) }, 201);
  })
  .delete('/:slug/invites/:inviteId', async (c) => {
    const user = await requireUser(c);
    const ws = await getWorkspaceBySlugOrThrow(c.req.param('slug'));
    await requireWorkspaceRole(ws.id, user.id, DASHBOARD_ROLES);

    const inviteId = c.req.param('inviteId');
    await db
      .delete(invites)
      .where(and(eq(invites.workspaceId, ws.id), eq(invites.id, inviteId)));
    return c.body(null, 204);
  });

export const inviteAcceptRoutes = new Hono().post('/:code/accept', async (c) => {
  const user = await requireUser(c);
  const code = c.req.param('code');

  const inv = await db.select().from(invites).where(eq(invites.code, code)).get();
  if (!inv) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Link undangan tidak ditemukan atau sudah dicabut.');
  }
  if (inv.expiresAt && new Date(inv.expiresAt).getTime() <= Date.now()) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Link undangan sudah kedaluwarsa.');
  }
  if (inv.maxUses !== null && inv.uses >= inv.maxUses) {
    throw new HttpApiError(409, 'CONFLICT', 'Link undangan sudah mencapai batas penggunaan.');
  }

  const ws = await db.select().from(workspaces).where(eq(workspaces.id, inv.workspaceId)).get();
  if (!ws) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Kantor tidak ditemukan.');
  }

  const existingRole = await getMemberRole(ws.id, user.id);
  if (existingRole) {
    return c.json({ workspace: toWorkspaceSummary(ws, existingRole) });
  }

  assertEmailDomainAllowed(parseAllowedDomains(ws.allowedDomainsJson), user.email);

  const memberCountRow = await db
    .select({ total: count() })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, ws.id))
    .get();
  const limits = await getPlanLimits(ws.planId);
  assertSeatQuota(limits, ws.customSeatLimit, Number(memberCountRow?.total ?? 0), 1);

  await db.insert(workspaceMembers).values({
    workspaceId: ws.id,
    userId: user.id,
    role: inv.role,
    deskLabel: null,
    joinedAt: new Date().toISOString(),
  });

  await db
    .update(invites)
    .set({ uses: inv.uses + 1 })
    .where(eq(invites.id, inv.id));

  return c.json({ workspace: toWorkspaceSummary(ws, inv.role as Role) });
});

import { and, count, eq } from 'drizzle-orm';
import {
  countPrivateZones,
  effectiveSeatLimit,
  type MapData,
  type PlanId,
  type Role,
  type WorkspaceDetailDTO,
  type WorkspaceSummaryDTO,
} from '@playworks/shared';
import { db } from '../db';
import { floors, workspaceMembers, workspaces } from '../db/schema';
import { getPlanLimits } from '../entitlements';
import { presenceStore } from '../realtime/presence';
import { HttpApiError } from './errors';

export type WorkspaceRow = typeof workspaces.$inferSelect;

export function parseAllowedDomains(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function getWorkspaceBySlugOrThrow(slug: string): Promise<WorkspaceRow> {
  const ws = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).get();
  if (!ws) {
    throw new HttpApiError(404, 'NOT_FOUND', `Kantor "${slug}" tidak ditemukan.`);
  }
  return ws;
}

export async function getMemberRole(workspaceId: string, userId: string): Promise<Role | null> {
  const row = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .get();
  return (row?.role as Role | undefined) ?? null;
}

export async function requireWorkspaceRole(
  workspaceId: string,
  userId: string,
  allowedRoles?: Role[],
): Promise<Role> {
  const role = await getMemberRole(workspaceId, userId);
  if (!role) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Anda bukan anggota kantor ini.');
  }
  if (allowedRoles && !allowedRoles.includes(role)) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Peran Anda tidak memiliki izin untuk aksi ini.');
  }
  return role;
}

export async function computeWorkspaceUsage(ws: WorkspaceRow) {
  const limits = await getPlanLimits(ws.planId);
  const memberCountRow = await db
    .select({ total: count() })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, ws.id))
    .get();
  const floorRows = await db
    .select({ mapDataJson: floors.mapDataJson })
    .from(floors)
    .where(eq(floors.workspaceId, ws.id))
    .all();

  let privateZones = 0;
  for (const f of floorRows) {
    try {
      const parsed = JSON.parse(f.mapDataJson) as MapData;
      privateZones += countPrivateZones(parsed);
    } catch {
      // ignore malformed map
    }
  }

  const { onlineUsers, onlineGuests } = presenceStore.getWorkspaceCounts(ws.id);
  const members = Number(memberCountRow?.total ?? 0);

  return {
    limits,
    usage: {
      members,
      seatLimit: effectiveSeatLimit(limits, ws.customSeatLimit),
      floors: floorRows.length,
      privateZones,
      onlineUsers,
      onlineGuests,
    },
  };
}

export function toWorkspaceSummary(ws: WorkspaceRow, myRole: Role): WorkspaceSummaryDTO {
  return {
    id: ws.id,
    slug: ws.slug,
    name: ws.name,
    planId: ws.planId as PlanId,
    myRole,
    createdAt: ws.createdAt,
  };
}

export async function toWorkspaceDetail(ws: WorkspaceRow, myRole: Role): Promise<WorkspaceDetailDTO> {
  const { limits, usage } = await computeWorkspaceUsage(ws);
  return {
    ...toWorkspaceSummary(ws, myRole),
    ownerId: ws.ownerId,
    settings: {
      allowGuests: ws.allowGuests,
      guestCheckinEnabled: ws.guestCheckinEnabled,
      hasPassword: Boolean(ws.passwordHash),
      allowedDomains: parseAllowedDomains(ws.allowedDomainsJson),
      customSeatLimit: ws.customSeatLimit,
    },
    usage,
    limits,
  };
}

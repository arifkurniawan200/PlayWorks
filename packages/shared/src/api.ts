/**
 * HTTP API contract between apps/server (Hono) and apps/web.
 * All endpoints are prefixed with `/api`. JSON in/out. Auth via HttpOnly cookie `pw_session`
 * (Google / dev users) or `pw_guest_<workspaceSlug>` (guests).
 * Errors: `{ error: { code: ApiErrorCode, message: string, details?: unknown } }` with a matching HTTP status.
 */
import type { PlanDefinition, PlanId, PlanLimits } from './plans';
import type { MapData } from './map';

// ---------------------------------------------------------------- shared primitives

export type Role = 'owner' | 'admin' | 'mapmaker' | 'member' | 'guest';

/** Roles that can open the room-creator dashboard. */
export const DASHBOARD_ROLES: Role[] = ['owner', 'admin'];
/** Roles that can edit the map (also gated by plan `mapmakerLevel`). */
export const MAPMAKER_ROLES: Role[] = ['owner', 'admin', 'mapmaker'];

export type PresenceStatus = 'available' | 'busy' | 'focus' | 'away';

export interface AvatarAppearance {
  /** Index into engine skin palette. */
  skin: number;
  hair: number;
  hairColor: number;
  /** 0 = none, 1 = straw hat, 2 = cap, 3 = beanie, 4 = headphones */
  hat: number;
  outfit: number;
  outfitColor: number;
}

export const DEFAULT_AVATAR: AvatarAppearance = {
  skin: 1,
  hair: 0,
  hairColor: 0,
  hat: 1,
  outfit: 0,
  outfitColor: 2,
};

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'CONFLICT'
  /** Plan quota exceeded (seats, floors, private zones, guests...). `details: { quota, limit, current }` */
  | 'QUOTA_EXCEEDED'
  /** Feature not in current plan. `details: { feature, requiredPlan }` */
  | 'FEATURE_LOCKED'
  | 'PASSWORD_REQUIRED'
  | 'GUESTS_DISABLED'
  | 'DOMAIN_NOT_ALLOWED'
  | 'INTERNAL';

export interface ApiError {
  error: { code: ApiErrorCode; message: string; details?: unknown };
}

// ---------------------------------------------------------------- auth

export interface UserDTO {
  id: string;
  email: string | null;
  name: string;
  pictureUrl: string | null;
  avatar: AvatarAppearance;
  provider: 'google' | 'dev';
}

/** GET /api/auth/me → 200 MeResponse (user null when anonymous). */
export interface MeResponse {
  user: UserDTO | null;
  /** True when GOOGLE_CLIENT_ID is configured on the server. */
  googleEnabled: boolean;
  /** True in non-production when Google is not configured: enables POST /api/auth/dev-login. */
  devLoginEnabled: boolean;
}

// GET  /api/auth/google?redirect=/dashboard     → 302 to Google consent
// GET  /api/auth/google/callback                → sets cookie, 302 to redirect
// POST /api/auth/dev-login  body DevLoginRequest → 200 { user: UserDTO }
// POST /api/auth/logout                          → 204
// PATCH /api/auth/me  body UpdateMeRequest       → 200 { user: UserDTO }
export interface DevLoginRequest {
  name: string;
  email?: string;
}
export interface UpdateMeRequest {
  name?: string;
  avatar?: AvatarAppearance;
}

// ---------------------------------------------------------------- plans

/** GET /api/plans → 200 { plans: PlanDefinition[] } (public). */
export interface PlansResponse {
  plans: PlanDefinition[];
}

// ---------------------------------------------------------------- workspaces

export interface WorkspaceSettings {
  allowGuests: boolean;
  guestCheckinEnabled: boolean;
  /** Only whether a password is set; the hash never leaves the server. */
  hasPassword: boolean;
  allowedDomains: string[];
  /** Owner-chosen seat cap (≤ plan maxMembers). null = use plan cap. */
  customSeatLimit: number | null;
}

export interface WorkspaceUsage {
  members: number;
  /** Effective seat cap (plan cap lowered by customSeatLimit). null = unlimited. */
  seatLimit: number | null;
  floors: number;
  privateZones: number;
  onlineUsers: number;
  onlineGuests: number;
}

export interface WorkspaceSummaryDTO {
  id: string;
  slug: string;
  name: string;
  planId: PlanId;
  myRole: Role;
  createdAt: string;
}

export interface WorkspaceDetailDTO extends WorkspaceSummaryDTO {
  ownerId: string;
  settings: WorkspaceSettings;
  usage: WorkspaceUsage;
  limits: PlanLimits;
}

// GET    /api/workspaces                         → 200 { workspaces: WorkspaceSummaryDTO[] }   (auth)
// POST   /api/workspaces  body CreateWorkspaceRequest → 201 { workspace: WorkspaceDetailDTO } (auth; seeds Basic Layout floor 0)
// GET    /api/workspaces/:slug                   → 200 { workspace: WorkspaceDetailDTO }       (member)
// PATCH  /api/workspaces/:slug  body UpdateWorkspaceRequest → 200 { workspace }               (owner/admin)
// DELETE /api/workspaces/:slug                   → 204                                          (owner)
// POST   /api/workspaces/:slug/plan body ChangePlanRequest → 200 { workspace }                 (owner; dev-only stub until payment gateway)
export interface CreateWorkspaceRequest {
  name: string;
  /** Optional; derived from name when omitted. [a-z0-9-]{3,40} */
  slug?: string;
}
export interface UpdateWorkspaceRequest {
  name?: string;
  allowGuests?: boolean;
  guestCheckinEnabled?: boolean; // FEATURE_LOCKED unless plan.guestCheckinApproval
  /** Set to a string to set/replace, null to clear. */
  password?: string | null;
  allowedDomains?: string[]; // FEATURE_LOCKED unless plan.domainWhitelist
  customSeatLimit?: number | null;
}
export interface ChangePlanRequest {
  planId: PlanId;
}

// ---------------------------------------------------------------- members

export interface MemberDTO {
  userId: string;
  name: string;
  email: string | null;
  pictureUrl: string | null;
  avatar: AvatarAppearance;
  role: Role;
  deskLabel: string | null;
  joinedAt: string;
  online: boolean;
}

export interface InviteDTO {
  id: string;
  code: string;
  role: Exclude<Role, 'owner'>;
  url: string;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
}

// GET    /api/workspaces/:slug/members                  → 200 { members: MemberDTO[] }        (owner/admin)
// PATCH  /api/workspaces/:slug/members/:userId body UpdateMemberRequest → 200 { member }      (owner/admin; cannot demote owner)
// DELETE /api/workspaces/:slug/members/:userId          → 204                                  (owner/admin)
// GET    /api/workspaces/:slug/invites                  → 200 { invites: InviteDTO[] }         (owner/admin)
// POST   /api/workspaces/:slug/invites body CreateInviteRequest → 201 { invite: InviteDTO }    (owner/admin)
// DELETE /api/workspaces/:slug/invites/:inviteId        → 204
// POST   /api/invites/:code/accept                      → 200 { workspace: WorkspaceSummaryDTO } (auth; QUOTA_EXCEEDED when seats full)
export interface UpdateMemberRequest {
  role?: Exclude<Role, 'owner'>;
  deskLabel?: string | null;
}
export interface CreateInviteRequest {
  role?: Exclude<Role, 'owner'>;
  expiresInHours?: number | null;
  maxUses?: number | null;
}

// ---------------------------------------------------------------- floors / map

export interface FloorDTO {
  id: string;
  floorIndex: number;
  name: string;
  updatedAt: string;
}

// GET  /api/workspaces/:slug/floors                     → 200 { floors: FloorDTO[] }            (member or guest)
// GET  /api/workspaces/:slug/floors/:floorIndex         → 200 { floor: FloorDTO, map: MapData } (member or guest)
// PUT  /api/workspaces/:slug/floors/:floorIndex body { name?, map } → 200 { floor }           (mapmaker roles; QUOTA_EXCEEDED on private zones)
// POST /api/workspaces/:slug/floors body { name }       → 201 { floor }                        (owner/admin; QUOTA_EXCEEDED on maxFloors; seeded with Basic Layout)
export interface FloorWithMapResponse {
  floor: FloorDTO;
  map: MapData;
}

// ---------------------------------------------------------------- room entry (public)

/** GET /api/rooms/:slug → 200 RoomInfoResponse (public; minimal info for the join screen). */
export interface RoomInfoResponse {
  slug: string;
  name: string;
  allowGuests: boolean;
  requiresPassword: boolean;
  /** Present when the caller is already a member / has a valid guest pass. */
  me: { kind: 'member'; role: Role; user: UserDTO } | { kind: 'guest'; guestId: string; name: string; avatar: AvatarAppearance } | null;
}

/**
 * POST /api/rooms/:slug/guest body GuestJoinRequest → 200 GuestJoinResponse
 * Sets cookie `pw_guest_<slug>` (24h). Errors: GUESTS_DISABLED, PASSWORD_REQUIRED, QUOTA_EXCEEDED (maxGuestsConcurrent).
 */
export interface GuestJoinRequest {
  name: string;
  avatar: AvatarAppearance;
  password?: string;
}
export interface GuestJoinResponse {
  guestId: string;
  name: string;
  avatar: AvatarAppearance;
  expiresAt: string;
}

// ---------------------------------------------------------------- media

/**
 * POST /api/workspaces/:slug/livekit-token body { floorIndex } → 200 LiveKitTokenResponse
 * (member or guest). Room name: `ws_<workspaceId>_f<floorIndex>`.
 */
export interface LiveKitTokenResponse {
  url: string;
  token: string;
  room: string;
  videoQuality: PlanLimits['videoQuality'];
}

// ---------------------------------------------------------------- realtime (Phase 2 — reserved)

/** WebSocket endpoint reserved for Phase 2: `GET /ws?workspace=<slug>&floor=<index>` (upgrade). */
export const WS_PATH = '/ws';

import type {
  ApiError,
  ApiErrorCode,
  ChangePlanRequest,
  CreateInviteRequest,
  CreateWorkspaceRequest,
  DevLoginRequest,
  FloorDTO,
  FloorWithMapResponse,
  GuestJoinRequest,
  GuestJoinResponse,
  InviteDTO,
  LiveKitTokenResponse,
  MapData,
  MeResponse,
  MemberDTO,
  PlansResponse,
  RoomInfoResponse,
  UpdateMeRequest,
  UpdateMemberRequest,
  UpdateWorkspaceRequest,
  UserDTO,
  WorkspaceDetailDTO,
  WorkspaceHeartbeatResponse,
  WorkspaceSummaryDTO,
} from '@playworks/shared';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiClientError(
      res.status,
      err?.code ?? 'INTERNAL',
      err?.message ?? `Permintaan gagal (${res.status}).`,
      err?.details,
    );
  }
  return data as T;
}

export const api = {
  auth: {
    me: () => request<MeResponse>('/auth/me'),
    devLogin: (body: DevLoginRequest) =>
      request<{ user: UserDTO }>('/auth/dev-login', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    logout: () => request<void>('/auth/logout', { method: 'POST' }),
    updateMe: (body: UpdateMeRequest) =>
      request<{ user: UserDTO }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
  },

  plans: {
    list: () => request<PlansResponse>('/plans'),
  },

  workspaces: {
    list: () => request<{ workspaces: WorkspaceSummaryDTO[] }>('/workspaces'),
    create: (body: CreateWorkspaceRequest) =>
      request<{ workspace: WorkspaceDetailDTO }>('/workspaces', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    get: (slug: string) => request<{ workspace: WorkspaceDetailDTO }>(`/workspaces/${slug}`),
    heartbeat: (slug: string) =>
      request<WorkspaceHeartbeatResponse>(`/workspaces/${slug}/heartbeat`),
    update: (slug: string, body: UpdateWorkspaceRequest) =>
      request<{ workspace: WorkspaceDetailDTO }>(`/workspaces/${slug}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    remove: (slug: string) => request<void>(`/workspaces/${slug}`, { method: 'DELETE' }),
    changePlan: (slug: string, body: ChangePlanRequest) =>
      request<{ workspace: WorkspaceDetailDTO }>(`/workspaces/${slug}/plan`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  },

  members: {
    list: (slug: string) => request<{ members: MemberDTO[] }>(`/workspaces/${slug}/members`),
    update: (slug: string, userId: string, body: UpdateMemberRequest) =>
      request<{ member: MemberDTO }>(`/workspaces/${slug}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    remove: (slug: string, userId: string) =>
      request<void>(`/workspaces/${slug}/members/${userId}`, { method: 'DELETE' }),
  },

  invites: {
    list: (slug: string) => request<{ invites: InviteDTO[] }>(`/workspaces/${slug}/invites`),
    create: (slug: string, body: CreateInviteRequest = {}) =>
      request<{ invite: InviteDTO }>(`/workspaces/${slug}/invites`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    remove: (slug: string, inviteId: string) =>
      request<void>(`/workspaces/${slug}/invites/${inviteId}`, { method: 'DELETE' }),
    accept: (code: string) =>
      request<{ workspace: WorkspaceSummaryDTO }>(`/invites/${code}/accept`, {
        method: 'POST',
      }),
  },

  floors: {
    list: (slug: string) => request<{ floors: FloorDTO[] }>(`/workspaces/${slug}/floors`),
    get: (slug: string, floorIndex: number) =>
      request<FloorWithMapResponse>(`/workspaces/${slug}/floors/${floorIndex}`),
    create: (slug: string, name: string) =>
      request<{ floor: FloorDTO }>(`/workspaces/${slug}/floors`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    save: (slug: string, floorIndex: number, body: { name?: string; map: MapData }) =>
      request<{ floor: FloorDTO }>(`/workspaces/${slug}/floors/${floorIndex}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
  },

  rooms: {
    info: (slug: string) => request<RoomInfoResponse>(`/rooms/${slug}`),
    joinGuest: (slug: string, body: GuestJoinRequest) =>
      request<GuestJoinResponse>(`/rooms/${slug}/guest`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    livekitToken: (slug: string, floorIndex = 0) =>
      request<LiveKitTokenResponse>(`/workspaces/${slug}/livekit-token`, {
        method: 'POST',
        body: JSON.stringify({ floorIndex }),
      }),
  },
};

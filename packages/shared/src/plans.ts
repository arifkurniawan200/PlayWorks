/**
 * SaaS plan tiers & entitlements.
 * Single source of truth used by the server (Entitlement Guard) and the web UI (lock badges / upgrade CTAs).
 * The server seeds the `plans` table from this list; limits can later be edited in DB without code changes.
 */

export type PlanId = 'starter' | 'pro' | 'business';

export type MapmakerLevel = 'basic' | 'full' | 'full_custom_assets';

export type VideoQuality = '480p' | '720p' | '1080p';

export interface PlanLimits {
  /** Registered members (employees) per workspace. `null` = unlimited. */
  maxMembers: number | null;
  /** Concurrent users online in the office. */
  maxConcurrentUsers: number | null;
  /** Concurrent guests (no-login visitors). */
  maxGuestsConcurrent: number | null;
  maxFloors: number | null;
  maxPrivateZones: number | null;
  mapmakerLevel: MapmakerLevel;
  videoQuality: VideoQuality;
  multiScreenShare: boolean;
  guestCheckinApproval: boolean;
  domainWhitelist: boolean;
  customGamification: boolean;
  customBranding: boolean;
  coFocusPods: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  /** Monthly price in IDR, `null` = custom / contact sales. 0 = free. */
  priceMonthlyIdr: number | null;
  limits: PlanLimits;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    tagline: 'Gratis untuk tim kecil',
    priceMonthlyIdr: 0,
    limits: {
      maxMembers: 10,
      maxConcurrentUsers: 10,
      maxGuestsConcurrent: 3,
      maxFloors: 1,
      maxPrivateZones: 2,
      mapmakerLevel: 'basic',
      videoQuality: '480p',
      multiScreenShare: false,
      guestCheckinApproval: false,
      domainWhitelist: false,
      customGamification: false,
      customBranding: false,
      coFocusPods: true,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro Team',
    tagline: 'Untuk tim yang tumbuh',
    priceMonthlyIdr: 49000,
    limits: {
      maxMembers: 50,
      maxConcurrentUsers: 50,
      maxGuestsConcurrent: 15,
      maxFloors: 3,
      maxPrivateZones: 10,
      mapmakerLevel: 'full',
      videoQuality: '720p',
      multiScreenShare: true,
      guestCheckinApproval: true,
      domainWhitelist: true,
      customGamification: true,
      customBranding: true,
      coFocusPods: true,
    },
  },
  business: {
    id: 'business',
    name: 'Business',
    tagline: 'Skala perusahaan',
    priceMonthlyIdr: null,
    limits: {
      maxMembers: null,
      maxConcurrentUsers: 200,
      maxGuestsConcurrent: null,
      maxFloors: null,
      maxPrivateZones: null,
      mapmakerLevel: 'full_custom_assets',
      videoQuality: '1080p',
      multiScreenShare: true,
      guestCheckinApproval: true,
      domainWhitelist: true,
      customGamification: true,
      customBranding: true,
      coFocusPods: true,
    },
  },
};

export const PLAN_ORDER: PlanId[] = ['starter', 'pro', 'business'];

/** Boolean feature keys that can be gated by plan. */
export type FeatureKey = {
  [K in keyof PlanLimits]: PlanLimits[K] extends boolean ? K : never;
}[keyof PlanLimits];

/** Numeric quota keys that can be gated by plan. */
export type QuotaKey = {
  [K in keyof PlanLimits]: PlanLimits[K] extends number | null ? K : never;
}[keyof PlanLimits];

export function hasFeature(limits: PlanLimits, key: FeatureKey): boolean {
  return limits[key] === true;
}

/** Returns true when `current + increment` stays within the quota. */
export function withinQuota(limits: PlanLimits, key: QuotaKey, current: number, increment = 1): boolean {
  const max = limits[key];
  return max === null || current + increment <= max;
}

/**
 * Effective member limit: workspace owners can lower (never raise) the plan's seat cap
 * via `customSeatLimit` in the dashboard.
 */
export function effectiveSeatLimit(limits: PlanLimits, customSeatLimit: number | null): number | null {
  if (customSeatLimit == null) return limits.maxMembers;
  if (limits.maxMembers == null) return customSeatLimit;
  return Math.min(customSeatLimit, limits.maxMembers);
}

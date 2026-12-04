import { eq } from 'drizzle-orm';
import {
  PLANS,
  effectiveSeatLimit,
  hasFeature,
  withinQuota,
  type FeatureKey,
  type PlanId,
  type PlanLimits,
  type QuotaKey,
} from '@playworks/shared';
import { db } from './db';
import { plans } from './db/schema';
import { HttpApiError } from './lib/errors';

export async function getPlanLimits(planId: string): Promise<PlanLimits> {
  const row = await db.select().from(plans).where(eq(plans.id, planId)).get();
  if (row) {
    try {
      return JSON.parse(row.limitsJson) as PlanLimits;
    } catch {
      // fall through to shared default
    }
  }
  const fallback = PLANS[planId as PlanId] ?? PLANS.starter;
  return fallback.limits;
}

export function assertFeature(
  limits: PlanLimits,
  feature: FeatureKey,
  requiredPlan: PlanId = 'pro',
  message?: string,
): void {
  if (!hasFeature(limits, feature)) {
    throw new HttpApiError(
      402,
      'FEATURE_LOCKED',
      message ?? `Fitur ini hanya tersedia di paket ${PLANS[requiredPlan].name} ke atas.`,
      { feature, requiredPlan },
    );
  }
}

export function assertQuota(
  limits: PlanLimits,
  quota: QuotaKey,
  current: number,
  increment = 1,
  message?: string,
): void {
  if (!withinQuota(limits, quota, current, increment)) {
    throw new HttpApiError(
      402,
      'QUOTA_EXCEEDED',
      message ?? `Kuota ${quota} untuk paket Anda sudah penuh.`,
      { quota, limit: limits[quota], current },
    );
  }
}

export function assertSeatQuota(
  limits: PlanLimits,
  customSeatLimit: number | null,
  currentMembers: number,
  increment = 1,
): void {
  const limit = effectiveSeatLimit(limits, customSeatLimit);
  if (limit !== null && currentMembers + increment > limit) {
    throw new HttpApiError(
      402,
      'QUOTA_EXCEEDED',
      `Kursi karyawan penuh (${currentMembers}/${limit}). Minta admin menaikkan batas atau upgrade paket.`,
      { quota: 'maxMembers', limit, current: currentMembers },
    );
  }
}

export function assertEmailDomainAllowed(
  allowedDomains: string[],
  email: string | null | undefined,
): void {
  if (allowedDomains.length === 0) return;
  const domain = (email ?? '').split('@')[1]?.toLowerCase().trim();
  const normalized = allowedDomains.map((d) => d.toLowerCase().trim()).filter(Boolean);
  if (!domain || !normalized.includes(domain)) {
    throw new HttpApiError(
      403,
      'DOMAIN_NOT_ALLOWED',
      `Akses dibatasi hanya untuk email dengan domain: ${normalized.join(', ')}.`,
      { allowedDomains: normalized },
    );
  }
}

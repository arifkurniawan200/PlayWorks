import { Hono } from 'hono';
import { PLAN_ORDER, PLANS, type PlanDefinition, type PlanId, type PlanLimits } from '@playworks/shared';
import { db } from '../db';
import { plans } from '../db/schema';

export const planRoutes = new Hono().get('/', async (c) => {
  const rows = await db.select().from(plans).all();
  const byId = new Map(rows.map((r) => [r.id, r]));

  const list: PlanDefinition[] = PLAN_ORDER.map((id) => {
    const row = byId.get(id);
    if (!row) return PLANS[id];
    try {
      return {
        id: row.id as PlanId,
        name: row.name,
        tagline: row.tagline,
        priceMonthlyIdr: row.priceMonthlyIdr,
        limits: JSON.parse(row.limitsJson) as PlanLimits,
      };
    } catch {
      return PLANS[id];
    }
  });

  return c.json({ plans: list });
});

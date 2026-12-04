import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { PLAN_ORDER, PLANS } from '@playworks/shared';
import { config } from '../config';
import * as schema from './schema';

function resolveLibsqlUrl(): string {
  const customUrl = (process.env.DATABASE_URL ?? '').trim();
  if (customUrl) return customUrl;
  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
  return pathToFileURL(config.databasePath).href;
}

export const client = createClient({
  url: resolveLibsqlUrl(),
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
});

export const db = drizzle(client, { schema });

/**
 * Ensures tables exist (idempotent DDL matching schema.ts & drizzle migrations)
 * and seeds/upserts the `plans` table from `@playworks/shared`.
 */
export async function initDatabase(): Promise<void> {
  await client.execute('PRAGMA foreign_keys = ON');
  await client.execute('PRAGMA journal_mode = WAL').catch(() => {});

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      price_monthly_idr INTEGER,
      limits_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT UNIQUE,
      name TEXT NOT NULL,
      picture_url TEXT,
      avatar_json TEXT NOT NULL,
      provider TEXT NOT NULL,
      google_sub TEXT UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES plans(id),
      custom_seat_limit INTEGER,
      allow_guests INTEGER NOT NULL DEFAULT 1,
      guest_checkin_enabled INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT,
      allowed_domains_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      desk_label TEXT,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS invites (
      id TEXT PRIMARY KEY NOT NULL,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member',
      expires_at TEXT,
      max_uses INTEGER,
      uses INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS floors (
      id TEXT PRIMARY KEY NOT NULL,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      floor_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      map_data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS floors_ws_idx_unique ON floors (workspace_id, floor_index);

    CREATE TABLE IF NOT EXISTS guest_passes (
      id TEXT PRIMARY KEY NOT NULL,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      avatar_json TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    await db
      .insert(schema.plans)
      .values({
        id: plan.id,
        name: plan.name,
        tagline: plan.tagline,
        priceMonthlyIdr: plan.priceMonthlyIdr,
        limitsJson: JSON.stringify(plan.limits),
      })
      .onConflictDoUpdate({
        target: schema.plans.id,
        set: {
          name: plan.name,
          tagline: plan.tagline,
          priceMonthlyIdr: plan.priceMonthlyIdr,
          limitsJson: JSON.stringify(plan.limits),
        },
      });
  }
}

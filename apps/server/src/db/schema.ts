import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const plans = sqliteTable('plans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  priceMonthlyIdr: integer('price_monthly_idr'),
  limitsJson: text('limits_json').notNull(),
});

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique(),
  name: text('name').notNull(),
  pictureUrl: text('picture_url'),
  avatarJson: text('avatar_json').notNull(),
  provider: text('provider').notNull(), // 'google' | 'dev'
  googleSub: text('google_sub').unique(),
  createdAt: text('created_at').notNull(),
});

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  planId: text('plan_id')
    .notNull()
    .references(() => plans.id),
  customSeatLimit: integer('custom_seat_limit'),
  allowGuests: integer('allow_guests', { mode: 'boolean' }).notNull().default(true),
  guestCheckinEnabled: integer('guest_checkin_enabled', { mode: 'boolean' }).notNull().default(false),
  passwordHash: text('password_hash'),
  allowedDomainsJson: text('allowed_domains_json').notNull().default('[]'),
  createdAt: text('created_at').notNull(),
});

export const workspaceMembers = sqliteTable(
  'workspace_members',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // 'owner' | 'admin' | 'mapmaker' | 'member' | 'guest'
    deskLabel: text('desk_label'),
    joinedAt: text('joined_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);

export const invites = sqliteTable('invites', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  role: text('role').notNull().default('member'),
  expiresAt: text('expires_at'),
  maxUses: integer('max_uses'),
  uses: integer('uses').notNull().default(0),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: text('created_at').notNull(),
});

export const floors = sqliteTable(
  'floors',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    floorIndex: integer('floor_index').notNull(),
    name: text('name').notNull(),
    mapDataJson: text('map_data_json').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('floors_ws_idx_unique').on(t.workspaceId, t.floorIndex)],
);

export const guestPasses = sqliteTable('guest_passes', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  avatarJson: text('avatar_json').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

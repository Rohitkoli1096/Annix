import { relations } from 'drizzle-orm';
import { integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import type { MandairyDatabase } from '../../server/types.ts';

// Firebase-linked platform users table
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('MEMBER'),
  messId: text('mess_id').notNull().default('main-mess'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Registered mess workspaces metadata table
export const messWorkspaces = pgTable('mess_workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  ownerUserId: integer('owner_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow(),
});

// Transactional application state store in Cloud SQL PostgreSQL
export const messmateState = pgTable('messmate_state', {
  stateKey: text('state_key').primaryKey(),
  payload: jsonb('payload').$type<MandairyDatabase>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  ownedMesses: many(messWorkspaces),
}));

export const messWorkspacesRelations = relations(messWorkspaces, ({ one }) => ({
  owner: one(users, {
    fields: [messWorkspaces.ownerUserId],
    references: [users.id],
  }),
}));

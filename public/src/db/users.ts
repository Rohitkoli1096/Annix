import { eq } from 'drizzle-orm';
import { db, isCloudSqlConfigured } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  opts?: { displayName?: string; role?: string; messId?: string }
) {
  if (!isCloudSqlConfigured()) return null;
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: opts?.displayName ?? null,
        role: opts?.role ?? 'MEMBER',
        messId: opts?.messId ?? 'main-mess',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(opts?.displayName ? { displayName: opts.displayName } : {}),
          ...(opts?.role ? { role: opts.role } : {}),
          ...(opts?.messId ? { messId: opts.messId } : {}),
        },
      })
      .returning();

    return result[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUsers() {
  if (!isCloudSqlConfigured()) return [];
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error('Database query failed in getUsers:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  if (!isCloudSqlConfigured()) return null;
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

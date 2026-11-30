import { eq, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type UserRole = 'owner' | 'admin' | 'kasir';

export interface PublicUser {
  id: number;
  uid: string | null;
  username: string;
  name: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export function serializeUser(row: typeof users.$inferSelect): PublicUser {
  const role = normalizeUserRole(row.role);
  return {
    id: row.id,
    uid: row.uid ?? null,
    username: row.username,
    name: row.name,
    full_name: row.name,
    email: row.email ?? null,
    role,
    created_at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function normalizeUserRole(raw: string | undefined | null): UserRole {
  const lower = String(raw ?? 'kasir').trim().toLowerCase();
  if (lower === 'owner') return 'owner';
  if (lower === 'admin') return 'admin';
  return 'kasir';
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<PublicUser> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const baseUsername = (cleanEmail.split('@')[0] || 'user')
      .replace(/[^a-z0-9_.-]/g, '')
      .slice(0, 24) || 'user';

    // Check if an existing user already has this uid or email
    const existing = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, uid), eq(users.email, cleanEmail)))
      .limit(1);

    if (existing.length > 0 && !existing[0].uid) {
      const updated = await db
        .update(users)
        .set({
          uid,
          email: cleanEmail,
          name: displayName?.trim() || existing[0].name,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return serializeUser(updated[0]);
    }

    // If this is the very first user in the database, assign 'owner'
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const isFirstUser = (countRows[0]?.count ?? 0) === 0;
    const candidateUsername = `${baseUsername}_${uid.slice(0, 6).toLowerCase()}`;

    const result = await db
      .insert(users)
      .values({
        uid,
        username: existing[0]?.username ?? candidateUsername,
        name: displayName?.trim() || existing[0]?.name || baseUsername,
        email: cleanEmail,
        role: existing[0]?.role ?? (isFirstUser ? 'owner' : 'kasir'),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    return serializeUser(result[0]);
  } catch (error) {
    console.error('Failed to sync Firebase user:', error);
    throw new Error('Gagal menyinkronkan akun pengguna.', { cause: error });
  }
}

export async function getUserCount(): Promise<number> {
  try {
    const rows = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    return rows[0]?.count ?? 0;
  } catch (error) {
    console.error('Failed to count users:', error);
    throw new Error('Gagal memeriksa jumlah akun.', { cause: error });
  }
}

export async function getAdminOrOwnerCount(): Promise<number> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(or(eq(users.role, 'admin'), eq(users.role, 'owner')));
    return rows[0]?.count ?? 0;
  } catch (error) {
    console.error('Failed to count admins:', error);
    throw new Error('Gagal memeriksa akun admin.', { cause: error });
  }
}

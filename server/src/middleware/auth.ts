import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DbClient } from '../db/dbClient.js';
import { seedHouseholdData } from '../db/seed.js';
import { ensureMemberInDirectory } from '../services/memberDirectoryService.js';

export interface AuthUser {
  id: string;
  email?: string;
  inviteCode?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  householdId?: string;
  householdRole?: 'owner' | 'member';
}

export function generateInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export async function generateUniqueInviteCode(db: DbClient, maxAttempts = 10): Promise<string> {
  for (let i = 0; i < maxAttempts; i++) {
    const code = generateInviteCode();
    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM households WHERE invite_code = ?',
      [code],
    );
    if (!existing) return code;
  }
  throw new Error('Failed to generate a unique invite code');
}

function getSupabaseAuthClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const inFlightHouseholdCreation = new Map<
  string,
  Promise<{ householdId: string; role: 'owner' | 'member' }>
>();

async function resolveOrCreateHousehold(
  db: DbClient,
  userId: string,
  requestedHouseholdId?: string,
  pendingInviteCode?: string,
): Promise<{ householdId: string; role: 'owner' | 'member' } | 'forbidden'> {
  const validRequestedId =
    requestedHouseholdId && (db.dialect !== 'postgres' || UUID_RE.test(requestedHouseholdId))
      ? requestedHouseholdId
      : undefined;

  if (validRequestedId) {
    const member = await db.queryOne<{ household_id: string; role: 'owner' | 'member' }>(
      'SELECT household_id, role FROM household_members WHERE household_id = ? AND user_id = ?',
      [validRequestedId, userId],
    );
    if (!member) return 'forbidden';
    return { householdId: member.household_id, role: member.role };
  }

  const existing = await db.queryOne<{ household_id: string; role: 'owner' | 'member' }>(
    'SELECT household_id, role FROM household_members WHERE user_id = ? ORDER BY joined_at ASC LIMIT 1',
    [userId],
  );
  if (existing) {
    return { householdId: existing.household_id, role: existing.role };
  }

  const pending = inFlightHouseholdCreation.get(userId);
  if (pending) {
    return pending;
  }

  const creationPromise = (async (): Promise<{ householdId: string; role: 'owner' | 'member' }> => {
    const recheck = await db.queryOne<{ household_id: string; role: 'owner' | 'member' }>(
      'SELECT household_id, role FROM household_members WHERE user_id = ? ORDER BY joined_at ASC LIMIT 1',
      [userId],
    );
    if (recheck) {
      return { householdId: recheck.household_id, role: recheck.role };
    }

    // If user signed up with an invite code, join that existing household instead of creating a new one
    if (pendingInviteCode && pendingInviteCode.trim().length >= 4) {
      const code = pendingInviteCode.trim().toUpperCase();
      const target = await db.queryOne<{ id: string }>(
        'SELECT id FROM households WHERE invite_code = ?',
        [code],
      );
      if (target) {
        await db.run(
          `INSERT INTO household_members (household_id, user_id, role)
           VALUES (?, ?, 'member')
           ON CONFLICT (household_id, user_id) DO NOTHING`,
          [target.id, userId],
        );
        return { householdId: target.id, role: 'member' };
      }
    }

    // First-time user: create a personal household & seed common Indian pantry + recipes
    const newId = crypto.randomUUID();
    const inviteCode = await generateUniqueInviteCode(db);
    await db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO households (id, name, invite_code, created_by) VALUES (?, ?, ?, ?)',
        [newId, 'My Kitchen', inviteCode, userId],
      );
      await tx.run(
        'INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, ?)',
        [newId, userId, 'owner'],
      );
    });
    await seedHouseholdData(db, newId);
    return { householdId: newId, role: 'owner' };
  })();

  inFlightHouseholdCreation.set(userId, creationPromise);
  try {
    return await creationPromise;
  } finally {
    inFlightHouseholdCreation.delete(userId);
  }
}

const tokenCache = new Map<string, { user: AuthUser; expiresAt: number }>();
const TOKEN_CACHE_TTL_MS = 60_000;

async function verifySupabaseToken(
  supabase: SupabaseClient,
  token: string,
): Promise<AuthUser | null> {
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    tokenCache.delete(hash);
    return null;
  }

  const metaInvite =
    typeof data.user.user_metadata?.invite_code === 'string'
      ? data.user.user_metadata.invite_code.trim()
      : undefined;
  const user: AuthUser = { id: data.user.id, email: data.user.email, inviteCode: metaInvite };
  if (tokenCache.size >= 500) {
    const firstKey = tokenCache.keys().next().value;
    if (firstKey) tokenCache.delete(firstKey);
  }
  tokenCache.set(hash, { user, expiresAt: now + TOKEN_CACHE_TTL_MS });
  return user;
}

export function createAuthMiddleware(db: DbClient) {
  const supabase = getSupabaseAuthClient();

  if (!supabase && process.env.NODE_ENV === 'production') {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_PUBLISHABLE_KEY) must be configured in production.',
    );
  }

  return async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const requestedHouseholdId =
        typeof req.headers['x-household-id'] === 'string'
          ? req.headers['x-household-id'].trim()
          : undefined;
      const headerInviteCode =
        typeof req.headers['x-invite-code'] === 'string'
          ? req.headers['x-invite-code'].trim()
          : undefined;

      if (supabase) {
        const authHeader = req.headers.authorization;
        const token =
          typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
            ? authHeader.slice(7).trim()
            : '';

        if (!token) {
          res.status(401).json({ error: 'Authentication required' });
          return;
        }

        const user = await verifySupabaseToken(supabase, token);
        if (!user) {
          res.status(401).json({ error: 'Invalid or expired session token' });
          return;
        }

        req.user = user;
        const resolved = await resolveOrCreateHousehold(
          db,
          user.id,
          requestedHouseholdId,
          headerInviteCode || user.inviteCode,
        );
        if (resolved === 'forbidden') {
          res.status(403).json({ error: 'You do not have access to this household' });
          return;
        }
        req.householdId = resolved.householdId;
        req.householdRole = resolved.role;
        await ensureMemberInDirectory(db, resolved.householdId, user);
        next();
        return;
      }

      // Local dev / automated test mode (non-production without Supabase env vars)
      const testUserId =
        typeof req.headers['x-test-user-id'] === 'string' &&
        req.headers['x-test-user-id'].trim() !== ''
          ? req.headers['x-test-user-id'].trim()
          : 'default-user';

      req.user = { id: testUserId, email: `${testUserId}@local.test` };
      const resolved = await resolveOrCreateHousehold(
        db,
        testUserId,
        requestedHouseholdId,
        headerInviteCode,
      );
      if (resolved === 'forbidden') {
        res.status(403).json({ error: 'You do not have access to this household' });
        return;
      }
      req.householdId = resolved.householdId;
      req.householdRole = resolved.role;
      await ensureMemberInDirectory(db, resolved.householdId, req.user);
      next();
    } catch (err) {
      next(err);
    }
  };
}

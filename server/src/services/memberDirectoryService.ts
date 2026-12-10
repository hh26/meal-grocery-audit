import type { DbClient } from '../db/dbClient.js';

export interface MemberDirectoryEntry {
  name: string;
  email?: string;
}

const DIRECTORY_KEY = 'member_directory';
const knownDirectoryKeys = new Set<string>();

export function defaultNameFromEmail(email?: string): string {
  if (!email) return 'Kitchen Member';
  const local = email.split('@')[0]?.trim();
  return local && local.length > 0 ? local : email;
}

export async function getMemberDirectory(
  db: DbClient,
  householdId: string,
): Promise<Record<string, MemberDirectoryEntry>> {
  const row = await db.queryOne<{ value: string }>(
    'SELECT value FROM app_settings WHERE household_id = ? AND key = ?',
    [householdId, DIRECTORY_KEY],
  );
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, MemberDirectoryEntry>) : {};
  } catch {
    return {};
  }
}

export async function saveMemberDirectory(
  db: DbClient,
  householdId: string,
  directory: Record<string, MemberDirectoryEntry>,
): Promise<void> {
  await db.run(
    `INSERT INTO app_settings (household_id, key, value)
     VALUES (?, ?, ?)
     ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value`,
    [householdId, DIRECTORY_KEY, JSON.stringify(directory)],
  );
}

export async function ensureMemberInDirectory(
  db: DbClient,
  householdId: string,
  user: { id: string; email?: string },
): Promise<void> {
  const cacheKey = `${householdId}:${user.id}`;
  if (knownDirectoryKeys.has(cacheKey)) return;

  const directory = await getMemberDirectory(db, householdId);
  const existing = directory[user.id];
  if (existing && existing.name && (!user.email || existing.email)) {
    knownDirectoryKeys.add(cacheKey);
    return;
  }

  directory[user.id] = {
    name: existing?.name || defaultNameFromEmail(user.email),
    email: existing?.email || user.email,
  };
  await saveMemberDirectory(db, householdId, directory);
  knownDirectoryKeys.add(cacheKey);
}

export async function updateMemberDisplayName(
  db: DbClient,
  householdId: string,
  userId: string,
  name: string,
  email?: string,
): Promise<MemberDirectoryEntry> {
  const directory = await getMemberDirectory(db, householdId);
  const next: MemberDirectoryEntry = {
    name: name.trim(),
    email: email || directory[userId]?.email,
  };
  directory[userId] = next;
  await saveMemberDirectory(db, householdId, directory);
  knownDirectoryKeys.add(`${householdId}:${userId}`);
  return next;
}

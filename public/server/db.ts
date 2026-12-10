import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq, notInArray, sql } from 'drizzle-orm';
import { db, isCloudSqlConfigured } from '../src/db/index.ts';
import { messmateState, messWorkspaces, users } from '../src/db/schema.ts';
import { getTodayIST } from './time.ts';
import type { MandairyDatabase, MessWorkspaceRecord } from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'mandairy_db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const PRIMARY_STATE_KEY = 'primary';

function randomToken(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

export function createMessWorkspace(opts?: { id?: string; name?: string }): MessWorkspaceRecord {
  const today = getTodayIST();
  const now = new Date().toISOString();
  const id = opts?.id?.trim() || `mess_${crypto.randomBytes(6).toString('hex')}`;
  const name = opts?.name?.trim() || 'Annix Central Mess';

  return {
    messConfig: {
      id,
      name,
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      subscriptionTier: 'FREE',
      subscriptionPlanId: 'FREE',
      freeSeatLimit: 30,
      proPlanPriceInr: 99,
      enterprisePlanPriceInr: 299,
      status: 'ACTIVE',
      createdAt: now,
      rebateRules: {
        enabled: true,
        minContinuousAbsentDays: 3,
        rebatePerDay: 80,
        rebateMode: 'FIXED_PER_DAY',
        rebatePercent: 75,
        streakCountMode: 'ALL_STREAK_DAYS',
        defaultMonthlyBaseFee: 3200,
        lunchOnlyMonthlyBaseFee: 1800,
        dinnerOnlyMonthlyBaseFee: 1800,
        billingModel: 'POSTPAID',
      },
      mealCutoff: {
        lunchCutoffTime: '11:30',
        dinnerCutoffTime: '19:00',
        lunchServingWindow: '12:30 PM – 2:30 PM',
        dinnerServingWindow: '7:30 PM – 9:30 PM',
        guestPlateRateInr: 80,
      },
      paymentQr: {
        upiId: '',
        payeeName: name,
        imageUrl: '',
        dynamicAmountPrefill: true,
        instructions: 'Scan & pay using any UPI app, then submit your 12-digit UTR number for verification.',
        version: 1,
        updatedAt: now,
        history: [],
      },
      dailyQr: {
        lunchToken: randomToken('LCH'),
        dinnerToken: randomToken('DNR'),
        generalToken: randomToken('GEN'),
        activeShift: 'AUTO',
        version: 1,
        rotatedAt: now,
        rotatedBy: 'System Initialization',
      },
      whatsappSettings: {
        enabled: false,
        notifyMealOff: true,
        notifyFeeDue: true,
        notifyRebate: true,
        senderPhone: '',
        senderPhoneVerified: false,
      },
      emailSettings: {
        enabled: true,
        notifyMemberWelcome: true,
        notifyFeeDue: true,
        notifyMealOff: false,
        replyToEmail: '',
      },
      automation: {
        autoEodEnabled: true,
        autoRotateDailyQr: true,
        autoCheckoutHours: 3,
        autoLowStockAlert: true,
        autoMonthlyInvoiceRollover: true,
        autoAiMenuEnabled: true,
        autoAiOpsGuardEnabled: true,
      },
    },
    users: [],
    removedMembers: [],
    mealSchedules: {
      [today]: {
        date: today,
        lunch: {
          status: 'ON',
          items: [],
          note: '',
          updatedAt: now,
        },
        dinner: {
          status: 'ON',
          items: [],
          note: '',
          updatedAt: now,
        },
        updatedAt: now,
      },
    },
    mealRsvps: [],
    menuPolls: [],
    guestMealRequests: [],
    attendance: [],
    leaves: [],
    extraCharges: [],
    invoices: [],
    payments: [],
    subscriptionOrders: [],
    expenses: [],
    adminNotes: [],
    feedback: [],
    inventory: [],
    notices: [],
    tickets: [],
    whatsappLogs: [],
    emailLogs: [],
  };
}

export function createInitialDatabase(): MandairyDatabase {
  const primary = createMessWorkspace({
    id: 'main-mess',
    name: 'Annix Central Mess',
  });
  return {
    ...primary,
    superAdmins: [],
    messes: [],
    contactInquiries: [],
    newsletterSubscribers: [],
    deviceSessions: [],
  };
}

let writeQueue: Promise<void> = Promise.resolve();

function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export async function getDatabaseMode(): Promise<'cloudsql' | 'json-file'> {
  return isCloudSqlConfigured() ? 'cloudsql' : 'json-file';
}

function hydrateMessWorkspace(
  parsed: Partial<MessWorkspaceRecord>,
  fallbackId?: string,
  fallbackName?: string
): MessWorkspaceRecord {
  const defaults = createMessWorkspace({
    id: fallbackId || parsed.messConfig?.id || 'main-mess',
    name: fallbackName || parsed.messConfig?.name || 'Annix Central Mess',
  });
  const users = Array.isArray(parsed.users)
    ? parsed.users.map((u, idx) => ({
        ...u,
        mealPlanType:
          u.mealPlanType === 'LUNCH_ONLY' || u.mealPlanType === 'DINNER_ONLY'
            ? u.mealPlanType
            : ('FULL_TIME' as const),
        memberCode:
          typeof u.memberCode === 'string' && u.memberCode.trim()
            ? u.memberCode
            : u.role === 'ADMIN'
              ? 'MM-ADM'
              : u.role === 'STAFF'
                ? `MM-STF-${String(idx + 1).padStart(2, '0')}`
                : `MM-${String(idx + 101)}`,
      }))
    : [];

  return {
    messConfig: {
      ...defaults.messConfig,
      ...(parsed.messConfig ?? {}),
      proPlanPriceInr:
        !parsed.messConfig?.proPlanPriceInr || parsed.messConfig.proPlanPriceInr === 999
          ? 99
          : parsed.messConfig.proPlanPriceInr,
      enterprisePlanPriceInr:
        !parsed.messConfig?.enterprisePlanPriceInr || parsed.messConfig.enterprisePlanPriceInr === 2499
          ? 299
          : parsed.messConfig.enterprisePlanPriceInr,
      status: parsed.messConfig?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      createdAt: parsed.messConfig?.createdAt || defaults.messConfig.createdAt,
      rebateRules: {
        ...defaults.messConfig.rebateRules,
        ...(parsed.messConfig?.rebateRules ?? {}),
      },
      mealCutoff: {
        ...defaults.messConfig.mealCutoff,
        ...(parsed.messConfig?.mealCutoff ?? {}),
      },
      paymentQr: {
        ...defaults.messConfig.paymentQr,
        ...(parsed.messConfig?.paymentQr ?? {}),
      },
      dailyQr: {
        ...defaults.messConfig.dailyQr,
        ...(parsed.messConfig?.dailyQr ?? {}),
      },
      whatsappSettings: {
        ...defaults.messConfig.whatsappSettings,
        ...(parsed.messConfig?.whatsappSettings ?? {}),
      },
      emailSettings: {
        ...defaults.messConfig.emailSettings!,
        ...(parsed.messConfig?.emailSettings ?? {}),
      },
      automation: {
        ...defaults.messConfig.automation!,
        ...(parsed.messConfig?.automation ?? {}),
      },
    },
    users,
    removedMembers: Array.isArray(parsed.removedMembers) ? parsed.removedMembers : [],
    mealSchedules: parsed.mealSchedules ?? defaults.mealSchedules,
    mealRsvps: Array.isArray(parsed.mealRsvps) ? parsed.mealRsvps : [],
    menuPolls: Array.isArray(parsed.menuPolls) ? parsed.menuPolls : [],
    guestMealRequests: Array.isArray(parsed.guestMealRequests) ? parsed.guestMealRequests : [],
    attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
    leaves: Array.isArray(parsed.leaves) ? parsed.leaves : [],
    extraCharges: Array.isArray(parsed.extraCharges) ? parsed.extraCharges : [],
    invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
    payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    subscriptionOrders: Array.isArray(parsed.subscriptionOrders) ? parsed.subscriptionOrders : [],
    expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
    adminNotes: Array.isArray(parsed.adminNotes) ? parsed.adminNotes : [],
    feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
    inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
    notices: Array.isArray(parsed.notices) ? parsed.notices : [],
    tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
    whatsappLogs: Array.isArray(parsed.whatsappLogs) ? parsed.whatsappLogs : [],
    emailLogs: Array.isArray(parsed.emailLogs) ? parsed.emailLogs : [],
  };
}

function hydrateDatabase(parsed: Partial<MandairyDatabase>): MandairyDatabase {
  const primary = hydrateMessWorkspace(parsed, parsed.messConfig?.id || 'main-mess', parsed.messConfig?.name);
  const messes = Array.isArray(parsed.messes)
    ? parsed.messes
        .filter((m) => m && m.messConfig && m.messConfig.id !== primary.messConfig.id)
        .map((m) => hydrateMessWorkspace(m, m.messConfig?.id, m.messConfig?.name))
    : [];
  const superAdmins = Array.isArray(parsed.superAdmins)
    ? parsed.superAdmins.map((u, idx) => ({
        ...u,
        role: 'SUPER_ADMIN' as const,
        status: u.status === 'ARCHIVED' ? ('ARCHIVED' as const) : ('ACTIVE' as const),
        memberCode:
          typeof u.memberCode === 'string' && u.memberCode.trim()
            ? u.memberCode
            : `MM-OWN-${String(idx + 1).padStart(2, '0')}`,
      }))
    : [];

  return {
    ...primary,
    superAdmins,
    messes,
    contactInquiries: Array.isArray(parsed.contactInquiries) ? parsed.contactInquiries : [],
    newsletterSubscribers: Array.isArray(parsed.newsletterSubscribers) ? parsed.newsletterSubscribers : [],
    deviceSessions: Array.isArray(parsed.deviceSessions) ? parsed.deviceSessions : [],
  };
}

export function resolveMessWorkspace(rootDb: MandairyDatabase, messId?: string): MessWorkspaceRecord {
  if (!messId || messId === rootDb.messConfig.id) return rootDb;
  return rootDb.messes.find((m) => m.messConfig.id === messId) ?? rootDb;
}

export function resolveMessWorkspaceStrict(
  rootDb: MandairyDatabase,
  messId?: string
): MessWorkspaceRecord | null {
  if (!messId || messId === rootDb.messConfig.id) return rootDb;
  return rootDb.messes.find((m) => m.messConfig.id === messId) ?? null;
}

export function getAllMessWorkspaces(rootDb: MandairyDatabase): MessWorkspaceRecord[] {
  return [rootDb, ...rootDb.messes];
}

function loadFromJsonFile(): MandairyDatabase {
  ensureDataDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    saveToJsonFileSync(initial);
    return initial;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<MandairyDatabase>;
  return hydrateDatabase(parsed);
}

function saveToJsonFileSync(dbState: MandairyDatabase): void {
  ensureDataDirs();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(dbState, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

async function persistToCloudSql(dbState: MandairyDatabase): Promise<void> {
  try {
    const now = new Date();
    const workspaces = getAllMessWorkspaces(dbState);

    await db.transaction(async (tx) => {
      // 1. Persist full transactional application state payload
      await tx
        .insert(messmateState)
        .values({
          stateKey: PRIMARY_STATE_KEY,
          payload: dbState,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: messmateState.stateKey,
          set: {
            payload: dbState,
            updatedAt: now,
          },
        });

      // 2. Sync all platform owners, mess admins, staff, and members into public.users
      const seenUids = new Set<string>();
      const domainIdToUid = new Map<string, string>();
      const userRows: Array<{
        uid: string;
        email: string;
        displayName: string;
        role: string;
        messId: string;
      }> = [];

      const pushUserRow = (
        u: MandairyDatabase['superAdmins'][number],
        messId: string
      ) => {
        const preferredGoogleUid = u.status === 'ACTIVE' ? u.googleSub?.trim() : '';
        const uid =
          preferredGoogleUid && !seenUids.has(preferredGoogleUid)
            ? preferredGoogleUid
            : u.id;
        if (seenUids.has(uid)) return;
        seenUids.add(uid);
        domainIdToUid.set(u.id, uid);
        userRows.push({
          uid,
          email: u.email,
          displayName: u.name,
          role: u.status === 'ACTIVE' ? u.role : `${u.role}_${u.status}`,
          messId,
        });
      };

      for (const owner of dbState.superAdmins) {
        pushUserRow(owner, 'PLATFORM');
      }
      for (const ws of workspaces) {
        for (const u of ws.users) {
          pushUserRow(u, ws.messConfig.id);
        }
      }

      const uidToDbId = new Map<string, number>();
      if (userRows.length > 0) {
        const upsertedUsers = await tx
          .insert(users)
          .values(userRows)
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email: sql`excluded.email`,
              displayName: sql`excluded.display_name`,
              role: sql`excluded.role`,
              messId: sql`excluded.mess_id`,
            },
          })
          .returning({ id: users.id, uid: users.uid });
        for (const row of upsertedUsers) {
          uidToDbId.set(row.uid, row.id);
        }
      }

      // 3. Upsert all active/suspended mess workspaces and link each primary admin's users.id
      const workspaceRows = workspaces.map((ws) => {
        const primaryAdmin =
          ws.users.find((u) => u.role === 'ADMIN' && u.status === 'ACTIVE') ??
          ws.users.find((u) => u.role === 'ADMIN');
        const adminUid = primaryAdmin ? domainIdToUid.get(primaryAdmin.id) : undefined;
        const ownerUserId = adminUid ? (uidToDbId.get(adminUid) ?? null) : null;
        return {
          id: ws.messConfig.id,
          name: ws.messConfig.name,
          status: ws.messConfig.status ?? 'ACTIVE',
          ownerUserId,
        };
      });

      const workspaceIds = workspaceRows.map((w) => w.id);
      if (workspaceRows.length > 0) {
        await tx
          .insert(messWorkspaces)
          .values(workspaceRows)
          .onConflictDoUpdate({
            target: messWorkspaces.id,
            set: {
              name: sql`excluded.name`,
              status: sql`excluded.status`,
              ownerUserId: sql`excluded.owner_user_id`,
            },
          });
        await tx
          .delete(messWorkspaces)
          .where(notInArray(messWorkspaces.id, workspaceIds));
      } else {
        await tx.delete(messWorkspaces);
      }

      // 4. Remove stale/deleted user rows after mess_workspaces FK references are updated
      const allUids = Array.from(seenUids);
      if (allUids.length > 0) {
        await tx.delete(users).where(notInArray(users.uid, allUids));
      } else {
        await tx.delete(users);
      }
    });
  } catch (error) {
    console.error('Database query failed in persistToCloudSql:', error);
    throw new Error('Database write failed. Please try again later.', { cause: error });
  }
}

export async function readDb(): Promise<MandairyDatabase> {
  if (isCloudSqlConfigured()) {
    try {
      const rows = await db
        .select()
        .from(messmateState)
        .where(eq(messmateState.stateKey, PRIMARY_STATE_KEY))
        .limit(1);

      if (rows[0]?.payload) {
        return hydrateDatabase(rows[0].payload);
      }

      const seed = fs.existsSync(DB_FILE) ? loadFromJsonFile() : createInitialDatabase();
      await persistToCloudSql(seed);
      return seed;
    } catch (error) {
      console.error('Database query failed in readDb:', error);
      throw new Error('Database read failed. Please try again later.', { cause: error });
    }
  }
  return loadFromJsonFile();
}

export async function updateDb<T>(mutator: (db: MandairyDatabase) => T | Promise<T>): Promise<T> {
  let result!: T;
  const task = writeQueue.then(async () => {
    const dbState = await readDb();
    result = await mutator(dbState);
    if (isCloudSqlConfigured()) {
      await persistToCloudSql(dbState);
      return;
    }
    saveToJsonFileSync(dbState);
  });
  writeQueue = task.catch(() => undefined);
  await task;
  return result;
}

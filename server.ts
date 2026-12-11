import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import { build as buildViteApp, createServer as createViteServer } from 'vite';
import {
  type AutoAiMenuResult,
  type AutoAiOpsGuardResult,
  generateAutonomousOpsGuardBriefing,
  generateAutonomousTomorrowMenu,
  generateDemandForecast,
  generateMonthlyDigest,
  generateSmartMenuPlan,
  isGeminiConfigured,
} from './server/ai.ts';
import {
  type AuthenticatedRequest,
  type AuthTokenPayload,
  clearSessionCookie,
  createDeviceSessionToken,
  csrfCookieGuard,
  extractSessionToken,
  getJwtSecret,
  hashDeviceSessionToken,
  hashPassword,
  requireAuth as jwtRequireAuth,
  requireRole,
  setSessionCookie,
  toPublicUser,
  verifyAuthToken,
  verifyPassword,
} from './server/auth.ts';
import {
  createMessWorkspace,
  getAllMessWorkspaces,
  getDatabaseMode,
  readDb,
  resolveMessWorkspace,
  resolveMessWorkspaceStrict,
  updateDb,
  UPLOADS_DIR,
} from './server/db.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { verifyFirebaseIdToken } from './src/middleware/auth.ts';
import {
  buildMailtoUrl,
  buildUpiUri,
  buildWhatsAppShareUrl,
  createRazorpayOrder,
  dispatchMemberTransferOtpEmail,
  dispatchMemberWelcomeCredentialsEmail,
  dispatchMessRegisteredOwnerEmail,
  dispatchPasswordRecoveryCredentialsEmail,
  dispatchPasswordRecoveryOtpEmail,
  generateQrDataUrl,
  getEmailProvider,
  getRazorpayKeyMode,
  isCloudinaryConfigured,
  isEmailConfigured,
  isRazorpayConfigured,
  isWhatsAppConfigured,
  saveImageAsset,
  sendEmailMessage,
  sendPhoneOtpViaGateway,
  sendWhatsAppMessage,
  verifyAndFetchRazorpayCapture,
  verifyGoogleIdToken,
  verifyRazorpayWebhookSignature,
} from './server/integrations.ts';
import { normalizeAndValidateMobile } from './src/lib/phone.ts';
import {
  createDailyShiftQrPayload,
  createMemberPassQrPayload,
  createPaymentReceiptQrPayload,
  createSubscriptionInvoiceQrPayload,
  parseMessMateQr,
  verifySignedQrObject,
} from './server/qr.ts';
import {
  canActivateMember,
  computeAnalyticsSummary,
  computeDailyFoodRatingSummary,
  computeMemberDiningInsights,
  computeSubscriptionPricing,
  generateMemberCode,
  getEffectivePlanId,
  getOrCreateMealSchedule,
  getPlanDefaultFee,
  getRequiredPlanForFeature,
  getSeatStats,
  getSubscriptionPlansCatalog,
  hasPlanFeature,
  type PlanGatedFeature,
  processEodAutoAbsent,
  recalculateInvoicesForMonth,
  recalculateMemberInvoice,
  runScheduledMessAutomation,
  toPublicMessConfig,
  VALID_FOOD_QUALITY_TAGS,
} from './server/logic.ts';
import {
  addDays,
  enumerateDates,
  getCurrentMealShiftIST,
  getCurrentMonthIST,
  getCurrentTimeHHMMIST,
  getTodayIST,
  isPastCutoffForDate,
  isValidDateStr,
  isValidMonthStr,
  isValidTimeHHMM,
} from './server/time.ts';
import type {
  AdminNoteCategory,
  DietaryPreference,
  DiningMode,
  ExpenseCategory,
  ExpensePaymentMode,
  FoodQualityTag,
  MealPlanType,
  MealType,
  MenuPollPublic,
  ParcelStatus,
  PaymentMethod,
  RemovedMemberRecord,
  SubscriptionBillingCycle,
  SubscriptionPlanId,
  SuperAdminGlobalUser,
  SuperAdminMessDetailsResponse,
  SuperAdminMessSummary,
  TicketCategory,
  TicketStatus,
  UserRole,
} from './src/types.ts';
import type {
  DeviceSessionRecord,
  MandairyDatabase,
  MenuPollRecord,
  MessWorkspaceRecord,
  StoredUser,
} from './server/types.ts';

function parseUserAgentSummary(uaRaw?: string): {
  deviceType: 'MOBILE' | 'TABLET' | 'DESKTOP';
  deviceLabel: string;
  browser: string;
  os: string;
} {
  const ua = (uaRaw || '').toString();
  let deviceType: 'MOBILE' | 'TABLET' | 'DESKTOP' = 'DESKTOP';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'TABLET';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'MOBILE';
  }

  let os = 'Unknown OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Web Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  const deviceLabel =
    os === 'Unknown OS'
      ? deviceType === 'MOBILE'
        ? `${browser} Mobile`
        : deviceType === 'TABLET'
          ? `${browser} Tablet`
          : `${browser} Desktop`
      : `${browser} on ${os}`;

  return { deviceType, deviceLabel, browser, os };
}

function createPersistedDeviceSession(
  rootDb: MandairyDatabase,
  user: Pick<StoredUser, 'id' | 'role' | 'email'>,
  messId?: string,
  req?: express.Request
): string {
  const token = createDeviceSessionToken();
  const now = new Date().toISOString();
  const resolvedMessId = messId ?? (user.role === 'SUPER_ADMIN' ? 'PLATFORM' : 'main-mess');
  const uaInfo = parseUserAgentSummary(req?.get('user-agent'));
  const record: DeviceSessionRecord = {
    id: `sess_${crypto.randomUUID()}`,
    tokenHash: hashDeviceSessionToken(token),
    userId: user.id,
    role: user.role,
    email: user.email,
    messId: resolvedMessId,
    deviceType: uaInfo.deviceType,
    deviceLabel: uaInfo.deviceLabel,
    browser: uaInfo.browser,
    os: uaInfo.os,
    createdAt: now,
    lastSeenAt: now,
  };
  if (!Array.isArray(rootDb.deviceSessions)) {
    rootDb.deviceSessions = [];
  }
  rootDb.deviceSessions.unshift(record);
  if (rootDb.deviceSessions.length > 500) {
    rootDb.deviceSessions = rootDb.deviceSessions.slice(0, 500);
  }
  return token;
}

async function resolveAuthPayloadFromToken(
  token: string | null,
  preloadedDb?: MandairyDatabase
): Promise<{ payload: AuthTokenPayload | null; rootDb?: MandairyDatabase }> {
  if (!token) return { payload: null, rootDb: preloadedDb };
  if (token.startsWith('ds_')) {
    const rootDb = preloadedDb ?? (await readDb());
    const tokenHash = hashDeviceSessionToken(token);
    const sess = (rootDb.deviceSessions ?? []).find((s) => s.tokenHash === tokenHash);
    if (!sess) return { payload: null, rootDb };
    return {
      payload: {
        userId: sess.userId,
        role: sess.role,
        email: sess.email,
        messId: sess.messId,
      },
      rootDb,
    };
  }
  return { payload: verifyAuthToken(token), rootDb: preloadedDb };
}

function toPublicPoll(poll: MenuPollRecord, userId: string): MenuPollPublic {
  const totalVotes = poll.options.reduce((sum, opt) => sum + opt.voterIds.length, 0);
  return {
    id: poll.id,
    question: poll.question,
    mealType: poll.mealType,
    targetDate: poll.targetDate,
    status: poll.status,
    totalVotes,
    options: poll.options.map((opt) => ({
      id: opt.id,
      label: opt.label,
      voteCount: opt.voterIds.length,
      votedByMe: opt.voterIds.includes(userId),
    })),
    createdAt: poll.createdAt,
    createdBy: poll.createdBy,
  };
}

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';
const nginxPort = Number(process.env.NGINX_PORT) || 8080;
const envPort = Number(process.env.PORT);
const PORT =
  !isProd && (!envPort || envPort === nginxPort)
    ? Number(process.env.DEFAULT_APP_PORT) || 3000
    : envPort || 3000;

function isNonEmptyString(val: unknown, maxLen = 200): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.trim().length <= maxLen;
}

function sanitizeEmail(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

interface PendingForgotPasswordChallenge {
  email: string;
  userId: string;
  messId: string;
  messName: string;
  salt: string;
  otpHash: string;
  expiresAtMs: number;
  attempts: number;
}

const pendingForgotPasswordOtps = new Map<string, PendingForgotPasswordChallenge>();

function generateReadableRecoveryPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$!';
  const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
  const chars = [
    'A',
    'n',
    'x',
    pick(symbols),
    pick(upper),
    pick(digits),
    pick(lower),
    pick(digits),
    pick(upper),
    pick(lower),
    pick(digits),
    pick(lower),
  ];
  return chars.join('');
}

function enforcePlanFeature(
  ws: MessWorkspaceRecord,
  feature: PlanGatedFeature
): {
  status: 402;
  body: {
    error: string;
    code: 'PLAN_UPGRADE_REQUIRED';
    requiredPlan: 'PRO' | 'ENTERPRISE';
    currentPlan: 'FREE' | 'PRO' | 'ENTERPRISE';
    feature: PlanGatedFeature;
  };
} | null {
  if (hasPlanFeature(ws.messConfig, feature)) return null;
  const requiredPlan = getRequiredPlanForFeature(feature);
  const currentPlan = getEffectivePlanId(ws.messConfig);
  const planLabel = requiredPlan === 'ENTERPRISE' ? 'Campus Scale (₹299/month)' : 'Annix Pro (₹99/month)';
  return {
    status: 402,
    body: {
      error: `This capability requires the ${planLabel} plan. Upgrade from Subscription & GST to unlock it.`,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan,
      currentPlan,
      feature,
    },
  };
}

function resolvePortalBaseUrl(req: express.Request): string {
  const configured = (process.env.FRONTEND_URL || process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (reqOrigin && /^https:\/\//i.test(reqOrigin)) {
    return reqOrigin.replace(/\/+$/, '');
  }
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  return `${req.protocol}://${host || 'localhost:3000'}`;
}

function makeReceiptNumber(): string {
  const today = getTodayIST().replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MM-${today}-${rand}`;
}

function emailExistsPlatformWide(rootDb: MandairyDatabase, cleanEmail: string): boolean {
  if (rootDb.superAdmins.some((u) => u.email === cleanEmail)) return true;
  return getAllMessWorkspaces(rootDb).some((ws) => ws.users.some((u) => u.email === cleanEmail));
}

function resolveMemberDisplay(
  db: MessWorkspaceRecord,
  memberId: string
): { name: string; memberCode: string; removed: boolean } {
  const active = db.users.find((u) => u.id === memberId);
  if (active) {
    return { name: active.name, memberCode: active.memberCode, removed: false };
  }
  const removed = (db.removedMembers ?? []).find((r) => r.id === memberId);
  if (removed) {
    return { name: `${removed.name} (Removed)`, memberCode: removed.memberCode, removed: true };
  }
  return { name: 'Member', memberCode: '', removed: false };
}

function collectWorkspaceUploadFilenames(ws: MessWorkspaceRecord): Set<string> {
  const names = new Set<string>();
  const addUrl = (url?: string) => {
    if (!url || !url.startsWith('/api/uploads/')) return;
    const base = path.basename(url);
    if (/^[a-zA-Z0-9._-]+$/.test(base)) names.add(base);
  };
  addUrl(ws.messConfig.paymentQr?.imageUrl);
  for (const h of ws.messConfig.paymentQr?.history ?? []) addUrl(h.imageUrl);
  for (const p of ws.payments) addUrl(p.proofImageUrl);
  for (const o of ws.subscriptionOrders) addUrl(o.proofImageUrl);
  for (const u of ws.users) addUrl(u.avatarUrl);
  return names;
}

function cleanupRemovedWorkspaceUploads(rootDb: MandairyDatabase, removedWs: MessWorkspaceRecord): void {
  const candidateFiles = collectWorkspaceUploadFilenames(removedWs);
  if (candidateFiles.size === 0) return;
  const remainingFiles = new Set<string>();
  for (const ws of getAllMessWorkspaces(rootDb)) {
    for (const f of collectWorkspaceUploadFilenames(ws)) {
      remainingFiles.add(f);
    }
  }
  const baseDir = path.resolve(UPLOADS_DIR);
  for (const file of candidateFiles) {
    if (remainingFiles.has(file)) continue;
    const resolved = path.resolve(baseDir, file);
    if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // Ignore filesystem unlink errors
      }
    }
  }
}

function assignWorkspaceFields(target: MessWorkspaceRecord, source: MessWorkspaceRecord): void {
  target.messConfig = source.messConfig;
  target.users = source.users;
  target.removedMembers = source.removedMembers;
  target.mealSchedules = source.mealSchedules;
  target.mealRsvps = source.mealRsvps;
  target.menuPolls = source.menuPolls;
  target.guestMealRequests = source.guestMealRequests;
  target.attendance = source.attendance;
  target.leaves = source.leaves;
  target.extraCharges = source.extraCharges;
  target.invoices = source.invoices;
  target.payments = source.payments;
  target.subscriptionOrders = source.subscriptionOrders;
  target.expenses = source.expenses;
  target.adminNotes = source.adminNotes;
  target.feedback = source.feedback;
  target.inventory = source.inventory;
  target.notices = source.notices;
  target.tickets = source.tickets;
  target.whatsappLogs = source.whatsappLogs;
  target.emailLogs = source.emailLogs;
}

function cleanupOrphanedUploadUrl(rootDb: MandairyDatabase, url?: string): void {
  if (!url || !url.startsWith('/api/uploads/')) return;
  const base = path.basename(url);
  if (!/^[a-zA-Z0-9._-]+$/.test(base)) return;
  const remainingFiles = new Set<string>();
  for (const ws of getAllMessWorkspaces(rootDb)) {
    for (const f of collectWorkspaceUploadFilenames(ws)) {
      remainingFiles.add(f);
    }
  }
  if (remainingFiles.has(base)) return;
  const baseDir = path.resolve(UPLOADS_DIR);
  const resolved = path.resolve(baseDir, base);
  if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // Ignore filesystem unlink errors
    }
  }
}

function archiveAndRemoveMemberFromWorkspace(
  rootDb: MandairyDatabase,
  db: MessWorkspaceRecord,
  targetId: string,
  actorName: string,
  rawReason: string
):
  | { error: string; status: 404 }
  | { ok: true; removedMember: RemovedMemberRecord; seatStats: ReturnType<typeof getSeatStats> } {
  const idx = db.users.findIndex((u) => u.id === targetId && u.role !== 'ADMIN');
  if (idx === -1) {
    return { error: 'Member or staff record not found (Mess Admins cannot be removed individually).', status: 404 as const };
  }

  const target = db.users[idx];
  const now = new Date().toISOString();

  const memberAttendance = db.attendance.filter((a) => a.memberId === target.id);
  const totalPresentDays = memberAttendance.filter((a) => a.status === 'PRESENT').length;
  const totalAbsentDays = memberAttendance.filter((a) => a.status === 'ABSENT').length;
  const totalLeaveDays = memberAttendance.filter((a) => a.status === 'ON_LEAVE').length;

  const memberInvoices = db.invoices.filter((i) => i.memberId === target.id);
  const totalPaidInr = db.payments
    .filter((p) => p.memberId === target.id && p.status === 'VERIFIED')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalRebateInr = memberInvoices.reduce((sum, i) => sum + i.rebateAmount, 0);
  const pendingDuesInr = memberInvoices.reduce((sum, i) => sum + i.netPayable, 0);

  for (const inv of db.invoices) {
    if (inv.memberId === target.id && !inv.memberName) inv.memberName = target.name;
  }
  for (const pay of db.payments) {
    if (pay.memberId === target.id && !pay.memberName) pay.memberName = target.name;
  }
  for (const fb of db.feedback) {
    if (fb.memberId === target.id && !fb.memberName) fb.memberName = target.name;
  }
  for (const lv of db.leaves) {
    if (lv.memberId === target.id && !lv.memberName) lv.memberName = target.name;
  }
  for (const tkt of db.tickets) {
    if (tkt.memberId === target.id && !tkt.memberName) tkt.memberName = target.name;
  }
  for (const rsvp of db.mealRsvps) {
    if (rsvp.memberId === target.id) {
      if (!rsvp.memberName) rsvp.memberName = target.name;
      if (!rsvp.memberCode) rsvp.memberCode = target.memberCode;
    }
  }
  for (const guest of db.guestMealRequests) {
    if (guest.memberId === target.id) {
      if (!guest.memberName) guest.memberName = target.name;
      if (!guest.memberCode) guest.memberCode = target.memberCode;
    }
  }

  if (!Array.isArray(db.removedMembers)) {
    db.removedMembers = [];
  }

  const removedRecord: RemovedMemberRecord = {
    id: target.id,
    memberCode: target.memberCode,
    name: target.name,
    email: target.email,
    phone: target.phone,
    role: target.role,
    previousStatus: target.status,
    dietaryPreference: target.dietaryPreference,
    mealPlanType: target.mealPlanType,
    roomOrHostel: target.roomOrHostel,
    monthlyBaseFee: target.monthlyBaseFee,
    carryForwardCredit: target.carryForwardCredit,
    joinedAt: target.joinedAt,
    removedAt: now,
    removedBy: actorName,
    removalReason: rawReason || undefined,
    summary: {
      totalPresentDays,
      totalAbsentDays,
      totalLeaveDays,
      totalPaidInr,
      totalRebateInr,
      pendingDuesInr,
    },
  };
  db.removedMembers.unshift(removedRecord);

  if (db.messConfig.pendingMemberTransferOtps?.length) {
    db.messConfig.pendingMemberTransferOtps = db.messConfig.pendingMemberTransferOtps.filter(
      (item) => item.email !== target.email
    );
  }

  const prevAvatar = target.avatarUrl;
  db.users.splice(idx, 1);
  cleanupOrphanedUploadUrl(rootDb, prevAvatar);

  return {
    ok: true,
    removedMember: removedRecord,
    seatStats: getSeatStats(db),
  };
}

function findUserAcrossPlatform(
  rootDb: MandairyDatabase,
  criteria: { email?: string; googleSub?: string; userId?: string; preferredMessId?: string }
): {
  user: StoredUser;
  messId: string;
  messName: string;
  workspace: MessWorkspaceRecord | null;
} | null {
  const matchUser = (u: StoredUser): boolean => {
    if (criteria.userId && u.id === criteria.userId) return true;
    if (criteria.email && u.email === criteria.email) return true;
    if (criteria.googleSub && u.googleSub === criteria.googleSub) return true;
    return false;
  };

  const workspaces = getAllMessWorkspaces(rootDb);
  if (criteria.preferredMessId && criteria.preferredMessId !== 'PLATFORM') {
    const preferred = workspaces.find((w) => w.messConfig.id === criteria.preferredMessId);
    if (preferred) {
      const hit = preferred.users.find(matchUser);
      if (hit) {
        return {
          user: hit,
          messId: preferred.messConfig.id,
          messName: preferred.messConfig.name,
          workspace: preferred,
        };
      }
    }
  }

  if (criteria.preferredMessId === 'PLATFORM') {
    const owner = rootDb.superAdmins.find(matchUser);
    if (owner) {
      return {
        user: owner,
        messId: 'PLATFORM',
        messName: 'Annix Platform',
        workspace: null,
      };
    }
  }

  // Pass 1: Prefer an ACTIVE account across Super Admins & Mess Workspaces
  const activeSuperAdmin = rootDb.superAdmins.find((u) => u.status === 'ACTIVE' && matchUser(u));
  if (activeSuperAdmin) {
    return {
      user: activeSuperAdmin,
      messId: 'PLATFORM',
      messName: 'Annix Platform',
      workspace: null,
    };
  }

  for (const ws of workspaces) {
    const hit = ws.users.find((u) => u.status === 'ACTIVE' && matchUser(u));
    if (hit) {
      return {
        user: hit,
        messId: ws.messConfig.id,
        messName: ws.messConfig.name,
        workspace: ws,
      };
    }
  }

  // Pass 2: Fall back to non-active (ARCHIVED / RESIGNED) records to surface clear status messages
  const fallbackSuperAdmin = rootDb.superAdmins.find(matchUser);
  if (fallbackSuperAdmin) {
    return {
      user: fallbackSuperAdmin,
      messId: 'PLATFORM',
      messName: 'Annix Platform',
      workspace: null,
    };
  }

  for (const ws of workspaces) {
    const hit = ws.users.find(matchUser);
    if (hit) {
      return {
        user: hit,
        messId: ws.messConfig.id,
        messName: ws.messConfig.name,
        workspace: ws,
      };
    }
  }

  return null;
}

function findOtherMessTransferTarget(
  rootDb: MandairyDatabase,
  currentMessId: string,
  cleanEmail: string
):
  | { blockedAdmin: true; messName: string }
  | { blockedAdmin: false; workspace: MessWorkspaceRecord; user: StoredUser }
  | null {
  const otherWorkspaces = getAllMessWorkspaces(rootDb).filter((ws) => ws.messConfig.id !== currentMessId);
  for (const ws of otherWorkspaces) {
    const adminMatch = ws.users.find((u) => u.email === cleanEmail && u.role === 'ADMIN' && u.status === 'ACTIVE');
    if (adminMatch) {
      return { blockedAdmin: true, messName: ws.messConfig.name };
    }
  }
  // Prefer an ACTIVE non-admin record in another mess first
  for (const ws of otherWorkspaces) {
    const activeMatch = ws.users.find((u) => u.email === cleanEmail && u.role !== 'ADMIN' && u.status === 'ACTIVE');
    if (activeMatch) {
      return { blockedAdmin: false, workspace: ws, user: activeMatch };
    }
  }
  // Otherwise check any non-active previous record in another mess
  for (const ws of otherWorkspaces) {
    const anyMatch = ws.users.find((u) => u.email === cleanEmail && u.role !== 'ADMIN');
    if (anyMatch) {
      return { blockedAdmin: false, workspace: ws, user: anyMatch };
    }
  }
  return null;
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  jwtRequireAuth(req, res, async () => {
    try {
      const rootDb = await readDb();
      if (!req.auth && req.deviceSessionToken) {
        const tokenHash = hashDeviceSessionToken(req.deviceSessionToken);
        const sess = (rootDb.deviceSessions ?? []).find((s) => s.tokenHash === tokenHash);
        if (!sess) {
          if (req.authViaCookie) clearSessionCookie(req, res);
          res.status(401).json({ error: 'Session expired or signed out. Please sign in again.' });
          return;
        }
        req.auth = {
          userId: sess.userId,
          role: sess.role,
          email: sess.email,
          messId: sess.messId,
        };
      }
      if (!req.auth) return;
      const found = findUserAcrossPlatform(rootDb, {
        userId: req.auth.userId,
        preferredMessId: req.auth.messId,
      });
      if (!found) {
        if (req.authViaCookie) clearSessionCookie(req, res);
        res.status(401).json({ error: 'Account session is no longer valid. Please sign in again.' });
        return;
      }
      if (found.user.status === 'RESIGNED') {
        if (req.authViaCookie) clearSessionCookie(req, res);
        res.status(403).json({
          error: `Your membership in ${found.messName} is marked RESIGNED. No activity is permitted on your previous mess.`,
          code: 'ACCOUNT_RESIGNED',
        });
        return;
      }
      if (found.user.status === 'ARCHIVED') {
        if (req.authViaCookie) clearSessionCookie(req, res);
        res.status(403).json({ error: 'This account has been archived. Contact the Mess Admin.' });
        return;
      }
      if (found.workspace && found.workspace.messConfig.status === 'SUSPENDED') {
        if (req.authViaCookie) clearSessionCookie(req, res);
        res.status(403).json({ error: 'This mess workspace is temporarily suspended.' });
        return;
      }
      next();
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Could not verify session status.' });
      }
    }
  });
}

function resolveActorName(
  rootDb: MandairyDatabase,
  workspace: MessWorkspaceRecord,
  auth?: { userId?: string; email?: string; role?: UserRole }
): string {
  if (!auth?.userId) return 'Admin';
  const owner = rootDb.superAdmins.find((u) => u.id === auth.userId);
  if (owner) return `${owner.name} (Super Admin)`;
  const member = workspace.users.find((u) => u.id === auth.userId);
  if (member) return member.name;
  return auth.email || 'Admin';
}

function resolveRequestedMessId(req: AuthenticatedRequest, rootDb: MandairyDatabase): string {
  const tokenMessId = req.auth?.messId;
  if (tokenMessId && tokenMessId !== 'PLATFORM' && resolveMessWorkspaceStrict(rootDb, tokenMessId)) {
    return tokenMessId;
  }
  return rootDb.messConfig.id;
}

async function readMessDb(req: AuthenticatedRequest): Promise<MessWorkspaceRecord> {
  const rootDb = await readDb();
  const messId = resolveRequestedMessId(req, rootDb);
  return resolveMessWorkspace(rootDb, messId);
}

async function updateMessDb<T>(
  req: AuthenticatedRequest,
  mutator: (db: MessWorkspaceRecord, rootDb: MandairyDatabase) => T | Promise<T>
): Promise<T> {
  return updateDb((rootDb) => {
    const messId = resolveRequestedMessId(req, rootDb);
    const ws = resolveMessWorkspace(rootDb, messId);
    return mutator(ws, rootDb);
  });
}

const rateBucketMap = new Map<string, { count: number; resetAt: number }>();

function rateLimitEndpoint(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.path}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const existing = rateBucketMap.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBucketMap.set(key, { count: 1, resetAt: now + windowMs });
      if (rateBucketMap.size > 2000) {
        for (const [k, v] of rateBucketMap.entries()) {
          if (v.resetAt <= now) rateBucketMap.delete(k);
        }
      }
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');

    const origin = req.headers.origin;
    if (origin) {
      const configuredAppOrigin = (() => {
        try {
          return process.env.APP_URL?.trim() ? new URL(process.env.APP_URL.trim()).origin : '';
        } catch {
          return '';
        }
      })();
      const envOrigins = [
        process.env.FRONTEND_URL || '',
        ...(process.env.CORS_ALLOWED_ORIGINS || '').split(','),
      ]
        .map((value) => {
          const trimmed = value.trim();
          if (!trimmed) return '';
          try {
            return new URL(trimmed).origin;
          } catch {
            return '';
          }
        })
        .filter(Boolean);
      const allowedOrigins = new Set(
        [
          'https://annix.onrender.com',
          'https://anntra-peg6.onrender.com',
          'https://messmate2-h2bx.onrender.com',
          'https://ais-dev-wu5aqgdzlovtil2wdvg5be-979139988369.asia-southeast1.run.app',
          'https://ais-pre-wu5aqgdzlovtil2wdvg5be-979139988369.asia-southeast1.run.app',
          'https://localhost',
          'http://localhost',
          'http://localhost:3000',
          'http://localhost:5173',
          'capacitor://localhost',
          configuredAppOrigin,
          ...envOrigins,
        ].filter(Boolean)
      );
      const isTrustedVercelOrigin = (() => {
        try {
          const u = new URL(origin);
          return (
            u.protocol === 'https:' &&
            /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i.test(u.hostname)
          );
        } catch {
          return false;
        }
      })();
      if (allowedOrigins.has(origin) || isTrustedVercelOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Mess-Id');
        res.setHeader('Vary', 'Origin');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Forward /api/* requests only when REMOTE_BACKEND_URL is explicitly configured
  const resolveRemoteBackendOrigin = (reqHostHeader: unknown): string | null => {
    if (process.env.RENDER === 'true' || process.env.RENDER_SERVICE_ID) return null;
    const raw = (process.env.REMOTE_BACKEND_URL ?? '').trim();
    if (!raw || raw.toLowerCase() === 'local' || raw.toLowerCase() === 'off') return null;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:') return null;
      if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/i.test(u.hostname)) {
        return null;
      }
      const reqHost = String(reqHostHeader || '').split(':')[0].trim().toLowerCase();
      if (reqHost && reqHost === u.hostname.toLowerCase()) return null;
      return u.origin;
    } catch {
      return null;
    }
  };

  app.use('/api', (req, res, next) => {
    const remoteOrigin = resolveRemoteBackendOrigin(req.headers.host);
    if (!remoteOrigin || req.headers['x-messmate-proxy-hop'] === '1') {
      next();
      return;
    }

    const forward = async () => {
      const chunks: Buffer[] = [];
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        await new Promise<void>((resolve, reject) => {
          let total = 0;
          req.on('data', (chunk: Buffer) => {
            total += chunk.length;
            if (total > 6 * 1024 * 1024) {
              reject(new Error('Payload too large'));
              return;
            }
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });
          req.on('end', () => resolve());
          req.on('error', reject);
        });
      }

      const forwardHeaders = new Headers();
      const copyHeader = (name: string) => {
        const val = req.headers[name];
        if (typeof val === 'string' && val.trim()) forwardHeaders.set(name, val);
      };
      copyHeader('content-type');
      copyHeader('authorization');
      copyHeader('cookie');
      copyHeader('x-mess-id');
      copyHeader('x-requested-with');
      copyHeader('x-razorpay-signature');
      copyHeader('accept');
      forwardHeaders.set('x-messmate-proxy-hop', '1');

      const upstreamUrl = `${remoteOrigin}${req.originalUrl}`;
      const upstreamRes = await fetch(upstreamUrl, {
        method: req.method,
        headers: forwardHeaders,
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(25000),
      });

      const isHttpsRequest =
        req.protocol === 'https' ||
        String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https');
      const setCookies =
        typeof upstreamRes.headers.getSetCookie === 'function'
          ? upstreamRes.headers.getSetCookie()
          : [];
      if (setCookies.length > 0) {
        const rewrittenCookies = setCookies.map((cookieStr) => {
          let c = cookieStr.replace(/;\s*Domain=[^;]+/gi, '');
          if (!isHttpsRequest) {
            c = c
              .replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
              .replace(/;\s*Secure/gi, '')
              .replace(/;\s*Partitioned/gi, '');
          }
          return c;
        });
        res.setHeader('Set-Cookie', rewrittenCookies);
      }

      const contentType = upstreamRes.headers.get('content-type') || '';
      const contentDisp = upstreamRes.headers.get('content-disposition');
      const cacheControl = upstreamRes.headers.get('cache-control');
      if (contentType) res.setHeader('Content-Type', contentType);
      if (contentDisp) res.setHeader('Content-Disposition', contentDisp);
      if (cacheControl) res.setHeader('Cache-Control', cacheControl);

      const buf = Buffer.from(await upstreamRes.arrayBuffer());
      if (req.path === '/health' && upstreamRes.ok && contentType.includes('application/json')) {
        try {
          const parsed = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
          parsed.backendOrigin = remoteOrigin;
          res.status(upstreamRes.status).json(parsed);
          return;
        } catch {
          // fall through to raw buffer
        }
      }
      res.status(upstreamRes.status).send(buf);
    };

    void forward().catch((err) => {
      if (!res.headersSent) {
        res.status(502).json({
          error: `Remote backend (${remoteOrigin}) temporarily unavailable: ${err instanceof Error ? err.message : 'Network error'}`,
        });
      }
    });
  });

  // Razorpay Webhook needs raw body before JSON parsing
  app.post(
    '/api/payments/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req, res) => {
      try {
        const signature = req.header('x-razorpay-signature') ?? '';
        const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body ?? '');
        if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
          res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' });
          return;
        }
        if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
          res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
          return;
        }

        const event = JSON.parse(rawBody) as {
          event?: string;
          payload?: {
            payment?: {
              entity?: {
                id: string;
                order_id?: string;
                amount?: number;
                notes?: Record<string, string>;
              };
            };
          };
        };

        if (event.event === 'payment.captured' && event.payload?.payment?.entity) {
          const entity = event.payload.payment.entity;
          const notes = entity.notes ?? {};
          await updateDb((rootDb) => {
            const db = resolveMessWorkspace(rootDb, notes.messId);
            if (notes.purpose === 'PRO_UPGRADE') {
              const planId = notes.planId === 'ENTERPRISE' ? 'ENTERPRISE' : 'PRO';
              const cycle = notes.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
              const pricing = computeSubscriptionPricing(db.messConfig, planId, cycle);
              const now = new Date();
              const validFrom = now.toISOString();
              const validUntil = new Date(now.getTime() + pricing.durationDays * 86400_000).toISOString();
              db.messConfig.subscriptionTier = 'PRO';
              db.messConfig.subscriptionPlanId = planId;
              db.messConfig.subscriptionBillingCycle = cycle;
              db.messConfig.subscriptionPaidAt = validFrom;
              db.messConfig.subscriptionExpiresAt = validUntil;
              db.messConfig.razorpaySubscriptionPaymentId = entity.id;
              const existingOrder = db.subscriptionOrders.some((o) => o.razorpayPaymentId === entity.id);
              if (!existingOrder) {
                db.subscriptionOrders.unshift({
                  id: `sub_${crypto.randomUUID()}`,
                  planId,
                  planName: pricing.plan.name,
                  billingCycle: cycle,
                  baseAmountInr: pricing.baseAmountInr,
                  gstAmountInr: pricing.gstAmountInr,
                  totalAmountInr: Math.max(pricing.totalAmountInr, Math.round((entity.amount ?? 0) / 100)),
                  method: 'RAZORPAY',
                  status: 'ACTIVE',
                  razorpayOrderId: entity.order_id,
                  razorpayPaymentId: entity.id,
                  receiptNumber: `SUB-${getTodayIST().replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
                  validFrom,
                  validUntil,
                  createdAt: validFrom,
                  verifiedAt: validFrom,
                  purchasedBy: 'Razorpay Webhook',
                });
              }
              return;
            }
            if (notes.memberId && notes.month) {
              const alreadyLogged = db.payments.some((p) => p.razorpayPaymentId === entity.id);
              if (alreadyLogged) return;
              const member = db.users.find((u) => u.id === notes.memberId && u.role === 'MEMBER');
              if (!member) return;
              const inv = recalculateMemberInvoice(db, member, notes.month);
              const amountInr = Math.round((entity.amount ?? 0) / 100);
              const now = new Date().toISOString();
              db.payments.push({
                id: `pay_${crypto.randomUUID()}`,
                invoiceId: inv.id,
                memberId: member.id,
                memberName: member.name,
                month: notes.month,
                amount: amountInr,
                method: 'RAZORPAY',
                status: 'VERIFIED',
                razorpayOrderId: entity.order_id,
                razorpayPaymentId: entity.id,
                receiptNumber: makeReceiptNumber(),
                createdAt: now,
                verifiedAt: now,
                verifiedBy: 'Razorpay Webhook',
              });
              recalculateMemberInvoice(db, member, notes.month);
            }
          });
        }

        res.json({ received: true });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook error' });
      }
    }
  );

  app.use(express.json({ limit: '6mb' }));
  app.use('/api', csrfCookieGuard);

  // Enforce Strict Tenant Privacy Isolation: SUPER_ADMIN cannot access individual mess tenant APIs
  app.use('/api', async (req, res, next) => {
    try {
      const allowedForSuperAdmin =
        req.path.startsWith('/super-admin/') ||
        req.path.startsWith('/auth/') ||
        req.path === '/health' ||
        req.path.startsWith('/public/') ||
        req.path.startsWith('/download/') ||
        req.path.startsWith('/uploads/') ||
        req.path === '/payments/razorpay/webhook' ||
        /^\/subscription\/orders\/[^/]+\/verify$/.test(req.path);
      if (!allowedForSuperAdmin) {
        const { token } = extractSessionToken(req);
        const { payload } = await resolveAuthPayloadFromToken(token);
        if (payload?.role === 'SUPER_ADMIN') {
          res.status(403).json({
            error:
              'Tenant privacy lock: Website Owner cannot view or manage individual mess operations, member profiles, attendance, or member payments.',
          });
          return;
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // Safe local file serving for uploaded QR images & payment proofs (proof assets require tenant-scoped authorization)
  app.get('/api/uploads/:filename', async (req, res) => {
    const filename = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const assetUrl = `/api/uploads/${filename}`;
    if (filename.startsWith('subscription_proof_')) {
      const { token } = extractSessionToken(req);
      const { payload, rootDb: loadedDb } = await resolveAuthPayloadFromToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Authentication required to access subscription proof.' });
        return;
      }
      if (payload.role !== 'ADMIN' && payload.role !== 'SUPER_ADMIN') {
        res.status(403).json({ error: 'Admin access required for subscription proof assets.' });
        return;
      }
      const rootDb = loadedDb ?? (await readDb());
      if (payload.role === 'ADMIN') {
        const ws = resolveMessWorkspaceStrict(rootDb, payload.messId);
        const owned = Boolean(ws?.subscriptionOrders.some((o) => o.proofImageUrl === assetUrl));
        if (!owned) {
          res.status(403).json({ error: 'You do not have permission to view another mess subscription proof.' });
          return;
        }
      } else {
        const existsInAnySubOrder = getAllMessWorkspaces(rootDb).some((ws) =>
          ws.subscriptionOrders.some((o) => o.proofImageUrl === assetUrl)
        );
        if (!existsInAnySubOrder) {
          res.status(404).json({ error: 'Subscription proof asset not found.' });
          return;
        }
      }
      res.setHeader('Cache-Control', 'private, no-store');
    } else if (filename.startsWith('payment_proof_')) {
      const { token } = extractSessionToken(req);
      const { payload, rootDb: loadedDb } = await resolveAuthPayloadFromToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Authentication required to access payment proof.' });
        return;
      }
      if (payload.role === 'SUPER_ADMIN') {
        res.status(403).json({ error: 'Tenant privacy lock: Website Owner cannot view member payment proofs.' });
        return;
      }
      const rootDb = loadedDb ?? (await readDb());
      const ws = resolveMessWorkspaceStrict(rootDb, payload.messId);
      const payment = ws?.payments.find((p) => p.proofImageUrl === assetUrl);
      if (!payment) {
        res.status(403).json({ error: 'You do not have permission to view this payment proof.' });
        return;
      }
      if (payload.role === 'MEMBER' && payment.memberId !== payload.userId) {
        res.status(403).json({ error: 'You do not have permission to view this payment proof.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=3600');
    }

    const baseDir = path.resolve(UPLOADS_DIR);
    const resolved = path.resolve(baseDir, filename);
    if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // ---------------------------------------------------------------------------
  // Health & Auth Bootstrap Status
  // ---------------------------------------------------------------------------
  app.get('/api/health', async (_req, res) => {
    try {
      const dbMode = await getDatabaseMode();
      res.json({
        ok: true,
        deploymentMode: 'production',
        database: dbMode,
        firebaseAuth: true,
        gemini: isGeminiConfigured(),
        razorpay: isRazorpayConfigured(),
        razorpayMode: getRazorpayKeyMode(),
        googleOAuth: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() || process.env.VITE_GOOGLE_CLIENT_ID?.trim()),
        cloudinary: isCloudinaryConfigured(),
        whatsapp: isWhatsAppConfigured(),
        email: isEmailConfigured(),
        emailProvider: getEmailProvider(),
        todayIST: getTodayIST(),
        currentMonthIST: getCurrentMonthIST(),
        currentShiftIST: getCurrentMealShiftIST(),
        currentTimeIST: getCurrentTimeHHMMIST(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Health check failed.' });
    }
  });

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const db = await readDb();
      const hasSuperAdmin = db.superAdmins.some((u) => u.status !== 'ARCHIVED');
      const hasAdmin = db.users.some((u) => u.role === 'ADMIN');
      const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim() || '';
      res.json({
        needsSuperAdminSetup: !hasSuperAdmin,
        needsAdminSetup: !hasAdmin,
        firebaseAuthEnabled: true,
        googleClientId,
        messName: 'Annix',
        totalMesses: getAllMessWorkspaces(db).length,
        seatStats: getSeatStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load auth status.' });
    }
  });

  app.get('/api/public/showcase', async (req, res) => {
    try {
      const today = getTodayIST();
      const currentMonth = getCurrentMonthIST();
      const rootDb = await readDb();
      const requestedMessId = typeof req.query.messId === 'string' ? req.query.messId.trim() : undefined;
      const db = resolveMessWorkspace(rootDb, requestedMessId);
      const todaySchedule = getOrCreateMealSchedule(db, today);
      const hasSuperAdmin = rootDb.superAdmins.some((u) => u.status !== 'ARCHIVED');
      const hasAdmin = db.users.some((u) => u.role === 'ADMIN');
      const activeMesses = getAllMessWorkspaces(rootDb)
        .filter((ws) => ws.messConfig.status !== 'SUSPENDED' && ws.users.some((u) => u.role === 'ADMIN'))
        .map((ws) => ({ id: ws.messConfig.id, name: ws.messConfig.name }));
      const dailyFoodRating = computeDailyFoodRatingSummary(db, today);
      const todayAttendance = db.attendance.filter((a) => a.date === today);
      const lunchCheckedIn = todayAttendance.filter((a) => Boolean(a.lunchCheckIn?.checkedInAt)).length;
      const dinnerCheckedIn = todayAttendance.filter((a) => Boolean(a.dinnerCheckIn?.checkedInAt)).length;
      const todayRsvps = db.mealRsvps.filter((r) => r.date === today && r.choice === 'EAT');
      const lunchDineIn = todayRsvps.filter((r) => r.mealType === 'LUNCH' && r.diningMode !== 'TIFFIN_PARCEL').length;
      const lunchParcel = todayRsvps.filter((r) => r.mealType === 'LUNCH' && r.diningMode === 'TIFFIN_PARCEL').length;
      const dinnerDineIn = todayRsvps.filter((r) => r.mealType === 'DINNER' && r.diningMode !== 'TIFFIN_PARCEL').length;
      const dinnerParcel = todayRsvps.filter((r) => r.mealType === 'DINNER' && r.diningMode === 'TIFFIN_PARCEL').length;
      const openPollsCount = db.menuPolls.filter((p) => p.status === 'OPEN').length;
      const monthInvoices = db.invoices.filter((inv) => inv.month === currentMonth);
      const paidInvoicesCount = monthInvoices.filter((inv) => inv.status === 'PAID').length;
      res.json({
        needsSuperAdminSetup: !hasSuperAdmin,
        needsAdminSetup: !hasAdmin,
        messName: 'Annix Central Mess',
        totalMesses: getAllMessWorkspaces(rootDb).length,
        activeMesses,
        todayIST: today,
        currentTimeIST: getCurrentTimeHHMMIST(),
        currentShiftIST: getCurrentMealShiftIST(),
        todaySchedule,
        mealCutoff: db.messConfig.mealCutoff,
        rebateRules: db.messConfig.rebateRules,
        seatStats: getSeatStats(db),
        plans: getSubscriptionPlansCatalog(db.messConfig),
        razorpayConfigured: isRazorpayConfigured(),
        emailConfigured: isEmailConfigured(),
        emailProvider: getEmailProvider(),
        dailyFoodRating,
        todayStats: {
          lunchCheckedIn,
          dinnerCheckedIn,
          lunchDineIn,
          lunchParcel,
          dinnerDineIn,
          dinnerParcel,
          openPollsCount,
          paidInvoicesCount,
          totalInvoicesCount: monthInvoices.length,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load showcase.' });
    }
  });

  app.post('/api/public/contact', rateLimitEndpoint(12, 10 * 60_000), async (req, res) => {
    try {
      const { name, email, phone, messSize, message } = req.body ?? {};
      const cleanEmail = sanitizeEmail(email);
      if (!isNonEmptyString(name, 80) || !isValidEmail(cleanEmail) || !isNonEmptyString(message, 600)) {
        res.status(400).json({ error: 'Valid name, email address, and message are required.' });
        return;
      }
      const phoneCheck = normalizeAndValidateMobile(typeof phone === 'string' ? phone : '', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
        return;
      }
      const saved = await updateDb((db) => {
        const rec = {
          id: `inq_${crypto.randomUUID()}`,
          name: name.trim(),
          email: cleanEmail,
          phone: phoneCheck.formatted,
          messSize: typeof messSize === 'string' ? messSize.trim().slice(0, 40) : 'Up to 30 members',
          message: message.trim(),
          createdAt: new Date().toISOString(),
        };
        db.contactInquiries.unshift(rec);
        db.contactInquiries = db.contactInquiries.slice(0, 100);
        const ownerEmail = db.superAdmins.find((s) => s.status !== 'ARCHIVED')?.email || '';
        return { rec, ownerEmail };
      });

      if (isEmailConfigured()) {
        const tasks: Promise<unknown>[] = [
          sendEmailMessage({
            recipientEmail: saved.rec.email,
            recipientName: saved.rec.name,
            event: 'PUBLIC_CONTACT_ACK',
            subject: 'We received your Annix onboarding inquiry',
            text: `Hi ${saved.rec.name},\n\nThank you for contacting Annix. We have logged your inquiry (${saved.rec.messSize}) and will follow up shortly.\n\nMessage:\n${saved.rec.message}\n\n— Annix Onboarding Desk`,
          }),
        ];
        if (saved.ownerEmail) {
          tasks.push(
            sendEmailMessage({
              recipientEmail: saved.ownerEmail,
              recipientName: 'Annix Owner',
              event: 'PUBLIC_CONTACT_LEAD',
              replyTo: saved.rec.email,
              subject: `[New Annix Lead] ${saved.rec.name} (${saved.rec.messSize})`,
              text: `Name: ${saved.rec.name}\nEmail: ${saved.rec.email}\nPhone: ${saved.rec.phone || 'Not provided'}\nSize: ${saved.rec.messSize}\n\n${saved.rec.message}`,
            })
          );
        }
        void Promise.allSettled(tasks);
      }

      res.status(201).json({ inquiry: saved.rec, ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save inquiry.' });
    }
  });

  app.post('/api/public/newsletter', rateLimitEndpoint(20, 10 * 60_000), async (req, res) => {
    try {
      const email = sanitizeEmail(req.body?.email);
      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const result = await updateDb((db) => {
        const existing = db.newsletterSubscribers.find((s) => s.email === email);
        if (existing) return { subscriber: existing, alreadySubscribed: true };
        const rec = {
          id: `sub_news_${crypto.randomUUID()}`,
          email,
          subscribedAt: new Date().toISOString(),
        };
        db.newsletterSubscribers.unshift(rec);
        db.newsletterSubscribers = db.newsletterSubscribers.slice(0, 500);
        return { subscriber: rec, alreadySubscribed: false };
      });
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save newsletter subscription.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Authentication & Platform Owner (Super Admin) Routes
  // ---------------------------------------------------------------------------
  app.post('/api/auth/bootstrap-super-admin', rateLimitEndpoint(10, 10 * 60_000), async (req, res) => {
    try {
      const { name, email, password, phone } = req.body ?? {};
      if (!isNonEmptyString(name, 80) || !isNonEmptyString(email, 120) || !isNonEmptyString(password, 120)) {
        res.status(400).json({ error: 'Name, email, and password are required.' });
        return;
      }
      if (password.trim().length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const cleanEmail = sanitizeEmail(email);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const phoneCheck = normalizeAndValidateMobile(typeof phone === 'string' ? phone : '', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
        return;
      }
      const result = await updateDb((rootDb) => {
        if (rootDb.superAdmins.length > 0) {
          return { error: 'Website Owner (Super Admin) already exists. Please sign in.', status: 409 as const };
        }
        if (emailExistsPlatformWide(rootDb, cleanEmail)) {
          return { error: 'An account with this email already exists on Annix.', status: 409 as const };
        }
        const now = new Date().toISOString();
        const owner: StoredUser = {
          id: `sup_${crypto.randomUUID()}`,
          memberCode: 'MM-OWN-01',
          name: name.trim(),
          email: cleanEmail,
          phone: phoneCheck.formatted,
          role: 'SUPER_ADMIN',
          passwordHash: hashPassword(password.trim()),
          status: 'ACTIVE',
          dietaryPreference: 'VEG',
          roomOrHostel: 'Platform Owner',
          monthlyBaseFee: 0,
          carryForwardCredit: 0,
          joinedAt: now,
          messId: 'PLATFORM',
          messName: 'Annix Platform',
        };
        rootDb.superAdmins.push(owner);
        const token = createPersistedDeviceSession(rootDb, owner, 'PLATFORM', req);
        return { owner, token };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }

      const token = result.token;
      setSessionCookie(req, res, token);
      res.status(201).json({
        token,
        user: toPublicUser(result.owner, 'PLATFORM', 'Annix Platform'),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Super Admin setup failed.' });
    }
  });

  app.post('/api/auth/bootstrap-admin', rateLimitEndpoint(10, 10 * 60_000), async (req, res) => {
    try {
      const { name, email, password, phone, messName } = req.body ?? {};
      if (!isNonEmptyString(name, 80) || !isNonEmptyString(email, 120) || !isNonEmptyString(password, 120)) {
        res.status(400).json({ error: 'Name, email, and password are required.' });
        return;
      }
      if (password.trim().length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const cleanEmail = sanitizeEmail(email);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const phoneCheck = normalizeAndValidateMobile(typeof phone === 'string' ? phone : '', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
        return;
      }
      const result = await updateDb((db) => {
        if (db.users.some((u) => u.role === 'ADMIN')) {
          return { error: 'Mess Admin account already exists. Please sign in.', status: 409 as const };
        }
        if (emailExistsPlatformWide(db, cleanEmail)) {
          return { error: 'An account with this email already exists.', status: 409 as const };
        }
        if (isNonEmptyString(messName, 100)) {
          db.messConfig.name = messName.trim();
          db.messConfig.paymentQr.payeeName = messName.trim();
        }
        const now = new Date().toISOString();
        const admin: StoredUser = {
          id: `usr_${crypto.randomUUID()}`,
          memberCode: 'MM-ADM',
          name: name.trim(),
          email: cleanEmail,
          phone: phoneCheck.formatted,
          role: 'ADMIN',
          passwordHash: hashPassword(password.trim()),
          status: 'ACTIVE',
          dietaryPreference: 'VEG',
          roomOrHostel: 'Admin Office',
          monthlyBaseFee: 0,
          carryForwardCredit: 0,
          joinedAt: now,
        };
        db.users.push(admin);
        const token = createPersistedDeviceSession(db, admin, db.messConfig.id, req);
        return { admin, messId: db.messConfig.id, messName: db.messConfig.name, token };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }

      const token = result.token;
      setSessionCookie(req, res, token);
      const portalUrl = resolvePortalBaseUrl(req);
      setImmediate(() => {
        void dispatchMessRegisteredOwnerEmail({
          messId: result.messId,
          messName: result.messName,
          adminName: result.admin.name,
          adminEmail: result.admin.email,
          adminPhone: result.admin.phone,
          adminCode: result.admin.memberCode,
          portalUrl,
        }).catch(() => {});
      });
      res.status(201).json({
        token,
        user: toPublicUser(result.admin, result.messId, result.messName),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  app.post('/api/auth/register-mess', rateLimitEndpoint(15, 10 * 60_000), async (req, res) => {
    try {
      const { name, email, password, phone, messName } = req.body ?? {};
      if (
        !isNonEmptyString(messName, 100) ||
        !isNonEmptyString(name, 80) ||
        !isNonEmptyString(email, 120) ||
        !isNonEmptyString(password, 120)
      ) {
        res.status(400).json({ error: 'Mess name, admin name, email, and password are required.' });
        return;
      }
      if (password.trim().length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const cleanEmail = sanitizeEmail(email);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const phoneCheck = normalizeAndValidateMobile(typeof phone === 'string' ? phone : '', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
        return;
      }
      const result = await updateDb((rootDb) => {
        if (emailExistsPlatformWide(rootDb, cleanEmail)) {
          return { error: 'An account with this email already exists on Annix.', status: 409 as const };
        }
        const now = new Date().toISOString();
        const admin: StoredUser = {
          id: `usr_${crypto.randomUUID()}`,
          memberCode: 'MM-ADM',
          name: name.trim(),
          email: cleanEmail,
          phone: phoneCheck.formatted,
          role: 'ADMIN',
          passwordHash: hashPassword(password.trim()),
          status: 'ACTIVE',
          dietaryPreference: 'VEG',
          roomOrHostel: 'Admin Office',
          monthlyBaseFee: 0,
          carryForwardCredit: 0,
          joinedAt: now,
        };

        if (!rootDb.users.some((u) => u.role === 'ADMIN')) {
          rootDb.messConfig.name = messName.trim();
          rootDb.messConfig.paymentQr.payeeName = messName.trim();
          rootDb.users.push(admin);
          const token = createPersistedDeviceSession(rootDb, admin, rootDb.messConfig.id, req);
          return {
            admin,
            messId: rootDb.messConfig.id,
            messName: rootDb.messConfig.name,
            token,
          };
        }

        const ws = createMessWorkspace({ name: messName.trim() });
        ws.users.push(admin);
        rootDb.messes.push(ws);
        const token = createPersistedDeviceSession(rootDb, admin, ws.messConfig.id, req);
        return {
          admin,
          messId: ws.messConfig.id,
          messName: ws.messConfig.name,
          token,
        };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }

      const token = result.token;
      setSessionCookie(req, res, token);
      const portalUrl = resolvePortalBaseUrl(req);
      setImmediate(() => {
        void dispatchMessRegisteredOwnerEmail({
          messId: result.messId,
          messName: result.messName,
          adminName: result.admin.name,
          adminEmail: result.admin.email,
          adminPhone: result.admin.phone,
          adminCode: result.admin.memberCode,
          portalUrl,
        }).catch(() => {});
      });
      res.status(201).json({
        token,
        user: toPublicUser(result.admin, result.messId, result.messName),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Mess registration failed.' });
    }
  });

  app.post('/api/auth/login', rateLimitEndpoint(25, 10 * 60_000), async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!isNonEmptyString(email, 120) || !isNonEmptyString(password, 120)) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const cleanEmail = sanitizeEmail(email);
    const rootDb = await readDb();
    const found = findUserAcrossPlatform(rootDb, { email: cleanEmail });
    if (!found || !verifyPassword(password.trim(), found.user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (found.user.status === 'RESIGNED') {
      res.status(403).json({
        error: `Your membership in ${found.messName} is marked RESIGNED. No activity is permitted on your previous mess.`,
      });
      return;
    }
    if (found.user.status === 'ARCHIVED') {
      res.status(403).json({ error: 'This account has been archived. Contact the Mess Admin.' });
      return;
    }
    if (found.workspace && found.workspace.messConfig.status === 'SUSPENDED') {
      res.status(403).json({ error: 'This mess workspace is temporarily suspended. Contact the website owner.' });
      return;
    }
    const token = await updateDb((db) => createPersistedDeviceSession(db, found.user, found.messId, req));
    setSessionCookie(req, res, token);
    res.json({ token, user: toPublicUser(found.user, found.messId, found.messName) });
  });

  app.post('/api/auth/forgot-password/request', rateLimitEndpoint(10, 15 * 60_000), async (req, res) => {
    try {
      const cleanEmail = sanitizeEmail(req.body?.email);
      if (!cleanEmail || !isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid registered email address.' });
        return;
      }

      const rootDb = await readDb();
      const found = findUserAcrossPlatform(rootDb, { email: cleanEmail });
      if (!found) {
        res.status(404).json({ error: 'No Annix account is registered with this email address.' });
        return;
      }
      if (found.user.status === 'RESIGNED') {
        res.status(403).json({
          error: `Your account in ${found.messName} is marked RESIGNED and cannot recover credentials.`,
        });
        return;
      }
      if (found.user.status === 'ARCHIVED') {
        res.status(403).json({ error: 'This account is archived. Contact your Mess Admin.' });
        return;
      }
      if (found.workspace && found.workspace.messConfig.status === 'SUSPENDED') {
        res.status(403).json({ error: 'This mess workspace is temporarily suspended. Contact the website owner.' });
        return;
      }

      const nowMs = Date.now();
      for (const [k, v] of pendingForgotPasswordOtps.entries()) {
        if (v.expiresAtMs < nowMs) pendingForgotPasswordOtps.delete(k);
      }

      const otpCode = String(crypto.randomInt(100000, 999999));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = crypto
        .createHash('sha256')
        .update(`${getJwtSecret()}:${salt}:${cleanEmail}:${otpCode}`)
        .digest('hex');

      pendingForgotPasswordOtps.set(cleanEmail, {
        email: cleanEmail,
        userId: found.user.id,
        messId: found.messId,
        messName: found.messName,
        salt,
        otpHash,
        expiresAtMs: nowMs + 15 * 60_000,
        attempts: 0,
      });

      const emailLog = await dispatchPasswordRecoveryOtpEmail({
        email: cleanEmail,
        userName: found.user.name,
        messName: found.messName,
        otpCode,
      });

      if (found.workspace) {
        await updateDb((db) => {
          const ws = resolveMessWorkspaceStrict(db, found.messId);
          if (!ws) return;
          ws.emailLogs.unshift(emailLog);
          ws.emailLogs = ws.emailLogs.slice(0, 200);
        });
      }

      if (emailLog.status === 'SKIPPED_NOT_CONFIGURED') {
        pendingForgotPasswordOtps.delete(cleanEmail);
        res.status(503).json({
          error:
            'Email delivery is not configured on the server (set RESEND_API_KEY or SMTP settings) so verification codes cannot be sent yet.',
        });
        return;
      }
      if (emailLog.status !== 'SENT') {
        pendingForgotPasswordOtps.delete(cleanEmail);
        res.status(502).json({
          error: `Could not send verification email (${emailLog.detail}). Please try again.`,
        });
        return;
      }

      res.json({
        ok: true,
        email: cleanEmail,
        messName: found.messName,
        expiresInSeconds: 900,
        message: `6-digit verification code sent to ${cleanEmail}. Check your inbox and verify to receive your sign-in password.`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start password recovery.' });
    }
  });

  app.post('/api/auth/forgot-password/verify', rateLimitEndpoint(15, 15 * 60_000), async (req, res) => {
    try {
      const cleanEmail = sanitizeEmail(req.body?.email);
      const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
      const rawNewPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

      if (!cleanEmail || !isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid registered email address.' });
        return;
      }
      if (!/^\d{6}$/.test(otp)) {
        res.status(400).json({ error: 'Enter the 6-digit verification code sent to your email.' });
        return;
      }
      if (rawNewPassword.length > 0 && rawNewPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }

      const challenge = pendingForgotPasswordOtps.get(cleanEmail);
      if (!challenge) {
        res.status(400).json({ error: 'No pending verification code found for this email. Request a new code first.' });
        return;
      }
      if (challenge.expiresAtMs < Date.now()) {
        pendingForgotPasswordOtps.delete(cleanEmail);
        res.status(400).json({ error: 'Verification code expired. Please request a fresh code.' });
        return;
      }
      if (challenge.attempts >= 5) {
        pendingForgotPasswordOtps.delete(cleanEmail);
        res.status(429).json({ error: 'Too many invalid attempts. Request a new verification code.' });
        return;
      }

      const expectedHash = crypto
        .createHash('sha256')
        .update(`${getJwtSecret()}:${challenge.salt}:${cleanEmail}:${otp}`)
        .digest('hex');
      const expectedBuf = Buffer.from(expectedHash, 'hex');
      const storedBuf = Buffer.from(challenge.otpHash, 'hex');
      const matches = expectedBuf.length === storedBuf.length && crypto.timingSafeEqual(expectedBuf, storedBuf);
      if (!matches) {
        challenge.attempts += 1;
        res.status(400).json({
          error: `Invalid verification code (${Math.max(0, 5 - challenge.attempts)} attempts remaining).`,
        });
        return;
      }

      const activePassword = rawNewPassword.length >= 8 ? rawNewPassword : generateReadableRecoveryPassword();
      const result = await updateDb((rootDb) => {
        const found = findUserAcrossPlatform(rootDb, {
          email: cleanEmail,
          userId: challenge.userId,
          preferredMessId: challenge.messId,
        });
        if (!found) {
          return { error: 'Account could not be located.', status: 404 as const };
        }
        if (found.user.status === 'RESIGNED' || found.user.status === 'ARCHIVED') {
          return { error: `Account is ${found.user.status.toLowerCase()} and cannot recover credentials.`, status: 403 as const };
        }
        found.user.passwordHash = hashPassword(activePassword);
        return {
          userName: found.user.name,
          role: found.user.role,
          messId: found.messId,
          messName: found.messName,
          hasWorkspace: Boolean(found.workspace),
        };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }

      pendingForgotPasswordOtps.delete(cleanEmail);

      const roleLabel =
        result.role === 'SUPER_ADMIN'
          ? 'Website Owner (Super Admin)'
          : result.role === 'ADMIN'
            ? 'Mess Admin'
            : result.role === 'STAFF'
              ? 'Mess Staff / Counter'
              : 'Mess Member';

      const emailLog = await dispatchPasswordRecoveryCredentialsEmail({
        email: cleanEmail,
        userName: result.userName,
        messName: result.messName,
        roleLabel,
        activePassword,
        portalUrl: resolvePortalBaseUrl(req),
      });

      if (result.hasWorkspace) {
        await updateDb((db) => {
          const ws = resolveMessWorkspaceStrict(db, result.messId);
          if (!ws) return;
          ws.emailLogs.unshift(emailLog);
          ws.emailLogs = ws.emailLogs.slice(0, 200);
        });
      }

      if (emailLog.status !== 'SENT') {
        res.status(502).json({
          error: `Email verified, but sending your password email failed (${emailLog.detail}). Please retry.`,
        });
        return;
      }

      res.json({
        ok: true,
        email: cleanEmail,
        messName: result.messName,
        message: `Email verified! Your active Annix sign-in password has been sent to ${cleanEmail}. Check your inbox to sign in.`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to verify recovery code.' });
    }
  });

  app.post('/api/auth/register', rateLimitEndpoint(15, 10 * 60_000), async (_req, res) => {
    res.status(403).json({
      error: 'Self-registration is closed. New members must be added by your Mess Admin inside the Mess Console.',
      code: 'SELF_REGISTRATION_DISABLED',
    });
  });

  app.post('/api/auth/google', rateLimitEndpoint(25, 10 * 60_000), async (req, res) => {
    try {
      const { idToken, claimAdmin, claimSuperAdmin, messName } = req.body ?? {};
      if (!isNonEmptyString(idToken, 4096)) {
        res.status(400).json({ error: 'Google ID token is required.' });
        return;
      }
      const profile = await verifyGoogleIdToken(idToken);
      const result = await updateDb((rootDb) => {
        const existing = findUserAcrossPlatform(rootDb, {
          email: profile.email,
          googleSub: profile.sub,
        });
        if (existing) {
          if (existing.user.status === 'RESIGNED') {
            return {
              error: `Your membership in ${existing.messName} is marked RESIGNED. No activity is permitted on this previous mess.`,
              status: 403 as const,
            };
          }
          if (existing.user.status === 'ARCHIVED') {
            return { error: 'This account is archived. Contact the Mess Admin.', status: 403 as const };
          }
          if (existing.workspace && existing.workspace.messConfig.status === 'SUSPENDED') {
            return { error: 'This mess workspace is temporarily suspended.', status: 403 as const };
          }
          existing.user.googleSub = profile.sub;
          const token = createPersistedDeviceSession(rootDb, existing.user, existing.messId, req);
          return {
            user: existing.user,
            messId: existing.messId,
            messName: existing.messName,
            token,
          };
        }

        if (claimSuperAdmin && rootDb.superAdmins.length === 0) {
          const now = new Date().toISOString();
          const owner: StoredUser = {
            id: `sup_${crypto.randomUUID()}`,
            memberCode: 'MM-OWN-01',
            name: profile.name,
            email: profile.email,
            phone: '',
            role: 'SUPER_ADMIN',
            passwordHash: '',
            googleSub: profile.sub,
            status: 'ACTIVE',
            dietaryPreference: 'VEG',
            roomOrHostel: 'Platform Owner',
            monthlyBaseFee: 0,
            carryForwardCredit: 0,
            joinedAt: now,
          };
          rootDb.superAdmins.push(owner);
          const token = createPersistedDeviceSession(rootDb, owner, 'PLATFORM', req);
          return { user: owner, messId: 'PLATFORM', messName: 'Annix Platform', token };
        }

        const hasAdmin = rootDb.users.some((u) => u.role === 'ADMIN');
        if (!hasAdmin && claimAdmin) {
          if (isNonEmptyString(messName, 100)) {
            rootDb.messConfig.name = messName.trim();
            rootDb.messConfig.paymentQr.payeeName = messName.trim();
          }
          const now = new Date().toISOString();
          const admin: StoredUser = {
            id: `usr_${crypto.randomUUID()}`,
            memberCode: 'MM-ADM',
            name: profile.name,
            email: profile.email,
            phone: '',
            role: 'ADMIN',
            passwordHash: '',
            googleSub: profile.sub,
            status: 'ACTIVE',
            dietaryPreference: 'VEG',
            roomOrHostel: 'Admin Office',
            monthlyBaseFee: 0,
            carryForwardCredit: 0,
            joinedAt: now,
          };
          rootDb.users.push(admin);
          const token = createPersistedDeviceSession(rootDb, admin, rootDb.messConfig.id, req);
          return {
            user: admin,
            messId: rootDb.messConfig.id,
            messName: rootDb.messConfig.name,
            newlyRegisteredMess: true as const,
            token,
          };
        }

        return {
          error:
            'No member account found for this Google email. Member self-registration is closed — ask your Mess Admin to add your account inside the Mess Console first.',
          status: 403 as const,
        };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      const token = result.token;
      setSessionCookie(req, res, token);
      if ('newlyRegisteredMess' in result && result.newlyRegisteredMess) {
        const portalUrl = resolvePortalBaseUrl(req);
        setImmediate(() => {
          void dispatchMessRegisteredOwnerEmail({
            messId: result.messId,
            messName: result.messName,
            adminName: result.user.name,
            adminEmail: result.user.email,
            adminPhone: result.user.phone,
            adminCode: result.user.memberCode,
            portalUrl,
          }).catch(() => {});
        });
      }
      res.json({ token, user: toPublicUser(result.user, result.messId, result.messName) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg === 'GOOGLE_OAUTH_NOT_CONFIGURED') {
        res.status(503).json({ error: 'GOOGLE_CLIENT_ID is not configured on the server.' });
        return;
      }
      res.status(401).json({ error: msg });
    }
  });

  app.post('/api/auth/firebase', rateLimitEndpoint(25, 10 * 60_000), async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const bodyToken = isNonEmptyString(req.body?.idToken, 8192) ? req.body.idToken.trim() : '';
      const firebaseIdToken = bearerToken || bodyToken;
      if (!firebaseIdToken) {
        res.status(401).json({ error: 'Unauthorized: Missing Firebase ID token.' });
        return;
      }

      const decoded = await verifyFirebaseIdToken(firebaseIdToken);
      const email = sanitizeEmail(decoded.email);
      if (!email) {
        res.status(401).json({ error: 'Firebase account does not expose a verified email.' });
        return;
      }
      const displayName =
        typeof decoded.name === 'string' && decoded.name.trim()
          ? decoded.name.trim()
          : email.split('@')[0];

      const { claimAdmin, claimSuperAdmin, messName } = req.body ?? {};
      const result = await updateDb((rootDb) => {
        const existing = findUserAcrossPlatform(rootDb, {
          email,
          googleSub: decoded.uid,
        });
        if (existing) {
          if (existing.user.status === 'RESIGNED') {
            return {
              error: `Your membership in ${existing.messName} is marked RESIGNED. No activity is permitted on this previous mess.`,
              status: 403 as const,
            };
          }
          if (existing.user.status === 'ARCHIVED') {
            return { error: 'This account is archived. Contact the Mess Admin.', status: 403 as const };
          }
          if (existing.workspace && existing.workspace.messConfig.status === 'SUSPENDED') {
            return { error: 'This mess workspace is temporarily suspended.', status: 403 as const };
          }
          existing.user.googleSub = decoded.uid;
          const token = createPersistedDeviceSession(rootDb, existing.user, existing.messId, req);
          return {
            user: existing.user,
            messId: existing.messId,
            messName: existing.messName,
            token,
          };
        }

        if (claimSuperAdmin && rootDb.superAdmins.length === 0) {
          const now = new Date().toISOString();
          const owner: StoredUser = {
            id: `sup_${crypto.randomUUID()}`,
            memberCode: 'MM-OWN-01',
            name: displayName,
            email,
            phone: '',
            role: 'SUPER_ADMIN',
            passwordHash: '',
            googleSub: decoded.uid,
            status: 'ACTIVE',
            dietaryPreference: 'VEG',
            roomOrHostel: 'Platform Owner',
            monthlyBaseFee: 0,
            carryForwardCredit: 0,
            joinedAt: now,
          };
          rootDb.superAdmins.push(owner);
          const token = createPersistedDeviceSession(rootDb, owner, 'PLATFORM', req);
          return { user: owner, messId: 'PLATFORM', messName: 'Annix Platform', token };
        }

        const hasAdmin = rootDb.users.some((u) => u.role === 'ADMIN');
        if (!hasAdmin && claimAdmin) {
          if (isNonEmptyString(messName, 100)) {
            rootDb.messConfig.name = messName.trim();
            rootDb.messConfig.paymentQr.payeeName = messName.trim();
          }
          const now = new Date().toISOString();
          const admin: StoredUser = {
            id: `usr_${crypto.randomUUID()}`,
            memberCode: 'MM-ADM',
            name: displayName,
            email,
            phone: '',
            role: 'ADMIN',
            passwordHash: '',
            googleSub: decoded.uid,
            status: 'ACTIVE',
            dietaryPreference: 'VEG',
            roomOrHostel: 'Admin Office',
            monthlyBaseFee: 0,
            carryForwardCredit: 0,
            joinedAt: now,
          };
          rootDb.users.push(admin);
          const token = createPersistedDeviceSession(rootDb, admin, rootDb.messConfig.id, req);
          return {
            user: admin,
            messId: rootDb.messConfig.id,
            messName: rootDb.messConfig.name,
            newlyRegisteredMess: true as const,
            token,
          };
        }

        return {
          error:
            'No member account found for this Google email. Member self-registration is closed — ask your Mess Admin to add your email inside the Mess Console first.',
          status: 403 as const,
        };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }

      await getOrCreateUser(decoded.uid, email, {
        displayName,
        role: result.user.role,
        messId: result.messId,
      });

      const token = result.token;
      setSessionCookie(req, res, token);
      if ('newlyRegisteredMess' in result && result.newlyRegisteredMess) {
        const portalUrl = resolvePortalBaseUrl(req);
        setImmediate(() => {
          void dispatchMessRegisteredOwnerEmail({
            messId: result.messId,
            messName: result.messName,
            adminName: result.user.name,
            adminEmail: result.user.email,
            adminPhone: result.user.phone,
            adminCode: result.user.memberCode,
            portalUrl,
          }).catch(() => {});
        });
      }
      res.json({ token, user: toPublicUser(result.user, result.messId, result.messName) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase Google Sign-In failed.';
      res.status(401).json({ error: msg });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    const { token } = extractSessionToken(req);
    if (token && token.startsWith('ds_')) {
      const tokenHash = hashDeviceSessionToken(token);
      try {
        await updateDb((rootDb) => {
          if (Array.isArray(rootDb.deviceSessions)) {
            rootDb.deviceSessions = rootDb.deviceSessions.filter((s) => s.tokenHash !== tokenHash);
          }
        });
      } catch {
        // Always clear cookie even if session revocation write fails
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    const rootDb = await readDb();
    const found = findUserAcrossPlatform(rootDb, {
      userId: req.auth!.userId,
      preferredMessId: req.auth!.messId,
    });
    if (!found) {
      clearSessionCookie(req, res);
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (found.user.status === 'RESIGNED') {
      clearSessionCookie(req, res);
      res.status(403).json({
        error: `Your membership in ${found.messName} is marked RESIGNED. No activity is permitted on your previous mess.`,
      });
      return;
    }
    if (found.user.status === 'ARCHIVED') {
      clearSessionCookie(req, res);
      res.status(403).json({ error: 'This account has been archived. Contact the Mess Admin.' });
      return;
    }
    if (found.workspace && found.workspace.messConfig.status === 'SUSPENDED') {
      clearSessionCookie(req, res);
      res.status(403).json({ error: 'This mess workspace is temporarily suspended.' });
      return;
    }

    if (req.authViaCookie && req.activeSessionToken) {
      setSessionCookie(req, res, req.activeSessionToken);
    }

    if (found.user.role === 'SUPER_ADMIN') {
      res.json({
        user: toPublicUser(found.user, found.messId, found.messName),
        messConfig: toPublicMessConfig(rootDb.messConfig),
        seatStats: {
          activeCount: 0,
          archivedCount: 0,
          staffCount: 0,
          freeSeatLimit: rootDb.messConfig.freeSeatLimit || 30,
          subscriptionTier: 'FREE' as const,
          subscriptionPlanId: 'FREE' as const,
          nearLimit: false,
          atLimit: false,
          remainingFreeSeats: rootDb.messConfig.freeSeatLimit || 30,
        },
      });
      return;
    }

    const activeWs = found.workspace ?? rootDb;
    res.json({
      user: toPublicUser(found.user, found.messId, found.messName),
      messConfig: toPublicMessConfig(activeWs.messConfig),
      seatStats: getSeatStats(activeWs),
    });
  });

  app.get('/api/auth/sessions', requireAuth, async (req: AuthenticatedRequest, res) => {
    const activeToken = req.activeSessionToken || extractSessionToken(req).token;
    const currentHash = activeToken && activeToken.startsWith('ds_') ? hashDeviceSessionToken(activeToken) : '';
    const uaFallback = parseUserAgentSummary(req.get('user-agent'));
    const nowIso = new Date().toISOString();

    const sessions = await updateDb((rootDb) => {
      if (!Array.isArray(rootDb.deviceSessions)) {
        rootDb.deviceSessions = [];
      }
      const mine = rootDb.deviceSessions.filter((s) => s.userId === req.auth!.userId);
      for (const s of mine) {
        if (currentHash && s.tokenHash === currentHash) {
          s.lastSeenAt = nowIso;
          if (!s.deviceLabel) {
            s.deviceType = uaFallback.deviceType;
            s.deviceLabel = uaFallback.deviceLabel;
            s.browser = uaFallback.browser;
            s.os = uaFallback.os;
          }
        }
      }
      return mine
        .map((s) => ({
          id: s.id,
          deviceType: s.deviceType ?? 'DESKTOP',
          deviceLabel: s.deviceLabel ?? 'Signed-in Browser',
          browser: s.browser ?? 'Browser',
          os: s.os ?? 'Device',
          createdAt: s.createdAt,
          lastSeenAt: s.lastSeenAt,
          isCurrent: Boolean(currentHash && s.tokenHash === currentHash),
        }))
        .sort((a, b) => (a.isCurrent === b.isCurrent ? b.lastSeenAt.localeCompare(a.lastSeenAt) : a.isCurrent ? -1 : 1));
    });

    res.json({ sessions });
  });

  app.delete('/api/auth/sessions/:sessionId', requireAuth, async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID is required.' });
      return;
    }

    const activeToken = req.activeSessionToken || extractSessionToken(req).token;
    const currentHash = activeToken && activeToken.startsWith('ds_') ? hashDeviceSessionToken(activeToken) : '';

    const outcome = await updateDb((rootDb) => {
      if (!Array.isArray(rootDb.deviceSessions)) {
        return { found: false, revokedCurrent: false };
      }
      const target = rootDb.deviceSessions.find(
        (s) => s.id === sessionId && s.userId === req.auth!.userId
      );
      if (!target) {
        return { found: false, revokedCurrent: false };
      }
      const revokedCurrent = Boolean(currentHash && target.tokenHash === currentHash);
      rootDb.deviceSessions = rootDb.deviceSessions.filter((s) => s.id !== sessionId);
      return { found: true, revokedCurrent };
    });

    if (!outcome.found) {
      res.status(404).json({ error: 'Device session not found.' });
      return;
    }

    if (outcome.revokedCurrent) {
      clearSessionCookie(req, res);
    }
    res.json({ ok: true, revokedCurrent: outcome.revokedCurrent });
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { name, phone, roomOrHostel, dietaryPreference, emergencyContact, dietaryNotes, avatarBase64, clearAvatar } =
      req.body ?? {};
    let uploadedAvatarUrl: string | undefined;
    if (typeof avatarBase64 === 'string' && avatarBase64.startsWith('data:image/')) {
      try {
        const saved = await saveImageAsset(avatarBase64, 'avatar');
        uploadedAvatarUrl = saved.url;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid profile image.' });
        return;
      }
    }

    const phoneCheck =
      typeof phone === 'string' ? normalizeAndValidateMobile(phone, false) : normalizeAndValidateMobile('', false);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
      return;
    }

    const result = await updateDb((rootDb) => {
      const found = findUserAcrossPlatform(rootDb, {
        userId: req.auth!.userId,
        preferredMessId: req.auth!.messId,
      });
      if (!found) return { error: 'User not found.', status: 404 as const };
      const user = found.user;
      if (isNonEmptyString(name, 80)) user.name = name.trim();
      if (typeof phone === 'string') user.phone = phoneCheck.formatted;
      if (typeof roomOrHostel === 'string') user.roomOrHostel = roomOrHostel.trim().slice(0, 60);
      if (dietaryPreference === 'VEG' || dietaryPreference === 'NON_VEG' || dietaryPreference === 'JAIN') {
        user.dietaryPreference = dietaryPreference;
      }
      if (typeof emergencyContact === 'string') user.emergencyContact = emergencyContact.trim().slice(0, 80);
      if (typeof dietaryNotes === 'string') user.dietaryNotes = dietaryNotes.trim().slice(0, 200);
      if (uploadedAvatarUrl) {
        user.avatarUrl = uploadedAvatarUrl;
      } else if (clearAvatar === true) {
        user.avatarUrl = undefined;
      }
      return { user: toPublicUser(user, found.messId, found.messName) };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/auth/change-password', requireAuth, rateLimitEndpoint(15, 10 * 60_000), async (req: AuthenticatedRequest, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (!isNonEmptyString(newPassword, 120) || newPassword.trim().length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const result = await updateDb((rootDb) => {
      const found = findUserAcrossPlatform(rootDb, {
        userId: req.auth!.userId,
        preferredMessId: req.auth!.messId,
      });
      if (!found) return { error: 'User not found.', status: 404 as const };
      const user = found.user;
      if (user.passwordHash && !verifyPassword(String(currentPassword || '').trim(), user.passwordHash)) {
        return { error: 'Current password is incorrect.', status: 401 as const };
      }
      user.passwordHash = hashPassword(newPassword.trim());
      return { ok: true };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // ---------------------------------------------------------------------------
  // Website Owner / Super Admin Multi-Mess Management Console Routes
  // ---------------------------------------------------------------------------
  const requirePlatformSuperAdmin = (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.auth.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Website Owner (Super Admin) access required.' });
      return;
    }
    next();
  };

  app.get('/api/super-admin/overview', requireAuth, requirePlatformSuperAdmin, async (_req, res) => {
    try {
      const rootDb = await readDb();
      const todayIST = getTodayIST();
      const currentMonthIST = getCurrentMonthIST();
      const allWorkspaces = getAllMessWorkspaces(rootDb);

      const messes: SuperAdminMessSummary[] = [];
      const users: SuperAdminGlobalUser[] = [];
      const subscriptionOrders: Array<typeof rootDb.subscriptionOrders[number] & { messId: string; messName: string }> = [];

      let activeMesses = 0;
      let suspendedMesses = 0;
      let proOrCampusMesses = 0;
      let totalActiveMembers = 0;
      let totalRemovedMembers = 0;
      let totalStaff = 0;
      let totalAdmins = 0;
      let totalMonthlyCollectedInr = 0;
      let totalPendingDuesInr = 0;
      let totalMonthlyExpensesInr = 0;
      let todayMealsServed = 0;
      let pendingPaymentApprovals = 0;
      let pendingSubOrders = 0;
      let openTickets = 0;

      for (const ws of allWorkspaces) {
        const cfg = ws.messConfig;
        const status = cfg.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
        if (status === 'ACTIVE') activeMesses += 1;
        else suspendedMesses += 1;

        const planId = cfg.subscriptionPlanId || (cfg.subscriptionTier === 'PRO' ? 'PRO' : 'FREE');
        if (planId !== 'FREE') proOrCampusMesses += 1;

        const admins = ws.users.filter((u) => u.role === 'ADMIN');
        const primaryAdmin = admins[0];
        const staff = ws.users.filter((u) => u.role === 'STAFF' && u.status === 'ACTIVE');
        const activeMem = ws.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
        const archivedMem = ws.users.filter((u) => u.role === 'MEMBER' && u.status === 'ARCHIVED');
        const resignedMem = ws.users.filter((u) => u.role === 'MEMBER' && u.status === 'RESIGNED');
        const removedMemCount = (ws.removedMembers ?? []).length;

        const ana = computeAnalyticsSummary(ws);
        const monthInvoices = ws.invoices.filter((i) => i.month === currentMonthIST);
        const collected = monthInvoices.reduce((s, i) => s + i.paidTotal, 0);
        const pendingDues = monthInvoices.reduce((s, i) => s + i.netPayable, 0);
        const monthExpenses = ws.expenses
          .filter((e) => e.month === currentMonthIST)
          .reduce((s, e) => s + e.amount, 0);
        const pendingPay = ws.payments.filter((p) => p.status === 'PENDING_VERIFICATION').length;
        const pendingSub = ws.subscriptionOrders.filter((o) => o.status === 'PENDING_VERIFICATION').length;
        const openTkt = ws.tickets.filter((t) => t.status !== 'RESOLVED').length;

        totalActiveMembers += activeMem.length;
        totalRemovedMembers += removedMemCount;
        totalStaff += staff.length;
        totalAdmins += admins.length;
        totalMonthlyCollectedInr += collected;
        totalPendingDuesInr += pendingDues;
        totalMonthlyExpensesInr += monthExpenses;
        todayMealsServed += ana.todayMealsServed;
        pendingPaymentApprovals += pendingPay;
        pendingSubOrders += pendingSub;
        openTickets += openTkt;

        messes.push({
          id: cfg.id,
          name: cfg.name,
          status,
          createdAt: cfg.createdAt,
          isPrimary: cfg.id === rootDb.messConfig.id,
          subscriptionTier: planId === 'FREE' ? 'FREE' : 'PRO',
          subscriptionPlanId: planId,
          subscriptionBillingCycle: cfg.subscriptionBillingCycle,
          subscriptionPaidAt: cfg.subscriptionPaidAt,
          subscriptionExpiresAt: cfg.subscriptionExpiresAt,
          freeSeatLimit: cfg.freeSeatLimit || 30,
          activeMembers: activeMem.length,
          archivedMembers: archivedMem.length,
          resignedMembers: resignedMem.length,
          removedMembersCount: removedMemCount,
          staffCount: staff.length,
          adminCount: admins.length,
          adminName: primaryAdmin?.name || 'Unassigned',
          adminEmail: primaryAdmin?.email || '',
          adminPhone: primaryAdmin?.phone || '',
          todayMealsServed: ana.todayMealsServed,
          todayMealsCapacity: ana.todayMealsCapacity,
          monthlyCollectedInr: collected,
          monthlyPendingDuesInr: pendingDues,
          monthlyExpensesInr: monthExpenses,
          pendingPaymentsCount: pendingPay,
          openTicketsCount: openTkt,
          upiId: cfg.paymentQr.upiId || '',
        });

        for (const u of ws.users) {
          users.push({
            messId: cfg.id,
            messName: cfg.name,
            user: toPublicUser(u, cfg.id, cfg.name),
          });
        }

        for (const o of ws.subscriptionOrders) {
          subscriptionOrders.push({ ...o, messId: cfg.id, messName: cfg.name });
        }
      }

      subscriptionOrders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      res.json({
        platformTotals: {
          totalMesses: allWorkspaces.length,
          activeMesses,
          suspendedMesses,
          proOrCampusMesses,
          totalActiveMembers,
          totalRemovedMembers,
          totalStaff,
          totalAdmins,
          totalMonthlyCollectedInr,
          totalPendingDuesInr,
          totalMonthlyExpensesInr,
          todayMealsServed,
          pendingPaymentApprovals,
          pendingSubOrders,
          openTickets,
          totalInquiries: rootDb.contactInquiries.length,
          newsletterCount: rootDb.newsletterSubscribers.length,
        },
        messes,
        users,
        superAdmins: rootDb.superAdmins.map((u) => toPublicUser(u, 'PLATFORM', 'Annix Platform')),
        subscriptionOrders,
        inquiries: rootDb.contactInquiries,
        newsletterSubscribers: rootDb.newsletterSubscribers,
        currentMonthIST,
        todayIST,
        privacyMode: 'FULL_PLATFORM_OVERSIGHT',
        databaseMode: await getDatabaseMode(),
        emailConfigured: isEmailConfigured(),
        razorpayConfigured: isRazorpayConfigured(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load super admin overview.' });
    }
  });

  app.get('/api/super-admin/messes/:messId/details', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    try {
      const rootDb = await readDb();
      const ws = resolveMessWorkspaceStrict(rootDb, req.params.messId);
      if (!ws) {
        res.status(404).json({ error: 'Mess workspace not found.' });
        return;
      }

      const todayIST = getTodayIST();
      const currentMonthIST = getCurrentMonthIST();
      const cfg = ws.messConfig;
      const status = cfg.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
      const planId = cfg.subscriptionPlanId || (cfg.subscriptionTier === 'PRO' ? 'PRO' : 'FREE');

      const admins = ws.users.filter((u) => u.role === 'ADMIN');
      const primaryAdmin = admins[0];
      const staff = ws.users.filter((u) => u.role === 'STAFF' && u.status === 'ACTIVE');
      const activeMem = ws.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
      const archivedMem = ws.users.filter((u) => u.role === 'MEMBER' && u.status === 'ARCHIVED');
      const resignedMem = ws.users.filter((u) => u.role === 'MEMBER' && u.status === 'RESIGNED');
      const removedMembers = [...(ws.removedMembers ?? [])].sort((a, b) =>
        b.removedAt.localeCompare(a.removedAt)
      );

      const ana = computeAnalyticsSummary(ws);
      const monthInvoices = ws.invoices.filter((i) => i.month === currentMonthIST);
      const monthCollectedInr = monthInvoices.reduce((s, i) => s + i.paidTotal, 0);
      const monthPendingDuesInr = monthInvoices.reduce((s, i) => s + i.netPayable, 0);
      const monthExpensesInr = ws.expenses
        .filter((e) => e.month === currentMonthIST)
        .reduce((s, e) => s + e.amount, 0);

      const allTimeCollectedInr = ws.payments
        .filter((p) => p.status === 'VERIFIED')
        .reduce((s, p) => s + p.amount, 0);
      const allTimeExpensesInr = ws.expenses.reduce((s, e) => s + e.amount, 0);
      const pendingPaymentsCount = ws.payments.filter((p) => p.status === 'PENDING_VERIFICATION').length;
      const openTicketsCount = ws.tickets.filter((t) => t.status !== 'RESOLVED').length;

      const roleRank = (role: UserRole) => (role === 'ADMIN' ? 0 : role === 'STAFF' ? 1 : 2);
      const members = ws.users
        .map((u) => toPublicUser(u, cfg.id, cfg.name))
        .sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name));

      const recentInvoices = [...ws.invoices]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 60)
        .map((inv) => ({
          ...inv,
          memberName: inv.memberName || resolveMemberDisplay(ws, inv.memberId).name,
        }));

      const recentPayments = [...ws.payments]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 60)
        .map((p) => ({
          ...p,
          memberName: p.memberName || resolveMemberDisplay(ws, p.memberId).name,
        }));

      const recentExpenses = [...ws.expenses]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 40);

      const subscriptionOrders = [...ws.subscriptionOrders].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );

      const todaySchedule = getOrCreateMealSchedule(ws, todayIST);
      const avgFoodRating =
        ws.feedback.length > 0
          ? Math.round((ws.feedback.reduce((s, f) => s + f.rating, 0) / ws.feedback.length) * 10) / 10
          : null;

      const recentTickets = [...ws.tickets]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30)
        .map((t) => ({
          ...t,
          memberName: t.memberName || resolveMemberDisplay(ws, t.memberId).name,
        }));

      const recentNotices = [...ws.notices]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 20);

      const payload: SuperAdminMessDetailsResponse = {
        mess: {
          id: cfg.id,
          name: cfg.name,
          status,
          createdAt: cfg.createdAt,
          isPrimary: cfg.id === rootDb.messConfig.id,
          subscriptionTier: planId === 'FREE' ? 'FREE' : 'PRO',
          subscriptionPlanId: planId,
          subscriptionBillingCycle: cfg.subscriptionBillingCycle,
          subscriptionPaidAt: cfg.subscriptionPaidAt,
          subscriptionExpiresAt: cfg.subscriptionExpiresAt,
          freeSeatLimit: cfg.freeSeatLimit || 30,
          activeMembers: activeMem.length,
          archivedMembers: archivedMem.length,
          resignedMembers: resignedMem.length,
          removedMembersCount: removedMembers.length,
          staffCount: staff.length,
          adminCount: admins.length,
          adminName: primaryAdmin?.name || 'Unassigned',
          adminEmail: primaryAdmin?.email || '',
          adminPhone: primaryAdmin?.phone || '',
          todayMealsServed: ana.todayMealsServed,
          todayMealsCapacity: ana.todayMealsCapacity,
          monthlyCollectedInr: monthCollectedInr,
          monthlyPendingDuesInr: monthPendingDuesInr,
          monthlyExpensesInr: monthExpensesInr,
          pendingPaymentsCount,
          openTicketsCount,
          upiId: cfg.paymentQr.upiId || '',
        },
        messConfig: toPublicMessConfig(cfg),
        members,
        removedMembers,
        financials: {
          currentMonthIST,
          monthCollectedInr,
          monthPendingDuesInr,
          monthExpensesInr,
          allTimeCollectedInr,
          allTimeExpensesInr,
          totalInvoicesCount: ws.invoices.length,
          totalPaymentsCount: ws.payments.length,
          pendingPaymentsCount,
          recentInvoices,
          recentPayments,
          recentExpenses,
          subscriptionOrders,
        },
        operations: {
          todayIST,
          todaySchedule,
          totalAttendanceRecords: ws.attendance.length,
          totalLeavesCount: ws.leaves.length,
          pendingLeavesCount: ws.leaves.filter((l) => l.status === 'PENDING').length,
          totalFeedbackCount: ws.feedback.length,
          avgFoodRating,
          totalNoticesCount: ws.notices.length,
          totalTicketsCount: ws.tickets.length,
          openTicketsCount,
          inventoryCount: ws.inventory.length,
          lowStockCount: ws.inventory.filter((i) => i.quantity <= i.minThreshold).length,
          recentTickets,
          recentNotices,
        },
      };

      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load mess details.' });
    }
  });

  app.post('/api/super-admin/messes', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    try {
      const {
        messName,
        adminName,
        adminEmail,
        adminPhone,
        adminPassword,
        planId,
        freeSeatLimit,
        defaultMonthlyBaseFee,
        upiId,
      } = req.body ?? {};
      if (
        !isNonEmptyString(messName, 100) ||
        !isNonEmptyString(adminName, 80) ||
        !isNonEmptyString(adminEmail, 120) ||
        !isNonEmptyString(adminPassword, 120)
      ) {
        res.status(400).json({ error: 'Mess name, admin name, email, and initial password are required.' });
        return;
      }
      if (adminPassword.trim().length < 8) {
        res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
        return;
      }
      const cleanEmail = sanitizeEmail(adminEmail);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid admin email address.' });
        return;
      }
      const phoneCheck = normalizeAndValidateMobile(typeof adminPhone === 'string' ? adminPhone : '', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid admin mobile number.' });
        return;
      }

      const result = await updateDb((rootDb) => {
        if (emailExistsPlatformWide(rootDb, cleanEmail)) {
          return { error: 'An account with this email already exists on Annix.', status: 409 as const };
        }
        const ws = createMessWorkspace({ name: messName.trim() });
        const chosenPlan: SubscriptionPlanId =
          planId === 'PRO' || planId === 'ENTERPRISE' ? planId : 'FREE';
        ws.messConfig.subscriptionPlanId = chosenPlan;
        ws.messConfig.subscriptionTier = chosenPlan === 'FREE' ? 'FREE' : 'PRO';
        if (chosenPlan !== 'FREE') {
          const paidAt = new Date();
          ws.messConfig.subscriptionPaidAt = paidAt.toISOString();
          ws.messConfig.subscriptionBillingCycle = 'MONTHLY';
          ws.messConfig.subscriptionExpiresAt = new Date(paidAt.getTime() + 30 * 86400_000).toISOString();
        }
        if (typeof freeSeatLimit === 'number' && freeSeatLimit >= 5 && freeSeatLimit <= 5000) {
          ws.messConfig.freeSeatLimit = Math.round(freeSeatLimit);
        }
        if (typeof defaultMonthlyBaseFee === 'number' && defaultMonthlyBaseFee >= 0 && defaultMonthlyBaseFee <= 50000) {
          ws.messConfig.rebateRules.defaultMonthlyBaseFee = Math.round(defaultMonthlyBaseFee);
        }
        if (typeof upiId === 'string' && upiId.trim()) {
          ws.messConfig.paymentQr.upiId = upiId.trim().slice(0, 120);
        }
        const now = new Date().toISOString();
        const admin: StoredUser = {
          id: `usr_${crypto.randomUUID()}`,
          memberCode: 'MM-ADM',
          name: adminName.trim(),
          email: cleanEmail,
          phone: phoneCheck.formatted,
          role: 'ADMIN',
          passwordHash: hashPassword(adminPassword.trim()),
          status: 'ACTIVE',
          dietaryPreference: 'VEG',
          roomOrHostel: 'Admin Office',
          monthlyBaseFee: 0,
          carryForwardCredit: 0,
          joinedAt: now,
        };
        ws.users.push(admin);
        rootDb.messes.push(ws);
        return {
          messConfig: toPublicMessConfig(ws.messConfig),
          admin: toPublicUser(admin, ws.messConfig.id, ws.messConfig.name),
        };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not create mess workspace.' });
    }
  });

  app.patch('/api/super-admin/messes/:messId', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    const targetMessId = req.params.messId;
    const {
      name,
      status,
      subscriptionPlanId,
      subscriptionBillingCycle,
      freeSeatLimit,
      upiId,
      defaultMonthlyBaseFee,
      rebatePerDay,
      minContinuousAbsentDays,
    } = req.body ?? {};

    const result = await updateDb((rootDb) => {
      const ws = resolveMessWorkspaceStrict(rootDb, targetMessId);
      if (!ws) return { error: 'Mess workspace not found.', status: 404 as const };

      if (isNonEmptyString(name, 100)) {
        const prevName = ws.messConfig.name;
        const nextName = name.trim();
        ws.messConfig.name = nextName;
        if (!ws.messConfig.paymentQr.payeeName || ws.messConfig.paymentQr.payeeName === prevName) {
          ws.messConfig.paymentQr.payeeName = nextName;
        }
      }
      if (status === 'ACTIVE' || status === 'SUSPENDED') {
        ws.messConfig.status = status;
      }
      if (subscriptionBillingCycle === 'MONTHLY' || subscriptionBillingCycle === 'ANNUAL') {
        ws.messConfig.subscriptionBillingCycle = subscriptionBillingCycle;
      }
      if (subscriptionPlanId === 'FREE' || subscriptionPlanId === 'PRO' || subscriptionPlanId === 'ENTERPRISE') {
        ws.messConfig.subscriptionPlanId = subscriptionPlanId;
        ws.messConfig.subscriptionTier = subscriptionPlanId === 'FREE' ? 'FREE' : 'PRO';
        if (subscriptionPlanId === 'FREE') {
          ws.messConfig.subscriptionPaidAt = undefined;
          ws.messConfig.subscriptionExpiresAt = undefined;
          ws.messConfig.subscriptionBillingCycle = undefined;
        } else {
          const nowMs = Date.now();
          if (!ws.messConfig.subscriptionPaidAt) {
            ws.messConfig.subscriptionPaidAt = new Date(nowMs).toISOString();
          }
          if (!ws.messConfig.subscriptionBillingCycle) {
            ws.messConfig.subscriptionBillingCycle = 'MONTHLY';
          }
          const currentExpiry = ws.messConfig.subscriptionExpiresAt
            ? new Date(ws.messConfig.subscriptionExpiresAt).getTime()
            : 0;
          if (!currentExpiry || Number.isNaN(currentExpiry) || currentExpiry <= nowMs) {
            const days = ws.messConfig.subscriptionBillingCycle === 'ANNUAL' ? 365 : 30;
            ws.messConfig.subscriptionExpiresAt = new Date(nowMs + days * 86400_000).toISOString();
          }
        }
      }
      if (typeof freeSeatLimit === 'number' && freeSeatLimit >= 5 && freeSeatLimit <= 5000) {
        ws.messConfig.freeSeatLimit = Math.round(freeSeatLimit);
      }
      if (typeof upiId === 'string') {
        ws.messConfig.paymentQr.upiId = upiId.trim().slice(0, 120);
      }
      if (typeof defaultMonthlyBaseFee === 'number' && defaultMonthlyBaseFee >= 0 && defaultMonthlyBaseFee <= 50000) {
        ws.messConfig.rebateRules.defaultMonthlyBaseFee = Math.round(defaultMonthlyBaseFee);
      }
      if (typeof rebatePerDay === 'number' && rebatePerDay >= 0 && rebatePerDay <= 2000) {
        ws.messConfig.rebateRules.rebatePerDay = Math.round(rebatePerDay);
      }
      if (
        typeof minContinuousAbsentDays === 'number' &&
        minContinuousAbsentDays >= 1 &&
        minContinuousAbsentDays <= 30
      ) {
        ws.messConfig.rebateRules.minContinuousAbsentDays = Math.floor(minContinuousAbsentDays);
      }

      return { messConfig: toPublicMessConfig(ws.messConfig) };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/super-admin/messes/:messId', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    const targetMessId = req.params.messId;
    const result = await updateDb((rootDb) => {
      if (targetMessId === rootDb.messConfig.id) {
        const deletedSnapshot: MessWorkspaceRecord = {
          messConfig: rootDb.messConfig,
          users: rootDb.users,
          removedMembers: rootDb.removedMembers,
          mealSchedules: rootDb.mealSchedules,
          mealRsvps: rootDb.mealRsvps,
          menuPolls: rootDb.menuPolls,
          guestMealRequests: rootDb.guestMealRequests,
          attendance: rootDb.attendance,
          leaves: rootDb.leaves,
          extraCharges: rootDb.extraCharges,
          invoices: rootDb.invoices,
          payments: rootDb.payments,
          subscriptionOrders: rootDb.subscriptionOrders,
          expenses: rootDb.expenses,
          adminNotes: rootDb.adminNotes,
          feedback: rootDb.feedback,
          inventory: rootDb.inventory,
          notices: rootDb.notices,
          tickets: rootDb.tickets,
          whatsappLogs: rootDb.whatsappLogs,
          emailLogs: rootDb.emailLogs,
        };
        const deletedMessId = rootDb.messConfig.id;
        const deletedMessName = rootDb.messConfig.name;
        const replacement =
          rootDb.messes.length > 0
            ? rootDb.messes.shift()!
            : createMessWorkspace({ id: 'main-mess', name: 'Annix Central Mess' });
        assignWorkspaceFields(rootDb, replacement);
        cleanupRemovedWorkspaceUploads(rootDb, deletedSnapshot);
        return {
          ok: true,
          deletedMessId,
          deletedMessName,
        };
      }
      const idx = rootDb.messes.findIndex((m) => m.messConfig.id === targetMessId);
      if (idx === -1) return { error: 'Mess workspace not found.', status: 404 as const };
      const [removedWs] = rootDb.messes.splice(idx, 1);
      cleanupRemovedWorkspaceUploads(rootDb, removedWs);
      return {
        ok: true,
        deletedMessId: removedWs.messConfig.id,
        deletedMessName: removedWs.messConfig.name,
      };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete(
    '/api/super-admin/messes/:messId/members/:userId',
    requireAuth,
    requirePlatformSuperAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const { messId, userId } = req.params;
        const rawReason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 180) : '';
        const result = await updateDb((rootDb) => {
          const ws = resolveMessWorkspaceStrict(rootDb, messId);
          if (!ws) return { error: 'Mess workspace not found.', status: 404 as const };
          const actorName = resolveActorName(rootDb, ws, req.auth);
          return archiveAndRemoveMemberFromWorkspace(rootDb, ws, userId, actorName, rawReason);
        });
        if ('error' in result) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        res.json(result);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove member from mess.' });
      }
    }
  );

  app.patch('/api/super-admin/users/:userId', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    const targetUserId = req.params.userId;
    const { name, phone, status, newPassword } = req.body ?? {};
    if (typeof newPassword === 'string' && newPassword.trim().length > 0 && newPassword.trim().length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const phoneCheck =
      typeof phone === 'string' ? normalizeAndValidateMobile(phone, false) : normalizeAndValidateMobile('', false);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
      return;
    }

    const result = await updateDb((rootDb) => {
      for (const ws of getAllMessWorkspaces(rootDb)) {
        const u = ws.users.find((x) => x.id === targetUserId);
        if (!u) continue;
        if (isNonEmptyString(name, 80)) u.name = name.trim();
        if (typeof phone === 'string') u.phone = phoneCheck.formatted;
        if (status === 'ACTIVE' || status === 'ARCHIVED') {
          u.status = status;
          u.archivedAt = status === 'ARCHIVED' ? new Date().toISOString() : undefined;
        }
        if (typeof newPassword === 'string' && newPassword.trim().length >= 8) {
          u.passwordHash = hashPassword(newPassword.trim());
        }
        return { user: toPublicUser(u, ws.messConfig.id, ws.messConfig.name) };
      }
      return { error: 'User account not found.', status: 404 as const };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/super-admin/owners', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    const { name, email, phone, password } = req.body ?? {};
    if (!isNonEmptyString(name, 80) || !isNonEmptyString(email, 120) || !isNonEmptyString(password, 120)) {
      res.status(400).json({ error: 'Name, email, and password are required.' });
      return;
    }
    if (password.trim().length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    const cleanEmail = sanitizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const phoneCheck = normalizeAndValidateMobile(typeof phone === 'string' ? phone : '', false);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number.' });
      return;
    }
    const result = await updateDb((rootDb) => {
      if (emailExistsPlatformWide(rootDb, cleanEmail)) {
        return { error: 'An account with this email already exists.', status: 409 as const };
      }
      const owner: StoredUser = {
        id: `sup_${crypto.randomUUID()}`,
        memberCode: `MM-OWN-${String(rootDb.superAdmins.length + 1).padStart(2, '0')}`,
        name: name.trim(),
        email: cleanEmail,
        phone: phoneCheck.formatted,
        role: 'SUPER_ADMIN',
        passwordHash: hashPassword(password.trim()),
        status: 'ACTIVE',
        dietaryPreference: 'VEG',
        roomOrHostel: 'Platform Owner',
        monthlyBaseFee: 0,
        carryForwardCredit: 0,
        joinedAt: new Date().toISOString(),
      };
      rootDb.superAdmins.push(owner);
      return { owner: toPublicUser(owner, 'PLATFORM', 'Annix Platform') };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.patch('/api/super-admin/owners/:id', requireAuth, requirePlatformSuperAdmin, async (req: AuthenticatedRequest, res) => {
    const targetId = req.params.id;
    const { status } = req.body ?? {};
    if (status !== 'ACTIVE' && status !== 'ARCHIVED') {
      res.status(400).json({ error: 'status must be ACTIVE or ARCHIVED.' });
      return;
    }
    const result = await updateDb((rootDb) => {
      if (targetId === req.auth!.userId && status === 'ARCHIVED') {
        return { error: 'You cannot archive your own active Super Admin account.', status: 400 as const };
      }
      const owner = rootDb.superAdmins.find((u) => u.id === targetId);
      if (!owner) return { error: 'Owner account not found.', status: 404 as const };
      owner.status = status;
      owner.archivedAt = status === 'ARCHIVED' ? new Date().toISOString() : undefined;
      return { owner: toPublicUser(owner, 'PLATFORM', 'Annix Platform') };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/super-admin/inquiries/:id', requireAuth, requirePlatformSuperAdmin, async (req, res) => {
    const removed = await updateDb((rootDb) => {
      const idx = rootDb.contactInquiries.findIndex((i) => i.id === req.params.id);
      if (idx === -1) return false;
      rootDb.contactInquiries.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Mess Config & 30-Member Free Tier / Multi-Plan Real Subscriptions
  // ---------------------------------------------------------------------------
  app.get('/api/mess/config', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json({
      messConfig: toPublicMessConfig(db.messConfig),
      seatStats: getSeatStats(db),
    });
  });

  app.patch('/api/mess/config', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const { name, rebateRules, mealCutoff, whatsappSettings, emailSettings, automation } = req.body ?? {};
      const updated = await updateMessDb(req, (db) => {
        if (isNonEmptyString(name, 100)) {
          db.messConfig.name = name.trim();
        }
        if (rebateRules && typeof rebateRules === 'object') {
          const r = rebateRules as Record<string, unknown>;
          if (typeof r.enabled === 'boolean') {
            db.messConfig.rebateRules.enabled = r.enabled;
          }
          if (typeof r.minContinuousAbsentDays === 'number' && r.minContinuousAbsentDays >= 1 && r.minContinuousAbsentDays <= 30) {
            db.messConfig.rebateRules.minContinuousAbsentDays = Math.floor(r.minContinuousAbsentDays);
          }
          if (typeof r.rebatePerDay === 'number' && r.rebatePerDay >= 0 && r.rebatePerDay <= 2000) {
            db.messConfig.rebateRules.rebatePerDay = Math.round(r.rebatePerDay);
          }
          if (r.rebateMode === 'FIXED_PER_DAY' || r.rebateMode === 'PERCENT_OF_DAILY_RATE') {
            db.messConfig.rebateRules.rebateMode = r.rebateMode;
          }
          if (typeof r.rebatePercent === 'number' && r.rebatePercent >= 0 && r.rebatePercent <= 100) {
            db.messConfig.rebateRules.rebatePercent = Math.round(r.rebatePercent);
          }
          if (r.streakCountMode === 'ALL_STREAK_DAYS' || r.streakCountMode === 'DAYS_AFTER_THRESHOLD') {
            db.messConfig.rebateRules.streakCountMode = r.streakCountMode;
          }
          if (typeof r.defaultMonthlyBaseFee === 'number' && r.defaultMonthlyBaseFee >= 0 && r.defaultMonthlyBaseFee <= 50000) {
            db.messConfig.rebateRules.defaultMonthlyBaseFee = Math.round(r.defaultMonthlyBaseFee);
          }
          if (typeof r.lunchOnlyMonthlyBaseFee === 'number' && r.lunchOnlyMonthlyBaseFee >= 0 && r.lunchOnlyMonthlyBaseFee <= 50000) {
            db.messConfig.rebateRules.lunchOnlyMonthlyBaseFee = Math.round(r.lunchOnlyMonthlyBaseFee);
          }
          if (typeof r.dinnerOnlyMonthlyBaseFee === 'number' && r.dinnerOnlyMonthlyBaseFee >= 0 && r.dinnerOnlyMonthlyBaseFee <= 50000) {
            db.messConfig.rebateRules.dinnerOnlyMonthlyBaseFee = Math.round(r.dinnerOnlyMonthlyBaseFee);
          }
          if (r.billingModel === 'POSTPAID' || r.billingModel === 'PREPAID') {
            db.messConfig.rebateRules.billingModel = r.billingModel;
          }
          recalculateInvoicesForMonth(db, getCurrentMonthIST());
        }
        if (mealCutoff && typeof mealCutoff === 'object') {
          const c = mealCutoff as Record<string, unknown>;
          if (isValidTimeHHMM(c.lunchCutoffTime)) db.messConfig.mealCutoff.lunchCutoffTime = c.lunchCutoffTime.trim();
          if (isValidTimeHHMM(c.dinnerCutoffTime)) db.messConfig.mealCutoff.dinnerCutoffTime = c.dinnerCutoffTime.trim();
          if (typeof c.lunchServingWindow === 'string' && c.lunchServingWindow.trim()) {
            db.messConfig.mealCutoff.lunchServingWindow = c.lunchServingWindow.trim().slice(0, 60);
          }
          if (typeof c.dinnerServingWindow === 'string' && c.dinnerServingWindow.trim()) {
            db.messConfig.mealCutoff.dinnerServingWindow = c.dinnerServingWindow.trim().slice(0, 60);
          }
          if (typeof c.guestPlateRateInr === 'number' && c.guestPlateRateInr >= 10 && c.guestPlateRateInr <= 2000) {
            db.messConfig.mealCutoff.guestPlateRateInr = Math.round(c.guestPlateRateInr);
          }
        }
        if (whatsappSettings && typeof whatsappSettings === 'object') {
          const w = whatsappSettings as Record<string, unknown>;
          if (typeof w.enabled === 'boolean') db.messConfig.whatsappSettings.enabled = w.enabled;
          if (typeof w.notifyMealOff === 'boolean') db.messConfig.whatsappSettings.notifyMealOff = w.notifyMealOff;
          if (typeof w.notifyFeeDue === 'boolean') db.messConfig.whatsappSettings.notifyFeeDue = w.notifyFeeDue;
          if (typeof w.notifyRebate === 'boolean') db.messConfig.whatsappSettings.notifyRebate = w.notifyRebate;
        }
        if (emailSettings && typeof emailSettings === 'object') {
          if (!db.messConfig.emailSettings) {
            db.messConfig.emailSettings = {
              enabled: true,
              notifyMemberWelcome: true,
              notifyFeeDue: true,
              notifyMealOff: false,
              replyToEmail: '',
            };
          }
          const es = emailSettings as Record<string, unknown>;
          if (typeof es.enabled === 'boolean') db.messConfig.emailSettings.enabled = es.enabled;
          if (typeof es.notifyMemberWelcome === 'boolean') {
            db.messConfig.emailSettings.notifyMemberWelcome = es.notifyMemberWelcome;
          }
          if (typeof es.notifyFeeDue === 'boolean') db.messConfig.emailSettings.notifyFeeDue = es.notifyFeeDue;
          if (typeof es.notifyMealOff === 'boolean') db.messConfig.emailSettings.notifyMealOff = es.notifyMealOff;
          if (typeof es.replyToEmail === 'string') {
            const cleanedReply = sanitizeEmail(es.replyToEmail);
            if (!cleanedReply) {
              db.messConfig.emailSettings.replyToEmail = '';
            } else if (isValidEmail(cleanedReply)) {
              db.messConfig.emailSettings.replyToEmail = cleanedReply.slice(0, 120);
            }
          }
        }
        if (automation && typeof automation === 'object') {
          const a = automation as Record<string, unknown>;
          if (!db.messConfig.automation) {
            db.messConfig.automation = {
              autoEodEnabled: true,
              autoRotateDailyQr: true,
              autoCheckoutHours: 3,
              autoLowStockAlert: true,
              autoMonthlyInvoiceRollover: true,
            };
          }
          if (typeof a.autoEodEnabled === 'boolean') db.messConfig.automation.autoEodEnabled = a.autoEodEnabled;
          if (typeof a.autoRotateDailyQr === 'boolean') db.messConfig.automation.autoRotateDailyQr = a.autoRotateDailyQr;
          if (typeof a.autoCheckoutHours === 'number' && a.autoCheckoutHours >= 0 && a.autoCheckoutHours <= 12) {
            db.messConfig.automation.autoCheckoutHours = Math.round(a.autoCheckoutHours);
          }
          if (typeof a.autoLowStockAlert === 'boolean') db.messConfig.automation.autoLowStockAlert = a.autoLowStockAlert;
          if (typeof a.autoMonthlyInvoiceRollover === 'boolean') {
            db.messConfig.automation.autoMonthlyInvoiceRollover = a.autoMonthlyInvoiceRollover;
          }
          if (typeof a.autoAiMenuEnabled === 'boolean') {
            db.messConfig.automation.autoAiMenuEnabled = a.autoAiMenuEnabled;
          }
          if (typeof a.autoAiOpsGuardEnabled === 'boolean') {
            db.messConfig.automation.autoAiOpsGuardEnabled = a.autoAiOpsGuardEnabled;
          }
        }
        return {
          messConfig: toPublicMessConfig(db.messConfig),
          seatStats: getSeatStats(db),
        };
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
    }
  });

  app.post('/api/mess/automation/run', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    try {
      const payload = await updateMessDb(req, (db) => {
        const summary = runScheduledMessAutomation(db, true);
        return {
          summary,
          messConfig: toPublicMessConfig(db.messConfig),
        };
      });
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Automation run failed.' });
    }
  });

  const executeAiAutomationsCycle = async (opts: {
    mode: 'menu' | 'ops' | 'all';
    force: boolean;
    actorName: string;
    messId?: string;
  }) => {
    const rootSnapshot = await readDb();
    const snapshot = resolveMessWorkspace(rootSnapshot, opts.messId);
    const today = getTodayIST();
    const tomorrow = addDays(today, 1);
    const autoCfg = snapshot.messConfig.automation;

    const wantMenu =
      opts.mode === 'menu' ||
      (opts.mode === 'all' && (opts.force || Boolean(autoCfg?.autoAiMenuEnabled)));
    const wantOps =
      opts.mode === 'ops' ||
      (opts.mode === 'all' && (opts.force || Boolean(autoCfg?.autoAiOpsGuardEnabled)));

    let menuResult: AutoAiMenuResult | null = null;
    let opsResult: AutoAiOpsGuardResult | null = null;

    const tomorrowSlot = snapshot.mealSchedules[tomorrow];
    const tomorrowEmpty =
      !tomorrowSlot ||
      (tomorrowSlot.lunch.items.length === 0 && tomorrowSlot.dinner.items.length === 0);

    if (wantMenu && (opts.force || (autoCfg?.lastAiMenuDate !== tomorrow && tomorrowEmpty))) {
      menuResult = await generateAutonomousTomorrowMenu(snapshot, tomorrow);
    }

    if (wantOps && (opts.force || autoCfg?.lastAiOpsDate !== today)) {
      opsResult = await generateAutonomousOpsGuardBriefing(snapshot, today);
    }

    const updated = await updateDb((rootDb) => {
      const db = resolveMessWorkspace(rootDb, opts.messId);
      if (!db.messConfig.automation) {
        db.messConfig.automation = {
          autoEodEnabled: true,
          autoRotateDailyQr: true,
          autoCheckoutHours: 3,
          autoLowStockAlert: true,
          autoMonthlyInvoiceRollover: true,
          autoAiMenuEnabled: true,
          autoAiOpsGuardEnabled: true,
        };
      }
      const nowIso = new Date().toISOString();
      const parts: string[] = [];

      if (menuResult) {
        const sched = getOrCreateMealSchedule(db, menuResult.targetDate);
        const menuActorTag =
          menuResult.engine === 'GEMINI'
            ? `Gemini Menu AI (${opts.actorName})`
            : `Smart Menu Engine (${opts.actorName})`;
        if (opts.force || sched.lunch.items.length === 0) {
          sched.lunch.items = menuResult.lunchItems;
          sched.lunch.note = menuResult.dietaryNote;
          sched.lunch.updatedAt = nowIso;
          sched.lunch.updatedBy = menuActorTag;
        }
        if (opts.force || sched.dinner.items.length === 0) {
          sched.dinner.items = menuResult.dinnerItems;
          sched.dinner.note = menuResult.dietaryNote;
          sched.dinner.updatedAt = nowIso;
          sched.dinner.updatedBy = menuActorTag;
        }
        sched.updatedAt = nowIso;
        db.messConfig.automation.lastAiMenuDate = menuResult.targetDate;
        db.messConfig.automation.lastAiMenuSummary = `${menuResult.targetDate}: Lunch (${menuResult.lunchItems.length} items) · Dinner (${menuResult.dinnerItems.length} items) — ${menuResult.rationale}`;
        parts.push(
          `Tomorrow menu (${menuResult.targetDate}) auto-filled (${menuResult.lunchItems.length} lunch, ${menuResult.dinnerItems.length} dinner)`
        );
      }

      if (opsResult) {
        const noteTitle = `AI Ops & Waste Guard (${opsResult.date})`;
        const noteBody = [
          `Predicted Plates: Lunch ${opsResult.predictedLunchPlates} · Dinner ${opsResult.predictedDinnerPlates}.`,
          opsResult.wasteSavingsNote ? `Waste Savings: ${opsResult.wasteSavingsNote}` : '',
          opsResult.expenseWatchAlert ? `Cost Watch: ${opsResult.expenseWatchAlert}` : '',
          opsResult.chefActionItems.length > 0
            ? `Actions: ${opsResult.chefActionItems.join(' | ')}`
            : '',
          opsResult.briefingSummary,
        ]
          .filter(Boolean)
          .join('\n');

        const existingNote = db.adminNotes.find((n) => n.title === noteTitle);
        if (existingNote) {
          existingNote.content = noteBody;
          existingNote.updatedAt = nowIso;
          existingNote.pinned = true;
        } else {
          db.adminNotes.unshift({
            id: `note_${crypto.randomBytes(6).toString('hex')}`,
            title: noteTitle,
            content: noteBody,
            category: 'KITCHEN',
            pinned: true,
            date: opsResult.date,
            createdAt: nowIso,
            updatedAt: nowIso,
            createdBy: opsResult.engine === 'GEMINI' ? 'Gemini Ops Guard AI' : 'Built-In Ops Guard',
          });
        }
        db.messConfig.automation.lastAiOpsDate = opsResult.date;
        db.messConfig.automation.lastAiOpsSummary = `${opsResult.date}: Est. L ${opsResult.predictedLunchPlates} / D ${opsResult.predictedDinnerPlates} plates — ${opsResult.briefingSummary}`;
        parts.push(
          `Ops Guard updated pinned briefing (Est. L ${opsResult.predictedLunchPlates} / D ${opsResult.predictedDinnerPlates} plates)`
        );
      }

      const aiSummary = {
        ranAt: nowIso,
        menuAutoFilledDate: menuResult?.targetDate,
        menuLunchCount: menuResult?.lunchItems.length,
        menuDinnerCount: menuResult?.dinnerItems.length,
        opsGuardNoteTitle: opsResult ? `AI Ops & Waste Guard (${opsResult.date})` : undefined,
        predictedLunchPlates: opsResult?.predictedLunchPlates,
        predictedDinnerPlates: opsResult?.predictedDinnerPlates,
        opsAlertsCount: opsResult?.chefActionItems.length,
        summaryText:
          parts.length > 0
            ? parts.join(' · ')
            : 'AI schedules already up-to-date for today and tomorrow.',
      };
      db.messConfig.automation.lastAiRunSummary = aiSummary;

      return {
        aiSummary,
        menuResult,
        opsResult,
        messConfig: toPublicMessConfig(db.messConfig),
      };
    });

    return updated;
  };

  app.post('/api/mess/automation/run-ai', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    try {
      const rootDb = await readDb();
      const targetMessId = resolveRequestedMessId(req, rootDb);
      const ws = resolveMessWorkspace(rootDb, targetMessId);
      const gate = enforcePlanFeature(ws, 'AUTONOMOUS_AI');
      if (gate) {
        res.status(gate.status).json(gate.body);
        return;
      }
      const modeRaw = req.body?.mode;
      const mode: 'menu' | 'ops' | 'all' =
        modeRaw === 'menu' || modeRaw === 'ops' ? modeRaw : 'all';
      const force = req.body?.force !== false;
      const actor = resolveActorName(rootDb, ws, req.auth);
      const result = await executeAiAutomationsCycle({
        mode,
        force,
        actorName: actor,
        messId: targetMessId,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI Automation failed.' });
    }
  });

  // Admin Messaging Mobile Number Verification (Gateway OTP OR Built-in Admin Password Confirmation)
  app.post('/api/mess/messaging-phone/request-otp', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'WHATSAPP_ALERTS');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const phoneCheck = normalizeAndValidateMobile(rawPhone, true);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error || 'Enter a valid 10-digit Indian mobile number (e.g., +91 98765 43210).' });
      return;
    }
    const normalizedPhone = phoneCheck.e164;
    const otpCode = String(crypto.randomInt(100000, 999999));
    const otpHash = crypto.createHash('sha256').update(`${normalizedPhone}:${otpCode}`).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const messName = await updateMessDb(req, (state) => {
      state.messConfig.pendingPhoneOtp = {
        phone: normalizedPhone,
        otpHash,
        expiresAt,
        attempts: 0,
      };
      return state.messConfig.name;
    });

    const delivery = await sendPhoneOtpViaGateway({
      recipientPhone: normalizedPhone,
      otpCode,
      messName,
      fallbackAdminEmail: req.auth?.email,
    });

    if (!delivery.deliveredViaGateway) {
      if (delivery.channel === 'NONE') {
        const adminUser = preDb.users.find((u) => u.id === req.auth!.userId);
        const hasLocalPassword = Boolean(adminUser?.passwordHash);
        res.json({
          ok: true,
          phone: normalizedPhone,
          expiresInSeconds: 600,
          deliveredViaGateway: false,
          requiresPasswordConfirm: true,
          requiresEmailConfirm: !hasLocalPassword,
          channel: 'ADMIN_PASSWORD',
          detail: hasLocalPassword
            ? 'Zero-API mode active: enter your Mess Admin account password to verify and bind this official messaging number.'
            : `Zero-API mode active: confirm your Mess Admin email (${req.auth!.email}) to verify and bind this official messaging number.`,
        });
        return;
      }

      await updateMessDb(req, (state) => {
        state.messConfig.pendingPhoneOtp = undefined;
      });
      res.status(502).json({
        error: delivery.detail,
        channel: delivery.channel,
        deliveredViaGateway: false,
      });
      return;
    }

    res.json({
      ok: true,
      phone: normalizedPhone,
      expiresInSeconds: 600,
      deliveredViaGateway: true,
      requiresPasswordConfirm: false,
      channel: delivery.channel,
      detail: delivery.detail,
    });
  });

  app.post('/api/mess/messaging-phone/verify-otp', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'WHATSAPP_ALERTS');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    const adminPassword = typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';
    const confirmEmail = typeof req.body?.confirmEmail === 'string' ? sanitizeEmail(req.body.confirmEmail) : '';
    const phoneCheck = normalizeAndValidateMobile(rawPhone, true);
    const digits = rawPhone.replace(/[^\d]/g, '');
    const normalizedPhone = phoneCheck.valid ? phoneCheck.e164 : (digits.length === 10 ? `+91${digits}` : `+${digits}`);

    const isPasswordMode = Boolean(adminPassword || confirmEmail);
    if (!isPasswordMode && !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Enter the 6-digit OTP code or confirm your Admin password.' });
      return;
    }

    const result = await updateMessDb(req, (state) => {
      const pending = state.messConfig.pendingPhoneOtp;
      if (!pending || pending.phone !== normalizedPhone) {
        return { error: 'No pending verification found for this mobile number. Start verification again.', status: 400 as const };
      }
      if (new Date(pending.expiresAt).getTime() < Date.now()) {
        state.messConfig.pendingPhoneOtp = undefined;
        return { error: 'Verification request expired. Please start again.', status: 400 as const };
      }
      if (pending.attempts >= 5) {
        state.messConfig.pendingPhoneOtp = undefined;
        return { error: 'Too many invalid attempts. Please restart verification.', status: 429 as const };
      }

      if (isPasswordMode) {
        const adminUser = state.users.find((u) => u.id === req.auth!.userId);
        if (!adminUser) {
          return { error: 'Admin account not found.', status: 404 as const };
        }
        if (adminUser.passwordHash) {
          if (!adminPassword || !verifyPassword(adminPassword, adminUser.passwordHash)) {
            pending.attempts += 1;
            return { error: `Incorrect Admin password (${5 - pending.attempts} attempts left).`, status: 401 as const };
          }
        } else if (!confirmEmail || confirmEmail !== adminUser.email.toLowerCase()) {
          pending.attempts += 1;
          return { error: `Confirmed email does not match your Admin account (${5 - pending.attempts} attempts left).`, status: 401 as const };
        }
      } else {
        const expectedHash = crypto.createHash('sha256').update(`${normalizedPhone}:${otp}`).digest('hex');
        if (expectedHash !== pending.otpHash) {
          pending.attempts += 1;
          return { error: `Invalid OTP code (${5 - pending.attempts} attempts left).`, status: 400 as const };
        }
      }

      const verifiedAt = new Date().toISOString();
      state.messConfig.whatsappSettings.senderPhone = normalizedPhone;
      state.messConfig.whatsappSettings.senderPhoneVerified = true;
      state.messConfig.whatsappSettings.senderPhoneVerifiedAt = verifiedAt;
      state.messConfig.pendingPhoneOtp = undefined;
      return { messConfig: toPublicMessConfig(state.messConfig) };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get('/api/subscription', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const billingUpi =
      process.env.MESSMATE_BILLING_UPI?.trim() || db.messConfig.paymentQr.upiId.trim() || '';
    res.json({
      messConfig: toPublicMessConfig(db.messConfig),
      seatStats: getSeatStats(db),
      plans: getSubscriptionPlansCatalog(db.messConfig),
      orders: [...db.subscriptionOrders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      razorpayConfigured: isRazorpayConfigured(),
      razorpayMode: getRazorpayKeyMode(),
      billingUpiId: billingUpi,
    });
  });

  app.get('/api/subscription/upi-qr', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const planId = req.query.planId === 'ENTERPRISE' ? 'ENTERPRISE' : 'PRO';
    const billingCycle: SubscriptionBillingCycle = req.query.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
    const db = await readMessDb(req);
    const pricing = computeSubscriptionPricing(db.messConfig, planId, billingCycle);
    const billingUpi = process.env.MESSMATE_BILLING_UPI?.trim() || db.messConfig.paymentQr.upiId.trim();
    if (!billingUpi) {
      res.status(400).json({
        error: 'No Billing UPI ID is configured. Set your Mess UPI VPA in Settings or MESSMATE_BILLING_UPI on the server.',
      });
      return;
    }
    const upiUri = buildUpiUri({
      upiId: billingUpi,
      payeeName: 'Annix Billing',
      amount: pricing.totalAmountInr,
      note: `Annix ${pricing.plan.name} ${billingCycle}`,
    });
    const qrDataUrl = await generateQrDataUrl(upiUri);
    res.json({
      upiId: billingUpi,
      upiUri,
      qrDataUrl,
      pricing,
    });
  });

  app.post('/api/subscription/create-order', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const planId: 'PRO' | 'ENTERPRISE' = req.body?.planId === 'ENTERPRISE' ? 'ENTERPRISE' : 'PRO';
      const billingCycle: SubscriptionBillingCycle = req.body?.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
      const db = await readMessDb(req);
      if (!isRazorpayConfigured()) {
        res.status(503).json({
          configured: false,
          error:
            'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured in server environment configuration. You can submit a UPI / Bank Transfer UTR order below.',
        });
        return;
      }
      const pricing = computeSubscriptionPricing(db.messConfig, planId, billingCycle);
      const order = await createRazorpayOrder({
        amountInr: pricing.totalAmountInr,
        receipt: `sub_${planId}_${Date.now()}`,
        notes: {
          purpose: 'PRO_UPGRADE',
          planId,
          billingCycle,
          adminId: req.auth!.userId,
          messId: db.messConfig.id,
        },
      });
      res.json({ order, messName: db.messConfig.name, pricing });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not create Razorpay order.' });
    }
  });

  app.post('/api/subscription/verify', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planId, billingCycle } = req.body ?? {};
      if (!isNonEmptyString(razorpay_order_id) || !isNonEmptyString(razorpay_payment_id) || !isNonEmptyString(razorpay_signature)) {
        res.status(400).json({ error: 'Razorpay order ID, payment ID, and signature are required.' });
        return;
      }
      if (!isRazorpayConfigured()) {
        res.status(503).json({ error: 'Razorpay credentials are not configured on the server.' });
        return;
      }

      const targetPlan: 'PRO' | 'ENTERPRISE' = planId === 'ENTERPRISE' ? 'ENTERPRISE' : 'PRO';
      const targetCycle: SubscriptionBillingCycle = billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';

      const captured = await verifyAndFetchRazorpayCapture({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
        expectedPurpose: 'PRO_UPGRADE',
        expectedPlanId: targetPlan,
        expectedBillingCycle: targetCycle,
      });

      const result = await updateMessDb(req, (db, rootDb) => {
        const actorName = resolveActorName(rootDb, db, req.auth);
        const pricing = computeSubscriptionPricing(db.messConfig, targetPlan, targetCycle);
        if (captured.amountInr < pricing.totalAmountInr) {
          return {
            error: `Captured amount INR ${captured.amountInr} is less than plan total INR ${pricing.totalAmountInr}.`,
            status: 400 as const,
          };
        }

        const now = new Date();
        const validFrom = now.toISOString();
        const validUntil = new Date(now.getTime() + pricing.durationDays * 86400_000).toISOString();

        db.messConfig.subscriptionTier = 'PRO';
        db.messConfig.subscriptionPlanId = targetPlan;
        db.messConfig.subscriptionBillingCycle = targetCycle;
        db.messConfig.subscriptionPaidAt = validFrom;
        db.messConfig.subscriptionExpiresAt = validUntil;
        db.messConfig.razorpaySubscriptionPaymentId = razorpay_payment_id;

        const existingOrder = db.subscriptionOrders.find((o) => o.razorpayPaymentId === razorpay_payment_id);
        if (!existingOrder) {
          db.subscriptionOrders.unshift({
            id: `sub_${crypto.randomUUID()}`,
            planId: targetPlan,
            planName: pricing.plan.name,
            billingCycle: targetCycle,
            baseAmountInr: pricing.baseAmountInr,
            gstAmountInr: pricing.gstAmountInr,
            totalAmountInr: pricing.totalAmountInr,
            method: 'RAZORPAY',
            status: 'ACTIVE',
            razorpayOrderId: razorpay_order_id,
            razorpayPaymentId: razorpay_payment_id,
            receiptNumber: `SUB-${getTodayIST().replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
            validFrom,
            validUntil,
            createdAt: validFrom,
            verifiedAt: validFrom,
            purchasedBy: actorName,
          });
        }

        return {
          messConfig: toPublicMessConfig(db.messConfig),
          seatStats: getSeatStats(db),
          orders: db.subscriptionOrders,
        };
      });
      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Verification failed.' });
    }
  });

  app.post('/api/subscription/upi-order', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const { planId, billingCycle, utrOrRef, proofImageBase64 } = req.body ?? {};
      if (!isNonEmptyString(utrOrRef, 80) || utrOrRef.trim().length < 6) {
        res.status(400).json({ error: 'Valid UTR / bank transaction reference (min 6 characters) is required.' });
        return;
      }
      const cleanUtr = utrOrRef.trim();
      const targetPlan: 'PRO' | 'ENTERPRISE' = planId === 'ENTERPRISE' ? 'ENTERPRISE' : 'PRO';
      const targetCycle: SubscriptionBillingCycle = billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';

      const preCheck = await readMessDb(req);
      if (
        preCheck.subscriptionOrders.some(
          (o) => o.status !== 'REJECTED' && o.utrOrRef?.trim().toLowerCase() === cleanUtr.toLowerCase()
        )
      ) {
        res.status(409).json({ error: 'This UTR / bank transaction reference has already been submitted.' });
        return;
      }

      let proofImageUrl: string | undefined;
      if (isNonEmptyString(proofImageBase64, 8_000_000)) {
        const saved = await saveImageAsset(proofImageBase64, 'subscription_proof');
        proofImageUrl = saved.url;
      }

      const result = await updateMessDb(req, (db, rootDb) => {
        if (
          db.subscriptionOrders.some(
            (o) => o.status !== 'REJECTED' && o.utrOrRef?.trim().toLowerCase() === cleanUtr.toLowerCase()
          )
        ) {
          return { error: 'Duplicate UTR reference detected.', status: 409 as const };
        }
        const actorName = resolveActorName(rootDb, db, req.auth);
        const pricing = computeSubscriptionPricing(db.messConfig, targetPlan, targetCycle);
        const now = new Date();
        const validFrom = now.toISOString();
        const validUntil = new Date(now.getTime() + pricing.durationDays * 86400_000).toISOString();
        const order = {
          id: `sub_${crypto.randomUUID()}`,
          planId: targetPlan,
          planName: pricing.plan.name,
          billingCycle: targetCycle,
          baseAmountInr: pricing.baseAmountInr,
          gstAmountInr: pricing.gstAmountInr,
          totalAmountInr: pricing.totalAmountInr,
          method: 'UPI_TRANSFER' as const,
          status: 'PENDING_VERIFICATION' as const,
          utrOrRef: cleanUtr,
          proofImageUrl,
          receiptNumber: `SUB-${getTodayIST().replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          validFrom,
          validUntil,
          createdAt: validFrom,
          purchasedBy: actorName,
        };
        db.subscriptionOrders.unshift(order);
        return {
          order,
          orders: db.subscriptionOrders,
        };
      });
      if ('error' in result) {
        res.status(result.status ?? 409).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to log UPI subscription order.' });
    }
  });

  app.patch('/api/subscription/orders/:id/verify', requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
    const action = req.body?.action;
    if (action !== 'APPROVE' && action !== 'REJECT') {
      res.status(400).json({ error: 'action must be APPROVE or REJECT.' });
      return;
    }

    const requestedMessId =
      req.auth?.role === 'SUPER_ADMIN'
        ? (typeof req.body?.messId === 'string' && req.body.messId.trim()) ||
          (typeof req.query.messId === 'string' && req.query.messId.trim()) ||
          (typeof req.headers['x-mess-id'] === 'string' && req.headers['x-mess-id'].trim()) ||
          ''
        : '';

    const result = await updateDb((rootDb) => {
      const db =
        req.auth?.role === 'SUPER_ADMIN'
          ? resolveMessWorkspaceStrict(rootDb, requestedMessId)
          : resolveMessWorkspace(rootDb, resolveRequestedMessId(req, rootDb));
      if (!db) {
        return { error: 'Target mess workspace not found.', status: 404 as const };
      }
      const order = db.subscriptionOrders.find((o) => o.id === req.params.id);
      if (!order) {
        return { error: 'Subscription order not found.', status: 404 as const };
      }
      if (order.status !== 'PENDING_VERIFICATION') {
        return { error: 'Only pending UPI orders can be verified or rejected.', status: 400 as const };
      }

      const now = new Date();
      const nowIso = now.toISOString();
      if (action === 'APPROVE') {
        const pricing = computeSubscriptionPricing(db.messConfig, order.planId, order.billingCycle);
        const validUntil = new Date(now.getTime() + pricing.durationDays * 86400_000).toISOString();
        order.status = 'ACTIVE';
        order.verifiedAt = nowIso;
        order.validFrom = nowIso;
        order.validUntil = validUntil;

        db.messConfig.subscriptionTier = 'PRO';
        db.messConfig.subscriptionPlanId = order.planId;
        db.messConfig.subscriptionBillingCycle = order.billingCycle;
        db.messConfig.subscriptionPaidAt = nowIso;
        db.messConfig.subscriptionExpiresAt = validUntil;
      } else {
        order.status = 'REJECTED';
        order.verifiedAt = nowIso;
      }

      return {
        order,
        orders: db.subscriptionOrders,
        messConfig: toPublicMessConfig(db.messConfig),
        seatStats: getSeatStats(db),
      };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get('/api/subscription/orders/:id/invoice-qr', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const order = db.subscriptionOrders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Subscription order not found.' });
      return;
    }
    const qrPayload = createSubscriptionInvoiceQrPayload({
      id: order.id,
      receiptNumber: order.receiptNumber,
      planId: order.planId,
      billingCycle: order.billingCycle,
      totalAmountInr: order.totalAmountInr,
      status: order.status,
    });
    const qrDataUrl = await generateQrDataUrl(qrPayload);
    res.json({
      qrPayload,
      qrDataUrl,
      receiptNumber: order.receiptNumber,
    });
  });

  // ---------------------------------------------------------------------------
  // Members & Staff Management (Enforces 30-Member Free Tier)
  // ---------------------------------------------------------------------------
  app.get('/api/members', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const list = db.users
      .filter((u) => u.role !== 'ADMIN')
      .map((u) => toPublicUser(u, db.messConfig.id, db.messConfig.name))
      .sort((a, b) => a.name.localeCompare(b.name));
    const removedMembers = [...(db.removedMembers ?? [])].sort((a, b) =>
      b.removedAt.localeCompare(a.removedAt)
    );
    res.json({
      members: list,
      removedMembers,
      seatStats: getSeatStats(db),
    });
  });

  app.post('/api/members', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const {
        name,
        email,
        phone,
        password,
        role,
        dietaryPreference,
        mealPlanType,
        roomOrHostel,
        monthlyBaseFee,
        sendWelcomeEmail,
        transferOtp,
        resendOtp,
      } = req.body ?? {};
      if (!isNonEmptyString(name, 80) || !isNonEmptyString(email, 120) || !isNonEmptyString(password, 120)) {
        res.status(400).json({ error: 'Name, email, and initial password are required.' });
        return;
      }
      if (password.trim().length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const cleanEmail = sanitizeEmail(email);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const phoneCheck = normalizeAndValidateMobile(typeof phone === 'string' ? phone : '', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number (e.g., +91 98765 43210).' });
        return;
      }
      const cleanTransferOtp = typeof transferOtp === 'string' ? transferOtp.trim() : '';
      const forceResendOtp = resendOtp === true;
      if (cleanTransferOtp && !forceResendOtp && !/^\d{6}$/.test(cleanTransferOtp)) {
        res.status(400).json({ error: 'Enter the 6-digit email verification OTP.' });
        return;
      }

      const targetRole: UserRole = role === 'STAFF' ? 'STAFF' : 'MEMBER';
      const validDiet: DietaryPreference =
        dietaryPreference === 'NON_VEG' || dietaryPreference === 'JAIN' ? dietaryPreference : 'VEG';
      const validMealPlan: MealPlanType =
        mealPlanType === 'LUNCH_ONLY' || mealPlanType === 'DINNER_ONLY' ? mealPlanType : 'FULL_TIME';

      const result = await updateMessDb(req, (db, rootDb) => {
        if (rootDb.superAdmins.some((u) => u.email === cleanEmail)) {
          return {
            error: 'This email belongs to a Platform Owner account and cannot be registered as a member.',
            status: 409 as const,
          };
        }

        const existingInCurrent = db.users.find((u) => u.email === cleanEmail);
        if (existingInCurrent) {
          if (existingInCurrent.role === 'ADMIN') {
            return { error: 'This email belongs to a Mess Admin of this workspace.', status: 409 as const };
          }
          if (existingInCurrent.status === 'ACTIVE') {
            return { error: 'A member or staff account with this email is already active in this mess.', status: 409 as const };
          }
          return {
            error: `This email already has a ${existingInCurrent.status.toLowerCase()} record in this mess (${existingInCurrent.memberCode}).`,
            status: 409 as const,
          };
        }

        if (targetRole === 'STAFF') {
          const activeStaffCount = db.users.filter((u) => u.role === 'STAFF' && u.status === 'ACTIVE').length;
          if (activeStaffCount >= 2 && !hasPlanFeature(db.messConfig, 'UNLIMITED_STAFF')) {
            return {
              error:
                'Community Starter allows up to 2 active staff accounts. Upgrade to Annix Pro (₹99/month) for unlimited staff logins.',
              code: 'PLAN_UPGRADE_REQUIRED',
              requiredPlan: 'PRO' as const,
              status: 402 as const,
            };
          }
        }
        if (targetRole === 'MEMBER') {
          const seatCheck = canActivateMember(db);
          if (!seatCheck.allowed) {
            return {
              error: `Starter plan seat cap reached (${seatCheck.seatStats.activeCount}/${seatCheck.seatStats.freeSeatLimit} active members). Upgrade to Annix Pro (₹99/mo) or archive an inactive member first.`,
              code: 'SEAT_LIMIT_REACHED',
              requiredPlan: 'PRO' as const,
              seatStats: seatCheck.seatStats,
              status: 403 as const,
            };
          }
        }

        const otherTarget = findOtherMessTransferTarget(rootDb, db.messConfig.id, cleanEmail);
        if (otherTarget && otherTarget.blockedAdmin) {
          return {
            error: `This email belongs to an active Mess Admin of "${otherTarget.messName}" and cannot be transferred as a member.`,
            status: 409 as const,
          };
        }

        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        let transferredFromMessName: string | undefined;

        if (otherTarget && !otherTarget.blockedAdmin) {
          const list = (db.messConfig.pendingMemberTransferOtps ?? []).filter(
            (item) => new Date(item.expiresAt).getTime() > nowMs
          );

          if (!cleanTransferOtp || forceResendOtp) {
            const otpCode = String(crypto.randomInt(100000, 999999));
            const otpHash = crypto
              .createHash('sha256')
              .update(`${getJwtSecret()}:${db.messConfig.id}:${cleanEmail}:${otpCode}`)
              .digest('hex');
            const otpId = `motp_${crypto.randomUUID()}`;
            const filtered = list.filter((item) => item.email !== cleanEmail);
            filtered.unshift({
              id: otpId,
              email: cleanEmail,
              sourceMessId: otherTarget.workspace.messConfig.id,
              sourceMessName: otherTarget.workspace.messConfig.name,
              sourceUserId: otherTarget.user.id,
              otpHash,
              expiresAt: new Date(nowMs + 10 * 60_000).toISOString(),
              attempts: 0,
              createdAt: now,
            });
            db.messConfig.pendingMemberTransferOtps = filtered.slice(0, 50);

            return {
              kind: 'SEND_TRANSFER_OTP' as const,
              otpId,
              otpCode,
              email: cleanEmail,
              memberName: name.trim(),
              sourceMessName: otherTarget.workspace.messConfig.name,
              sourceMessId: otherTarget.workspace.messConfig.id,
              sourceStatus: otherTarget.user.status,
              targetMessId: db.messConfig.id,
              targetMessName: db.messConfig.name,
              replyTo: db.messConfig.emailSettings?.replyToEmail || undefined,
            };
          }

          // Verify the 6-digit OTP before resigning previous mess & creating new member
          const pendingIdx = list.findIndex((item) => item.email === cleanEmail);
          if (pendingIdx === -1) {
            db.messConfig.pendingMemberTransferOtps = list;
            return {
              error: 'No active Email OTP verification request found for this email. Click Create Account to send a new OTP.',
              code: 'TRANSFER_OTP_MISSING',
              status: 400 as const,
            };
          }
          const pending = list[pendingIdx];
          if (pending.attempts >= 5) {
            list.splice(pendingIdx, 1);
            db.messConfig.pendingMemberTransferOtps = list;
            return {
              error: 'Too many invalid OTP attempts. Please request a fresh verification OTP.',
              code: 'TRANSFER_OTP_LOCKED',
              status: 429 as const,
            };
          }

          const expectedHash = crypto
            .createHash('sha256')
            .update(`${getJwtSecret()}:${db.messConfig.id}:${cleanEmail}:${cleanTransferOtp}`)
            .digest('hex');
          const expectedBuf = Buffer.from(expectedHash, 'hex');
          const storedBuf = Buffer.from(pending.otpHash, 'hex');
          const otpMatches =
            expectedBuf.length === storedBuf.length && crypto.timingSafeEqual(expectedBuf, storedBuf);
          if (!otpMatches) {
            pending.attempts += 1;
            db.messConfig.pendingMemberTransferOtps = list;
            return {
              error: `Invalid Email OTP (${Math.max(0, 5 - pending.attempts)} attempts remaining).`,
              code: 'TRANSFER_OTP_INVALID',
              status: 400 as const,
            };
          }

          // OTP verified: mark previous mess record(s) RESIGNED only, keeping all historical data untouched
          const allWorkspaces = getAllMessWorkspaces(rootDb);
          for (const ws of allWorkspaces) {
            if (ws.messConfig.id === db.messConfig.id) continue;
            for (const prevUser of ws.users) {
              if (prevUser.email === cleanEmail && prevUser.role !== 'ADMIN' && prevUser.status !== 'RESIGNED') {
                prevUser.status = 'RESIGNED';
                prevUser.resignedAt = now;
                prevUser.resignedToMessId = db.messConfig.id;
                prevUser.resignedToMessName = db.messConfig.name;
                if (!prevUser.archivedAt) prevUser.archivedAt = now;
              }
            }
          }
          transferredFromMessName = otherTarget.workspace.messConfig.name;
          list.splice(pendingIdx, 1);
          db.messConfig.pendingMemberTransferOtps = list;
        }

        const fee =
          typeof monthlyBaseFee === 'number' && Number.isFinite(monthlyBaseFee) && monthlyBaseFee >= 0
            ? Math.round(monthlyBaseFee)
            : getPlanDefaultFee(db.messConfig, validMealPlan);

        const user = {
          id: `usr_${crypto.randomUUID()}`,
          memberCode: generateMemberCode(db, targetRole),
          name: name.trim(),
          email: cleanEmail,
          phone: phoneCheck.formatted,
          role: targetRole,
          passwordHash: hashPassword(password.trim()),
          status: 'ACTIVE' as const,
          dietaryPreference: validDiet,
          mealPlanType: targetRole === 'MEMBER' ? validMealPlan : 'FULL_TIME',
          roomOrHostel: typeof roomOrHostel === 'string' ? roomOrHostel.trim() : '',
          monthlyBaseFee: targetRole === 'MEMBER' ? fee : 0,
          carryForwardCredit: 0,
          joinedAt: now,
        };
        db.users.push(user);
        if (targetRole === 'MEMBER') {
          recalculateMemberInvoice(db, user, getCurrentMonthIST());
        }
        const shouldSendWelcome =
          sendWelcomeEmail !== false &&
          db.messConfig.emailSettings?.enabled !== false &&
          db.messConfig.emailSettings?.notifyMemberWelcome !== false;

        const mealPlanLabel =
          validMealPlan === 'LUNCH_ONLY'
            ? 'One Time — Lunch Only'
            : validMealPlan === 'DINNER_ONLY'
              ? 'One Time — Dinner Only'
              : 'Full Time (Lunch + Dinner)';

        return {
          kind: 'CREATED' as const,
          user: toPublicUser(user, db.messConfig.id, db.messConfig.name),
          seatStats: getSeatStats(db),
          transferredFromMessName,
          welcomeMeta: shouldSendWelcome
            ? {
                messId: db.messConfig.id,
                messName: db.messConfig.name,
                replyTo: db.messConfig.emailSettings?.replyToEmail || undefined,
                userId: user.id,
                memberCode: user.memberCode,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: targetRole,
                mealPlanLabel,
                roomOrHostel: user.roomOrHostel,
                joinedAt: user.joinedAt,
              }
            : null,
        };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json(result);
        return;
      }

      if (result.kind === 'SEND_TRANSFER_OTP') {
        const otpLog = await dispatchMemberTransferOtpEmail({
          email: result.email,
          memberName: result.memberName,
          otpCode: result.otpCode,
          sourceMessName: result.sourceMessName,
          targetMessName: result.targetMessName,
          replyTo: result.replyTo,
        });

        await updateDb((rootDb) => {
          const ws = resolveMessWorkspaceStrict(rootDb, result.targetMessId);
          if (!ws) return;
          ws.emailLogs.unshift(otpLog);
          ws.emailLogs = ws.emailLogs.slice(0, 200);
          if (otpLog.status !== 'SENT' && ws.messConfig.pendingMemberTransferOtps) {
            ws.messConfig.pendingMemberTransferOtps = ws.messConfig.pendingMemberTransferOtps.filter(
              (item) => item.id !== result.otpId
            );
          }
        });

        if (otpLog.status !== 'SENT') {
          res.status(502).json({
            error: `This email is active in "${result.sourceMessName}" and requires Email OTP verification, but OTP delivery failed (${otpLog.detail}).`,
            code: 'TRANSFER_OTP_EMAIL_FAILED',
          });
          return;
        }

        res.status(202).json({
          requiresOtp: true,
          code: 'TRANSFER_OTP_REQUIRED',
          email: result.email,
          previousMessName: result.sourceMessName,
          previousStatus: result.sourceStatus,
          expiresInSeconds: 600,
          message: `This email is already registered in "${result.sourceMessName}". A 6-digit verification OTP has been sent to ${result.email}. Verify the OTP to mark the previous mess status as RESIGNED (keeping past data) and activate this new account.`,
        });
        return;
      }

      if (result.welcomeMeta) {
        const wm = result.welcomeMeta;
        const plainInitialPassword = password.trim();
        const portalUrl = resolvePortalBaseUrl(req);
        setImmediate(() => {
          void (async () => {
            try {
              const log = await dispatchMemberWelcomeCredentialsEmail({
                messName: wm.messName,
                userId: wm.userId,
                memberCode: wm.memberCode,
                name: wm.name,
                email: wm.email,
                phone: wm.phone,
                initialPassword: plainInitialPassword,
                role: wm.role,
                mealPlanLabel: wm.mealPlanLabel,
                roomOrHostel: wm.roomOrHostel,
                portalUrl,
                replyTo: wm.replyTo,
                registeredAtIso: wm.joinedAt,
              });
              if (log) {
                await updateDb((rootDb) => {
                  const ws = resolveMessWorkspaceStrict(rootDb, wm.messId);
                  if (!ws) return;
                  ws.emailLogs.unshift(log);
                  ws.emailLogs = ws.emailLogs.slice(0, 200);
                });
              }
            } catch {
              // Silent background dispatch: never surface or disrupt web operation
            }
          })();
        });
      }

      res.status(201).json({
        user: result.user,
        seatStats: result.seatStats,
        transferredFromMessName: result.transferredFromMessName,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not create user.' });
    }
  });

  app.patch('/api/members/:id', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const targetId = req.params.id;
      const { name, phone, status, dietaryPreference, mealPlanType, roomOrHostel, monthlyBaseFee } = req.body ?? {};
      const phoneCheck =
        typeof phone === 'string' ? normalizeAndValidateMobile(phone, false) : normalizeAndValidateMobile('', false);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error || 'Enter a valid mobile number (e.g., +91 98765 43210).' });
        return;
      }
      const result = await updateMessDb(req, (db) => {
        const user = db.users.find((u) => u.id === targetId && u.role !== 'ADMIN');
        if (!user) {
          return { error: 'Member or staff record not found.', status: 404 as const };
        }
        if (user.status === 'RESIGNED') {
          return {
            error: `This member is marked RESIGNED${user.resignedToMessName ? ` (transferred to ${user.resignedToMessName})` : ''}. No activity or changes are permitted on resigned records.`,
            status: 403 as const,
          };
        }
        if (status === 'ACTIVE' && user.status === 'ARCHIVED' && user.role === 'MEMBER') {
          const seatCheck = canActivateMember(db);
          if (!seatCheck.allowed) {
            return {
              error: `Cannot reactivate: Free tier 30-member limit reached (${seatCheck.seatStats.activeCount}/${seatCheck.seatStats.freeSeatLimit}).`,
              code: 'SEAT_LIMIT_REACHED',
              seatStats: seatCheck.seatStats,
              status: 403 as const,
            };
          }
        }
        if (isNonEmptyString(name, 80)) user.name = name.trim();
        if (typeof phone === 'string') user.phone = phoneCheck.formatted;
        if (typeof roomOrHostel === 'string') user.roomOrHostel = roomOrHostel.trim();
        if (dietaryPreference === 'VEG' || dietaryPreference === 'NON_VEG' || dietaryPreference === 'JAIN') {
          user.dietaryPreference = dietaryPreference;
        }
        if (
          user.role === 'MEMBER' &&
          (mealPlanType === 'FULL_TIME' || mealPlanType === 'LUNCH_ONLY' || mealPlanType === 'DINNER_ONLY')
        ) {
          user.mealPlanType = mealPlanType;
        }
        if (typeof monthlyBaseFee === 'number' && monthlyBaseFee >= 0 && user.role === 'MEMBER') {
          user.monthlyBaseFee = Math.round(monthlyBaseFee);
        }
        if (status === 'ACTIVE' || status === 'ARCHIVED') {
          user.status = status;
          user.archivedAt = status === 'ARCHIVED' ? new Date().toISOString() : undefined;
        }
        if (user.role === 'MEMBER' && user.status === 'ACTIVE') {
          recalculateMemberInvoice(db, user, getCurrentMonthIST());
        }
        return { user: toPublicUser(user, db.messConfig.id, db.messConfig.name), seatStats: getSeatStats(db) };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update member.' });
    }
  });

  app.delete('/api/members/:id', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const targetId = req.params.id;
      const rawReason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 180) : '';

      const result = await updateMessDb(req, (db, rootDb) => {
        const actorName = resolveActorName(rootDb, db, req.auth);
        return archiveAndRemoveMemberFromWorkspace(rootDb, db, targetId, actorName, rawReason);
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove member.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Today's Menu & Lunch/Dinner ON / OFF Toggles
  // ---------------------------------------------------------------------------
  app.get('/api/menus', requireAuth, async (req: AuthenticatedRequest, res) => {
    const today = getTodayIST();
    const dateParam = typeof req.query.date === 'string' && isValidDateStr(req.query.date) ? req.query.date : today;
    const result = await updateMessDb(req, (db) => {
      const todaySchedule = getOrCreateMealSchedule(db, today);
      const requestedSchedule = getOrCreateMealSchedule(db, dateParam);
      const upcoming = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(today, i);
        return getOrCreateMealSchedule(db, d);
      });
      return {
        todayIST: today,
        currentShiftIST: getCurrentMealShiftIST(),
        todaySchedule,
        schedule: requestedSchedule,
        upcoming,
      };
    });
    res.json(result);
  });

  app.put('/api/menus/:date', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const dateParam = req.params.date;
    if (!isValidDateStr(dateParam)) {
      res.status(400).json({ error: 'Date must be YYYY-MM-DD.' });
      return;
    }
    const { lunch, dinner } = req.body ?? {};
    const result = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const sched = getOrCreateMealSchedule(db, dateParam);
      const now = new Date().toISOString();

      if (lunch && typeof lunch === 'object') {
        if (lunch.status === 'ON' || lunch.status === 'OFF') sched.lunch.status = lunch.status;
        if (Array.isArray(lunch.items)) {
          sched.lunch.items = lunch.items.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 20);
        }
        if (typeof lunch.note === 'string') sched.lunch.note = lunch.note.trim().slice(0, 240);
        sched.lunch.updatedAt = now;
        sched.lunch.updatedBy = actorName;
      }

      if (dinner && typeof dinner === 'object') {
        if (dinner.status === 'ON' || dinner.status === 'OFF') sched.dinner.status = dinner.status;
        if (Array.isArray(dinner.items)) {
          sched.dinner.items = dinner.items.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 20);
        }
        if (typeof dinner.note === 'string') sched.dinner.note = dinner.note.trim().slice(0, 240);
        sched.dinner.updatedAt = now;
        sched.dinner.updatedBy = actorName;
      }

      sched.updatedAt = now;
      recalculateInvoicesForMonth(db, dateParam.slice(0, 7));
      return sched;
    });
    res.json({ schedule: result });
  });

  app.post('/api/menus/today/toggle', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { mealType, status, note } = req.body ?? {};
    if (mealType !== 'LUNCH' && mealType !== 'DINNER') {
      res.status(400).json({ error: 'mealType must be LUNCH or DINNER.' });
      return;
    }
    if (status !== 'ON' && status !== 'OFF') {
      res.status(400).json({ error: 'status must be ON or OFF.' });
      return;
    }
    const today = getTodayIST();
    const { schedule, notifyTargets, emailTargets, messName, whatsappEnabled, emailEnabled, replyToEmail } =
      await updateMessDb(req, (db, rootDb) => {
        const actorName = resolveActorName(rootDb, db, req.auth);
        const sched = getOrCreateMealSchedule(db, today);
        const now = new Date().toISOString();
        const targetSlot = mealType === 'LUNCH' ? sched.lunch : sched.dinner;
        targetSlot.status = status;
        targetSlot.note = typeof note === 'string' ? note.trim().slice(0, 240) : status === 'ON' ? '' : targetSlot.note;
        targetSlot.updatedAt = now;
        targetSlot.updatedBy = actorName;
        sched.updatedAt = now;

        recalculateInvoicesForMonth(db, today.slice(0, 7));

        if (status === 'OFF') {
          const shiftLabel = mealType === 'LUNCH' ? 'Lunch' : 'Dinner';
          const noticeTitle = `${shiftLabel} OFF Today (${today})`;
          if (!db.notices.some((n) => n.title === noticeTitle)) {
            const reasonText =
              typeof note === 'string' && note.trim() ? ` Reason: ${note.trim()}` : '';
            db.notices.unshift({
              id: `ntc_${crypto.randomUUID()}`,
              title: noticeTitle,
              body: `${shiftLabel} service at ${db.messConfig.name} is switched OFF for ${today}.${reasonText} Rebate rules apply automatically.`,
              priority: 'URGENT',
              createdBy: actorName,
              createdAt: now,
            });
            db.notices = db.notices.slice(0, 60);
          }
        }

        const campusScale = hasPlanFeature(db.messConfig, 'WHATSAPP_ALERTS');
        const targets =
          campusScale &&
          status === 'OFF' &&
          db.messConfig.whatsappSettings.enabled &&
          db.messConfig.whatsappSettings.notifyMealOff
            ? db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE' && u.phone.trim().length >= 10)
            : [];

        const emailList =
          hasPlanFeature(db.messConfig, 'EMAIL_AUTOMATION') &&
          status === 'OFF' &&
          db.messConfig.emailSettings?.enabled &&
          db.messConfig.emailSettings?.notifyMealOff &&
          isEmailConfigured()
            ? db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE' && isValidEmail(u.email))
            : [];

        return {
          schedule: sched,
          notifyTargets: targets.map((m) => ({ name: m.name, phone: m.phone })),
          emailTargets: emailList.map((m) => ({ name: m.name, email: m.email })),
          messName: db.messConfig.name,
          whatsappEnabled: targets.length > 0 && isWhatsAppConfigured(),
          emailEnabled: emailList.length > 0,
          replyToEmail: db.messConfig.emailSettings?.replyToEmail || undefined,
        };
      });

    if (whatsappEnabled && notifyTargets.length > 0) {
      const reasonText = typeof note === 'string' && note.trim() ? ` Reason: ${note.trim()}` : '';
      const message = `[${messName}] Notice: ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF today (${today}).${reasonText}`;
      const logs = await Promise.all(
        notifyTargets.slice(0, 50).map((t) =>
          sendWhatsAppMessage({
            recipientPhone: t.phone,
            memberName: t.name,
            event: 'MEAL_OFF',
            message,
          })
        )
      );
      await updateMessDb(req, (db) => {
        db.whatsappLogs.unshift(...logs);
        db.whatsappLogs = db.whatsappLogs.slice(0, 200);
      });
    }

    if (emailEnabled && emailTargets.length > 0) {
      const reasonText = typeof note === 'string' && note.trim() ? `\nReason: ${note.trim()}` : '';
      const shiftLabel = mealType === 'LUNCH' ? 'Lunch' : 'Dinner';
      const emailLogs = await Promise.all(
        emailTargets.slice(0, 50).map((t) =>
          sendEmailMessage({
            recipientEmail: t.email,
            recipientName: t.name,
            replyTo: replyToEmail,
            event: 'MEAL_OFF',
            subject: `[${messName}] ${shiftLabel} is OFF today (${today})`,
            text: `Hello ${t.name},\n\nPlease note that ${shiftLabel} service at ${messName} is marked OFF for ${today}.${reasonText}\n\nContinuous-absence rebate rules apply automatically where eligible.\n\n— ${messName}`,
          })
        )
      );
      await updateMessDb(req, (db) => {
        db.emailLogs.unshift(...emailLogs);
        db.emailLogs = db.emailLogs.slice(0, 200);
      });
    }

    res.json({ schedule, todayIST: today });
  });

  // ---------------------------------------------------------------------------
  // QR Management: Daily Mess QR & Admin-Updatable Payment QR
  // ---------------------------------------------------------------------------
  app.get('/api/qr/daily', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const today = getTodayIST();
    const currentShift = getCurrentMealShiftIST();
    const dq = db.messConfig.dailyQr;

    const lunchPayload = createDailyShiftQrPayload({
      shift: 'LUNCH',
      token: dq.lunchToken,
      version: dq.version,
      dateIST: today,
    });
    const dinnerPayload = createDailyShiftQrPayload({
      shift: 'DINNER',
      token: dq.dinnerToken,
      version: dq.version,
      dateIST: today,
    });

    const [lunchQrDataUrl, dinnerQrDataUrl] = await Promise.all([
      generateQrDataUrl(lunchPayload),
      generateQrDataUrl(dinnerPayload),
    ]);

    res.json({
      todayIST: today,
      currentShiftIST: currentShift,
      version: dq.version,
      rotatedAt: dq.rotatedAt,
      rotatedBy: dq.rotatedBy,
      activeShift: dq.activeShift,
      lunchToken: dq.lunchToken,
      dinnerToken: dq.dinnerToken,
      lunchPayload,
      dinnerPayload,
      lunchQrDataUrl,
      dinnerQrDataUrl,
    });
  });

  app.post('/api/qr/daily/rotate', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'QR_ROTATION');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const { shift } = req.body ?? {};
    const targetShift: 'ALL' | 'LUNCH' | 'DINNER' =
      shift === 'LUNCH' || shift === 'DINNER' ? shift : 'ALL';

    const dq = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const now = new Date().toISOString();
      if (targetShift === 'ALL' || targetShift === 'LUNCH') {
        db.messConfig.dailyQr.lunchToken = `LCH_${crypto.randomBytes(12).toString('hex')}`;
      }
      if (targetShift === 'ALL' || targetShift === 'DINNER') {
        db.messConfig.dailyQr.dinnerToken = `DNR_${crypto.randomBytes(12).toString('hex')}`;
      }
      db.messConfig.dailyQr.generalToken = `GEN_${crypto.randomBytes(12).toString('hex')}`;
      db.messConfig.dailyQr.version += 1;
      db.messConfig.dailyQr.rotatedAt = now;
      db.messConfig.dailyQr.rotatedBy = actorName;
      return { ...db.messConfig.dailyQr };
    });

    const today = getTodayIST();
    const lunchPayload = createDailyShiftQrPayload({
      shift: 'LUNCH',
      token: dq.lunchToken,
      version: dq.version,
      dateIST: today,
    });
    const dinnerPayload = createDailyShiftQrPayload({
      shift: 'DINNER',
      token: dq.dinnerToken,
      version: dq.version,
      dateIST: today,
    });
    const [lunchQrDataUrl, dinnerQrDataUrl] = await Promise.all([
      generateQrDataUrl(lunchPayload),
      generateQrDataUrl(dinnerPayload),
    ]);

    res.json({
      todayIST: today,
      currentShiftIST: getCurrentMealShiftIST(),
      version: dq.version,
      rotatedAt: dq.rotatedAt,
      rotatedBy: dq.rotatedBy,
      lunchToken: dq.lunchToken,
      dinnerToken: dq.dinnerToken,
      lunchPayload,
      dinnerPayload,
      lunchQrDataUrl,
      dinnerQrDataUrl,
    });
  });

  app.get('/api/qr/member-pass', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const requestedId =
      req.auth!.role !== 'MEMBER' && isNonEmptyString(req.query.memberId)
        ? String(req.query.memberId)
        : req.auth!.userId;
    const user = db.users.find((u) => u.id === requestedId);
    if (!user) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const payload = createMemberPassQrPayload({
      id: user.id,
      memberCode: user.memberCode,
      name: user.name,
    });
    const qrDataUrl = await generateQrDataUrl(payload);
    res.json({
      payload,
      qrDataUrl,
      memberCode: user.memberCode,
      name: user.name,
    });
  });

  app.get('/api/payments/:id/receipt-qr', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (req.auth!.role === 'MEMBER' && payment.memberId !== req.auth!.userId) {
      res.status(403).json({ error: 'You do not have permission to view this payment receipt.' });
      return;
    }
    const qrPayload = createPaymentReceiptQrPayload({
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      memberId: payment.memberId,
      month: payment.month,
      amount: payment.amount,
      status: payment.status,
    });
    const qrDataUrl = await generateQrDataUrl(qrPayload);
    res.json({
      qrPayload,
      qrDataUrl,
      receiptNumber: payment.receiptNumber,
    });
  });

  // Unified Real Multi-Event QR Scanner Dispatcher (Attendance, Pass, Tiffin Parcel, Payment Receipt, Subscription Invoice)
  app.post('/api/qr/scan-event', requireAuth, rateLimitEndpoint(60, 60_000), async (req: AuthenticatedRequest, res) => {
    try {
      const { qrPayload, preferredShift, preferredAction } = req.body ?? {};
      if (!isNonEmptyString(qrPayload, 2000)) {
        res.status(400).json({ error: 'Scanned QR payload is required.' });
        return;
      }

      const parsed = parseMessMateQr(qrPayload);
      if (parsed.kind === 'UNKNOWN') {
        res.status(400).json({ error: 'Unrecognized QR code. Please scan an official Annix QR.' });
        return;
      }

      if (parsed.signed && !parsed.signatureValid) {
        res.status(400).json({ error: 'QR signature verification failed. This QR may have been tampered with.' });
        return;
      }

      const today = getTodayIST();
      const shiftFallback: MealType =
        preferredShift === 'LUNCH' || preferredShift === 'DINNER' ? preferredShift : getCurrentMealShiftIST();
      const requestedAction: 'AUTO' | 'CHECK_IN' | 'CHECK_OUT' =
        preferredAction === 'CHECK_OUT' ? 'CHECK_OUT' : preferredAction === 'CHECK_IN' ? 'CHECK_IN' : 'AUTO';

      if (parsed.kind === 'ATTENDANCE') {
        const result = await updateMessDb(req, (db, rootDb) => {
          const dq = db.messConfig.dailyQr;
          let matchedShift: MealType | null = null;
          if (parsed.token === dq.lunchToken) matchedShift = 'LUNCH';
          else if (parsed.token === dq.dinnerToken) matchedShift = 'DINNER';
          else if (parsed.token === dq.generalToken) matchedShift = parsed.shift || shiftFallback;

          if (!matchedShift) {
            return {
              error: 'Daily Mess QR is invalid or has been rotated by the Mess Admin.',
              status: 400 as const,
            };
          }

          const member = db.users.find((u) => u.id === req.auth!.userId);
          if (!member) return { error: 'User account not found.', status: 404 as const };
          if (member.role !== 'MEMBER') {
            return {
              eventType: 'ATTENDANCE' as const,
              action: 'VERIFIED',
              shift: matchedShift,
              verified: true,
              title: `${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'} Counter QR Valid`,
              detail: `Active Daily QR v${dq.version} verified for ${today}.`,
            };
          }
          if (member.status === 'RESIGNED') {
            return { error: 'Resigned members cannot mark attendance on a previous mess.', status: 403 as const };
          }
          if (member.status === 'ARCHIVED') {
            return { error: 'Archived members cannot mark attendance.', status: 403 as const };
          }
          if (member.mealPlanType === 'LUNCH_ONLY' && matchedShift === 'DINNER') {
            return { error: 'Your plan is One-Time (Lunch Only). Dinner is not included.', status: 403 as const };
          }
          if (member.mealPlanType === 'DINNER_ONLY' && matchedShift === 'LUNCH') {
            return { error: 'Your plan is One-Time (Dinner Only). Lunch is not included.', status: 403 as const };
          }

          const schedule = getOrCreateMealSchedule(db, today);
          const mealSlot = matchedShift === 'LUNCH' ? schedule.lunch : schedule.dinner;
          if (mealSlot.status === 'OFF') {
            return {
              error: `${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF today${mealSlot.note ? `: ${mealSlot.note}` : '.'}`,
              status: 400 as const,
            };
          }

          const now = new Date().toISOString();
          let rec = db.attendance.find((a) => a.memberId === member.id && a.date === today);
          const existingShiftSlot = matchedShift === 'LUNCH' ? rec?.lunchCheckIn : rec?.dinnerCheckIn;
          const shouldCheckOut =
            requestedAction === 'CHECK_OUT' ||
            (requestedAction === 'AUTO' && Boolean(existingShiftSlot) && !existingShiftSlot?.checkedOutAt);

          if (shouldCheckOut) {
            if (!existingShiftSlot) {
              return {
                error: `Check-in required first before checking out from ${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'}.`,
                status: 400 as const,
              };
            }
            existingShiftSlot.checkedOutAt = now;
            existingShiftSlot.checkOutMethod = 'QR';
            rec!.updatedAt = now;
            const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
            return {
              eventType: 'ATTENDANCE' as const,
              action: 'CHECK_OUT',
              shift: matchedShift,
              verified: true,
              title: `${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'} Check-Out Logged`,
              detail: `${member.name} (${member.memberCode}) checked out cleanly.`,
              record: rec!,
              invoice,
            };
          }

          if (!rec) {
            rec = {
              id: `att_${crypto.randomUUID()}`,
              memberId: member.id,
              date: today,
              status: 'PRESENT',
              source: 'QR',
              updatedAt: now,
            };
            db.attendance.push(rec);
          } else {
            rec.status = 'PRESENT';
            rec.source = 'QR';
            rec.updatedAt = now;
          }

          if (matchedShift === 'LUNCH') {
            rec.lunchCheckIn = {
              checkedInAt: rec.lunchCheckIn?.checkedInAt || now,
              checkedOutAt: rec.lunchCheckIn?.checkedOutAt,
              checkOutMethod: rec.lunchCheckIn?.checkOutMethod,
              method: 'QR',
              qrVersion: dq.version,
            };
          } else {
            rec.dinnerCheckIn = {
              checkedInAt: rec.dinnerCheckIn?.checkedInAt || now,
              checkedOutAt: rec.dinnerCheckIn?.checkedOutAt,
              checkOutMethod: rec.dinnerCheckIn?.checkOutMethod,
              method: 'QR',
              qrVersion: dq.version,
            };
          }

          const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
          return {
            eventType: 'ATTENDANCE' as const,
            action: 'CHECK_IN',
            shift: matchedShift,
            verified: true,
            title: `${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'} Attendance Marked`,
            detail: `${member.name} (${member.memberCode}) checked in via Counter QR v${dq.version}.`,
            record: rec,
            invoice,
          };
        });

        if ('error' in result) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        res.json(result);
        return;
      }

      if (parsed.kind === 'MEMBER_PASS') {
        if (req.auth!.role !== 'ADMIN' && req.auth!.role !== 'STAFF') {
          res.status(403).json({ error: 'Only Mess Admin or Staff can scan a Member Digital Pass at the counter.' });
          return;
        }
        const cleanCode = parsed.memberCode.toUpperCase();
        const result = await updateMessDb(req, (db) => {
          const member = db.users.find(
            (u) =>
              u.role === 'MEMBER' &&
              (u.memberCode.toUpperCase() === cleanCode || (parsed.memberId && u.id === parsed.memberId))
          );
          if (!member) return { error: `No member found for pass ${cleanCode}.`, status: 404 as const };
          if (member.status === 'RESIGNED') return { error: `${member.name} has resigned from this mess. No activity permitted.`, status: 403 as const };
          if (member.status === 'ARCHIVED') return { error: `${member.name} is archived.`, status: 403 as const };
          if (member.mealPlanType === 'LUNCH_ONLY' && shiftFallback === 'DINNER') {
            return { error: `${member.name} is on One-Time (Lunch Only) plan.`, status: 403 as const };
          }
          if (member.mealPlanType === 'DINNER_ONLY' && shiftFallback === 'LUNCH') {
            return { error: `${member.name} is on One-Time (Dinner Only) plan.`, status: 403 as const };
          }

          const sched = getOrCreateMealSchedule(db, today);
          const slot = shiftFallback === 'LUNCH' ? sched.lunch : sched.dinner;
          if (slot.status === 'OFF') {
            return { error: `${shiftFallback === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF today.`, status: 400 as const };
          }

          const now = new Date().toISOString();
          let rec = db.attendance.find((a) => a.memberId === member.id && a.date === today);
          const mealSlot = shiftFallback === 'LUNCH' ? rec?.lunchCheckIn : rec?.dinnerCheckIn;
          const shouldCheckOut =
            requestedAction === 'CHECK_OUT' ||
            (requestedAction === 'AUTO' && Boolean(mealSlot) && !mealSlot?.checkedOutAt);

          if (shouldCheckOut) {
            if (!rec || !mealSlot) {
              return { error: `${member.name} has not checked in for ${shiftFallback.toLowerCase()} today.`, status: 400 as const };
            }
            mealSlot.checkedOutAt = now;
            mealSlot.checkOutMethod = 'PASS';
            rec.updatedAt = now;
            const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
            return {
              eventType: 'MEMBER_PASS' as const,
              action: 'CHECK_OUT',
              shift: shiftFallback,
              memberName: member.name,
              memberCode: member.memberCode,
              verified: true,
              title: `${member.name} Checked Out`,
              detail: `${member.memberCode} · ${shiftFallback === 'LUNCH' ? 'Lunch' : 'Dinner'} check-out recorded.`,
              record: rec,
              invoice,
            };
          }

          if (!rec) {
            rec = {
              id: `att_${crypto.randomUUID()}`,
              memberId: member.id,
              date: today,
              status: 'PRESENT',
              source: 'PASS_SCAN',
              updatedAt: now,
            };
            db.attendance.push(rec);
          } else {
            rec.status = 'PRESENT';
            rec.source = 'PASS_SCAN';
            rec.updatedAt = now;
          }

          if (shiftFallback === 'LUNCH') {
            rec.lunchCheckIn = {
              checkedInAt: rec.lunchCheckIn?.checkedInAt || now,
              checkedOutAt: rec.lunchCheckIn?.checkedOutAt,
              checkOutMethod: rec.lunchCheckIn?.checkOutMethod,
              method: 'PASS',
            };
          } else {
            rec.dinnerCheckIn = {
              checkedInAt: rec.dinnerCheckIn?.checkedInAt || now,
              checkedOutAt: rec.dinnerCheckIn?.checkedOutAt,
              checkOutMethod: rec.dinnerCheckIn?.checkOutMethod,
              method: 'PASS',
            };
          }

          const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
          return {
            eventType: 'MEMBER_PASS' as const,
            action: 'CHECK_IN',
            shift: shiftFallback,
            memberName: member.name,
            memberCode: member.memberCode,
            verified: true,
            title: `${member.name} Checked In`,
            detail: `${member.memberCode} · ${shiftFallback === 'LUNCH' ? 'Lunch' : 'Dinner'} pass verified.`,
            record: rec,
            invoice,
          };
        });

        if ('error' in result) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        res.json(result);
        return;
      }

      if (parsed.kind === 'PARCEL') {
        if (req.auth!.role !== 'ADMIN' && req.auth!.role !== 'STAFF') {
          res.status(403).json({ error: 'Only Mess Admin or Staff can scan Tiffin Parcel tokens.' });
          return;
        }
        const result = await updateMessDb(req, (db) => {
          const rsvp = db.mealRsvps.find(
            (r) =>
              r.diningMode === 'TIFFIN_PARCEL' &&
              r.choice === 'EAT' &&
              ((parsed.rsvpId && r.id === parsed.rsvpId) ||
                (parsed.parcelCode && r.parcelCode?.toUpperCase() === parsed.parcelCode.toUpperCase() && r.date === today) ||
                (parsed.parcelCode && r.parcelCode?.toUpperCase() === parsed.parcelCode.toUpperCase()))
          );
          if (!rsvp) {
            return { error: 'Tiffin parcel booking not found.', status: 404 as const };
          }
          const member = db.users.find((u) => u.id === rsvp.memberId);
          rsvp.parcelStatus = 'PICKED_UP';
          rsvp.updatedAt = new Date().toISOString();
          return {
            eventType: 'PARCEL' as const,
            action: 'PICKED_UP',
            shift: rsvp.mealType,
            memberName: member?.name ?? 'Member',
            memberCode: member?.memberCode ?? '',
            verified: true,
            title: `Tiffin Parcel Handed Over`,
            detail: `${rsvp.parcelCode || 'Tiffin'} · ${member?.name ?? 'Member'} (${rsvp.mealType} on ${rsvp.date})`,
          };
        });
        if ('error' in result) {
          res.status(result.status ?? 404).json({ error: result.error });
          return;
        }
        res.json(result);
        return;
      }

      if (parsed.kind === 'PAYMENT_RECEIPT') {
        const db = await readMessDb(req);
        const payment = db.payments.find(
          (p) =>
            (parsed.paymentId && p.id === parsed.paymentId) ||
            (parsed.receiptNumber && p.receiptNumber.toUpperCase() === parsed.receiptNumber.toUpperCase())
        );
        if (!payment) {
          res.status(404).json({ error: 'Payment receipt not found in ledger.' });
          return;
        }
        if (req.auth!.role === 'MEMBER' && payment.memberId !== req.auth!.userId) {
          res.status(403).json({ error: 'You do not have permission to verify another member receipt.' });
          return;
        }
        const member = db.users.find((u) => u.id === payment.memberId);
        res.json({
          eventType: 'PAYMENT_RECEIPT',
          action: payment.status === 'VERIFIED' ? 'VERIFIED' : payment.status,
          memberName: payment.memberName,
          memberCode: member?.memberCode,
          verified: payment.status === 'VERIFIED',
          title:
            payment.status === 'VERIFIED'
              ? `Verified Receipt · ${payment.receiptNumber}`
              : `Receipt ${payment.receiptNumber} (${payment.status})`,
          detail: `${payment.memberName} · INR ${payment.amount.toLocaleString('en-IN')} (${payment.method}) for ${payment.month}`,
          payment,
        });
        return;
      }

      if (parsed.kind === 'SUBSCRIPTION_INVOICE') {
        if (req.auth!.role !== 'ADMIN' && req.auth!.role !== 'STAFF') {
          res.status(403).json({ error: 'Only Mess Admin or Staff can verify subscription tax invoices.' });
          return;
        }
        const db = await readMessDb(req);
        const order = db.subscriptionOrders.find(
          (o) =>
            (parsed.orderId && o.id === parsed.orderId) ||
            (parsed.receiptNumber && o.receiptNumber.toUpperCase() === parsed.receiptNumber.toUpperCase())
        );
        if (!order) {
          res.status(404).json({ error: 'Subscription tax invoice not found.' });
          return;
        }
        res.json({
          eventType: 'SUBSCRIPTION_INVOICE',
          action: order.status,
          verified: order.status === 'ACTIVE',
          title:
            order.status === 'ACTIVE'
              ? `Verified Tax Invoice · ${order.receiptNumber}`
              : `Subscription Invoice ${order.receiptNumber} (${order.status})`,
          detail: `${order.planName} (${order.billingCycle}) · INR ${order.totalAmountInr.toLocaleString('en-IN')} incl. 18% GST`,
          subscriptionOrder: order,
        });
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'QR event scan failed.' });
    }
  });

  app.get('/api/qr/payment', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const pq = db.messConfig.paymentQr;
    const month = typeof req.query.month === 'string' && isValidMonthStr(req.query.month) ? req.query.month : getCurrentMonthIST();

    let amountPrefill = 0;
    if (req.auth!.role === 'MEMBER') {
      const member = db.users.find((u) => u.id === req.auth!.userId);
      if (member) {
        const inv = db.invoices.find((i) => i.memberId === member.id && i.month === month);
        amountPrefill = inv?.netPayable ?? 0;
      }
    }

    let generatedUpiQrDataUrl = '';
    let upiUri = '';
    if (pq.upiId.trim()) {
      upiUri = buildUpiUri({
        upiId: pq.upiId.trim(),
        payeeName: pq.payeeName || db.messConfig.name,
        amount: pq.dynamicAmountPrefill && amountPrefill > 0 ? amountPrefill : undefined,
        note: `Mess Fee ${month}`,
      });
      generatedUpiQrDataUrl = await generateQrDataUrl(upiUri);
    }

    res.json({
      paymentQr: pq,
      upiUri,
      generatedUpiQrDataUrl,
      amountPrefill: pq.dynamicAmountPrefill ? amountPrefill : 0,
    });
  });

  app.put('/api/qr/payment', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const { upiId, payeeName, dynamicAmountPrefill, instructions, imageBase64, clearUploadedImage } = req.body ?? {};
      let uploadedUrl: string | undefined;
      let storageType: 'cloudinary' | 'local' | undefined;

      if (isNonEmptyString(imageBase64, 8_000_000)) {
        const saved = await saveImageAsset(imageBase64, 'payment_qr');
        uploadedUrl = saved.url;
        storageType = saved.storage;
      }

      const updated = await updateMessDb(req, (db, rootDb) => {
        const actorName = resolveActorName(rootDb, db, req.auth);
        const pq = db.messConfig.paymentQr;
        const now = new Date().toISOString();

        pq.history.unshift({
          version: pq.version,
          upiId: pq.upiId,
          payeeName: pq.payeeName,
          imageUrl: pq.imageUrl,
          dynamicAmountPrefill: pq.dynamicAmountPrefill,
          instructions: pq.instructions,
          updatedAt: pq.updatedAt,
          updatedBy: actorName,
        });
        pq.history = pq.history.slice(0, 15);

        if (typeof upiId === 'string') pq.upiId = upiId.trim().slice(0, 120);
        if (typeof payeeName === 'string' && payeeName.trim()) pq.payeeName = payeeName.trim().slice(0, 120);
        if (typeof dynamicAmountPrefill === 'boolean') pq.dynamicAmountPrefill = dynamicAmountPrefill;
        if (typeof instructions === 'string') pq.instructions = instructions.trim().slice(0, 400);
        if (clearUploadedImage === true) pq.imageUrl = '';
        if (uploadedUrl) pq.imageUrl = uploadedUrl;

        pq.version += 1;
        pq.updatedAt = now;
        return { ...pq };
      });

      res.json({ paymentQr: updated, storageType });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update Payment QR.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Attendance, QR Check-In, Leaves & EOD Auto-Absent
  // ---------------------------------------------------------------------------
  app.get('/api/attendance', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const dateParam = typeof req.query.date === 'string' && isValidDateStr(req.query.date) ? req.query.date : undefined;
    const monthParam = typeof req.query.month === 'string' && isValidMonthStr(req.query.month) ? req.query.month : undefined;
    const memberIdParam = typeof req.query.memberId === 'string' ? req.query.memberId : undefined;

    let records = db.attendance;
    if (req.auth!.role === 'MEMBER') {
      records = records.filter((r) => r.memberId === req.auth!.userId);
    } else if (memberIdParam) {
      records = records.filter((r) => r.memberId === memberIdParam);
    }
    if (dateParam) {
      records = records.filter((r) => r.date === dateParam);
    } else if (monthParam) {
      records = records.filter((r) => r.date.startsWith(monthParam));
    }

    res.json({
      todayIST: getTodayIST(),
      currentShiftIST: getCurrentMealShiftIST(),
      records: [...records].sort((a, b) => b.date.localeCompare(a.date)),
    });
  });

  app.post('/api/attendance/qr-checkin', requireAuth, rateLimitEndpoint(60, 60_000), async (req: AuthenticatedRequest, res) => {
    try {
      const { qrPayload, memberId: requestedMemberId, action } = req.body ?? {};
      if (!isNonEmptyString(qrPayload, 1000)) {
        res.status(400).json({ error: 'QR token or payload is required.' });
        return;
      }

      let tokenStr = qrPayload.trim();
      let explicitShift: MealType | undefined;
      if (tokenStr.startsWith('{')) {
        try {
          const parsed = JSON.parse(tokenStr) as Record<string, unknown>;
          const sigCheck = verifySignedQrObject(parsed);
          if (sigCheck.signed && !sigCheck.valid) {
            res.status(400).json({ error: 'QR signature verification failed. This QR may have been tampered with.' });
            return;
          }
          if (typeof parsed.token === 'string') tokenStr = parsed.token.trim();
          if (parsed.shift === 'LUNCH' || parsed.shift === 'DINNER') explicitShift = parsed.shift;
        } catch {
          res.status(400).json({ error: 'Malformed QR payload.' });
          return;
        }
      }

      const requestedAction: 'CHECK_IN' | 'CHECK_OUT' | 'AUTO' =
        action === 'CHECK_OUT' ? 'CHECK_OUT' : action === 'AUTO' ? 'AUTO' : 'CHECK_IN';

      const today = getTodayIST();
      const result = await updateMessDb(req, (db) => {
        const dq = db.messConfig.dailyQr;
        let matchedShift: MealType | null = null;
        if (tokenStr === dq.lunchToken) matchedShift = 'LUNCH';
        else if (tokenStr === dq.dinnerToken) matchedShift = 'DINNER';
        else if (tokenStr === dq.generalToken) matchedShift = explicitShift || getCurrentMealShiftIST();

        if (!matchedShift) {
          return {
            error: 'Invalid or rotated Daily Mess QR code. Ask the Mess Admin for the active QR code.',
            status: 400 as const,
          };
        }

        const targetMemberId =
          req.auth!.role === 'MEMBER'
            ? req.auth!.userId
            : isNonEmptyString(requestedMemberId)
              ? requestedMemberId
              : req.auth!.userId;

        const member = db.users.find((u) => u.id === targetMemberId && u.role === 'MEMBER');
        if (!member) {
          return { error: 'Active member account not found for check-in.', status: 404 as const };
        }
        if (member.status === 'RESIGNED') {
          return { error: 'Resigned members cannot check in on a previous mess.', status: 403 as const };
        }
        if (member.status === 'ARCHIVED') {
          return { error: 'Archived members cannot check in.', status: 403 as const };
        }
        if (member.mealPlanType === 'LUNCH_ONLY' && matchedShift === 'DINNER') {
          return {
            error: 'Your membership is One-Time (Lunch Only). Dinner is not included in your plan.',
            status: 403 as const,
          };
        }
        if (member.mealPlanType === 'DINNER_ONLY' && matchedShift === 'LUNCH') {
          return {
            error: 'Your membership is One-Time (Dinner Only). Lunch is not included in your plan.',
            status: 403 as const,
          };
        }

        const schedule = getOrCreateMealSchedule(db, today);
        const mealSlot = matchedShift === 'LUNCH' ? schedule.lunch : schedule.dinner;
        if (mealSlot.status === 'OFF') {
          return {
            error: `${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF today${mealSlot.note ? `: ${mealSlot.note}` : '.'}`,
            status: 400 as const,
          };
        }

        const now = new Date().toISOString();
        let rec = db.attendance.find((a) => a.memberId === member.id && a.date === today);
        const existingShiftSlot = matchedShift === 'LUNCH' ? rec?.lunchCheckIn : rec?.dinnerCheckIn;

        const shouldCheckOut =
          requestedAction === 'CHECK_OUT' ||
          (requestedAction === 'AUTO' && Boolean(existingShiftSlot) && !existingShiftSlot?.checkedOutAt);

        if (shouldCheckOut) {
          if (!existingShiftSlot) {
            return {
              error: `Check-in required first before checking out from ${matchedShift === 'LUNCH' ? 'Lunch' : 'Dinner'}.`,
              status: 400 as const,
            };
          }
          existingShiftSlot.checkedOutAt = now;
          existingShiftSlot.checkOutMethod = 'QR';
          rec!.updatedAt = now;
          const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
          return { record: rec!, shift: matchedShift, event: 'CHECK_OUT' as const, invoice };
        }

        if (!rec) {
          rec = {
            id: `att_${crypto.randomUUID()}`,
            memberId: member.id,
            date: today,
            status: 'PRESENT',
            source: 'QR',
            updatedAt: now,
          };
          db.attendance.push(rec);
        } else {
          rec.status = 'PRESENT';
          rec.source = 'QR';
          rec.updatedAt = now;
        }

        if (matchedShift === 'LUNCH') {
          rec.lunchCheckIn = {
            checkedInAt: rec.lunchCheckIn?.checkedInAt || now,
            checkedOutAt: rec.lunchCheckIn?.checkedOutAt,
            checkOutMethod: rec.lunchCheckIn?.checkOutMethod,
            method: 'QR',
            qrVersion: dq.version,
          };
        } else {
          rec.dinnerCheckIn = {
            checkedInAt: rec.dinnerCheckIn?.checkedInAt || now,
            checkedOutAt: rec.dinnerCheckIn?.checkedOutAt,
            checkOutMethod: rec.dinnerCheckIn?.checkOutMethod,
            method: 'QR',
            qrVersion: dq.version,
          };
        }

        const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
        return { record: rec, shift: matchedShift, event: 'CHECK_IN' as const, invoice };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Check-in failed.' });
    }
  });

  app.post('/api/attendance/checkout', requireAuth, rateLimitEndpoint(60, 60_000), async (req: AuthenticatedRequest, res) => {
    const { mealType, date, memberId } = req.body ?? {};
    const shift: MealType = mealType === 'DINNER' ? 'DINNER' : mealType === 'LUNCH' ? 'LUNCH' : getCurrentMealShiftIST();
    const targetDate = isValidDateStr(date) ? date : getTodayIST();
    const targetMemberId =
      req.auth!.role === 'MEMBER'
        ? req.auth!.userId
        : isNonEmptyString(memberId)
          ? memberId
          : req.auth!.userId;

    const result = await updateMessDb(req, (db) => {
      const rec = db.attendance.find((a) => a.memberId === targetMemberId && a.date === targetDate);
      const slot = shift === 'LUNCH' ? rec?.lunchCheckIn : rec?.dinnerCheckIn;
      if (!rec || !slot) {
        return {
          error: `No ${shift.toLowerCase()} check-in recorded yet for ${targetDate}.`,
          status: 400 as const,
        };
      }
      if (slot.checkedOutAt) {
        return { record: rec, shift, alreadyCheckedOut: true };
      }
      const now = new Date().toISOString();
      slot.checkedOutAt = now;
      slot.checkOutMethod = req.auth!.role === 'MEMBER' ? 'SELF' : 'MANUAL';
      rec.updatedAt = now;
      return { record: rec, shift, alreadyCheckedOut: false };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/attendance/bulk-checkout', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { mealType, date } = req.body ?? {};
    const shift: MealType = mealType === 'DINNER' ? 'DINNER' : 'LUNCH';
    const targetDate = isValidDateStr(date) ? date : getTodayIST();
    const count = await updateMessDb(req, (db) => {
      const now = new Date().toISOString();
      let updated = 0;
      for (const rec of db.attendance) {
        if (rec.date !== targetDate) continue;
        const slot = shift === 'LUNCH' ? rec.lunchCheckIn : rec.dinnerCheckIn;
        if (slot && !slot.checkedOutAt) {
          slot.checkedOutAt = now;
          slot.checkOutMethod = 'MANUAL';
          rec.updatedAt = now;
          updated += 1;
        }
      }
      return updated;
    });
    res.json({ checkedOutCount: count, shift, date: targetDate });
  });

  app.post('/api/attendance/mark', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { memberId, date, status, mealType, note } = req.body ?? {};
    if (!isNonEmptyString(memberId) || !isValidDateStr(date)) {
      res.status(400).json({ error: 'Valid memberId and YYYY-MM-DD date are required.' });
      return;
    }
    if (status !== 'PRESENT' && status !== 'ABSENT' && status !== 'ON_LEAVE') {
      res.status(400).json({ error: 'status must be PRESENT, ABSENT, or ON_LEAVE.' });
      return;
    }

    const result = await updateMessDb(req, (db) => {
      const member = db.users.find((u) => u.id === memberId && u.role === 'MEMBER');
      if (!member) {
        return { error: 'Member not found.', status: 404 as const };
      }
      if (member.status === 'RESIGNED') {
        return { error: `${member.name} is marked RESIGNED. No attendance activity can be performed on previous mess records.`, status: 403 as const };
      }
      if (member.status === 'ARCHIVED') {
        return { error: `${member.name} is archived. Reactivate first before marking attendance.`, status: 403 as const };
      }
      const sched = getOrCreateMealSchedule(db, date);
      if (status === 'PRESENT') {
        if (mealType === 'LUNCH' && sched.lunch.status === 'OFF') {
          return { error: `Lunch is OFF on ${date}. Cannot mark Lunch PRESENT.`, status: 400 as const };
        }
        if (mealType === 'DINNER' && sched.dinner.status === 'OFF') {
          return { error: `Dinner is OFF on ${date}. Cannot mark Dinner PRESENT.`, status: 400 as const };
        }
        if (sched.lunch.status === 'OFF' && sched.dinner.status === 'OFF') {
          return { error: `Both Lunch and Dinner are OFF on ${date}.`, status: 400 as const };
        }
      }

      const now = new Date().toISOString();
      let rec = db.attendance.find((a) => a.memberId === member.id && a.date === date);
      if (!rec) {
        rec = {
          id: `att_${crypto.randomUUID()}`,
          memberId: member.id,
          date,
          status,
          source: 'MANUAL',
          note: typeof note === 'string' ? note.trim() : undefined,
          updatedAt: now,
        };
        db.attendance.push(rec);
      } else {
        rec.status = status;
        rec.source = 'MANUAL';
        rec.note = typeof note === 'string' ? note.trim() : rec.note;
        rec.updatedAt = now;
        if (status !== 'PRESENT') {
          delete rec.lunchCheckIn;
          delete rec.dinnerCheckIn;
        }
      }

      if (status === 'PRESENT') {
        const shift: MealType = mealType === 'LUNCH' || mealType === 'DINNER' ? mealType : sched.lunch.status === 'ON' ? 'LUNCH' : 'DINNER';
        if (shift === 'LUNCH') {
          rec.lunchCheckIn = rec.lunchCheckIn ?? { checkedInAt: now, method: 'MANUAL' };
        } else {
          rec.dinnerCheckIn = rec.dinnerCheckIn ?? { checkedInAt: now, method: 'MANUAL' };
        }
      }

      const invoice = recalculateMemberInvoice(db, member, date.slice(0, 7));
      // Sync next month if cross-month streak changed
      const nextMonth = addDays(date.slice(0, 7) + '-28', 7).slice(0, 7);
      if (nextMonth <= getCurrentMonthIST()) {
        recalculateMemberInvoice(db, member, nextMonth);
      }
      return { record: rec, invoice };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/attendance/process-eod', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const targetDate = isValidDateStr(req.body?.date) ? req.body.date : getTodayIST();
    const summary = await updateMessDb(req, (db) => processEodAutoAbsent(db, targetDate));
    res.json(summary);
  });

  // ---------------------------------------------------------------------------
  // Leaves
  // ---------------------------------------------------------------------------
  app.get('/api/leaves', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    let leaves = db.leaves;
    if (req.auth!.role === 'MEMBER') {
      leaves = leaves.filter((l) => l.memberId === req.auth!.userId);
    }
    const enriched = [...leaves]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((l) => ({
        ...l,
        memberName: l.memberName || resolveMemberDisplay(db, l.memberId).name,
      }));
    res.json({ leaves: enriched });
  });

  app.post('/api/leaves', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { startDate, endDate, reason, memberId } = req.body ?? {};
    if (!isValidDateStr(startDate) || !isValidDateStr(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Valid startDate and endDate (YYYY-MM-DD) are required.' });
      return;
    }
    const targetMemberId =
      req.auth!.role === 'MEMBER' ? req.auth!.userId : isNonEmptyString(memberId) ? memberId : '';
    if (!targetMemberId) {
      res.status(400).json({ error: 'memberId is required.' });
      return;
    }

    const result = await updateMessDb(req, (db) => {
      const member = db.users.find((u) => u.id === targetMemberId && u.role === 'MEMBER');
      if (!member) return { error: 'Member not found.', status: 404 as const };
      const now = new Date().toISOString();
      const autoApprove = req.auth!.role === 'ADMIN' || req.auth!.role === 'STAFF';
      const leave = {
        id: `lv_${crypto.randomUUID()}`,
        memberId: member.id,
        startDate,
        endDate,
        reason: typeof reason === 'string' ? reason.trim().slice(0, 240) : '',
        status: autoApprove ? ('APPROVED' as const) : ('PENDING' as const),
        createdAt: now,
        reviewedAt: autoApprove ? now : undefined,
        reviewedBy: autoApprove ? req.auth!.email : undefined,
      };
      db.leaves.push(leave);

      if (autoApprove) {
        const months = new Set<string>();
        for (const d of enumerateDates(startDate, endDate)) {
          months.add(d.slice(0, 7));
          const existing = db.attendance.find((a) => a.memberId === member.id && a.date === d);
          if (!existing) {
            db.attendance.push({
              id: `att_${crypto.randomUUID()}`,
              memberId: member.id,
              date: d,
              status: 'ON_LEAVE',
              source: 'LEAVE_APPROVED',
              note: leave.reason || 'Approved leave',
              updatedAt: now,
            });
          } else if (existing.status !== 'PRESENT') {
            existing.status = 'ON_LEAVE';
            existing.source = 'LEAVE_APPROVED';
            existing.updatedAt = now;
          }
        }
        months.forEach((m) => recalculateMemberInvoice(db, member, m));
      }
      return { leave: { ...leave, memberName: member.name } };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.patch('/api/leaves/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { status } = req.body ?? {};
    if (status !== 'APPROVED' && status !== 'REJECTED') {
      res.status(400).json({ error: 'status must be APPROVED or REJECTED.' });
      return;
    }
    const result = await updateMessDb(req, (db) => {
      const leave = db.leaves.find((l) => l.id === req.params.id);
      if (!leave) return { error: 'Leave request not found.', status: 404 as const };
      const member = db.users.find((u) => u.id === leave.memberId);
      if (member?.status === 'RESIGNED') {
        return { error: `${member.name} is marked RESIGNED. No leave actions are permitted.`, status: 403 as const };
      }
      const now = new Date().toISOString();
      leave.status = status;
      leave.reviewedAt = now;
      leave.reviewedBy = req.auth!.email;

      if (status === 'APPROVED' && member) {
        const months = new Set<string>();
        for (const d of enumerateDates(leave.startDate, leave.endDate)) {
          months.add(d.slice(0, 7));
          const existing = db.attendance.find((a) => a.memberId === member.id && a.date === d);
          if (!existing) {
            db.attendance.push({
              id: `att_${crypto.randomUUID()}`,
              memberId: member.id,
              date: d,
              status: 'ON_LEAVE',
              source: 'LEAVE_APPROVED',
              note: leave.reason || 'Approved leave',
              updatedAt: now,
            });
          } else if (existing.status !== 'PRESENT') {
            existing.status = 'ON_LEAVE';
            existing.source = 'LEAVE_APPROVED';
            existing.updatedAt = now;
          }
        }
        months.forEach((m) => recalculateMemberInvoice(db, member, m));
      }
      return { leave: { ...leave, memberName: member?.name ?? 'Member' } };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // ---------------------------------------------------------------------------
  // Billing, Rebates, Extras, Razorpay Checkout, UPI Proofs & Cash Payments
  // ---------------------------------------------------------------------------
  app.get('/api/billing/invoices', requireAuth, async (req: AuthenticatedRequest, res) => {
    const month = isValidMonthStr(req.query.month) ? req.query.month : getCurrentMonthIST();
    const result = await updateMessDb(req, (db) => {
      if (req.auth!.role === 'MEMBER') {
        const member = db.users.find((u) => u.id === req.auth!.userId);
        if (!member) return { invoices: [], extras: [], month };
        const inv = recalculateMemberInvoice(db, member, month);
        const extras = db.extraCharges.filter((e) => e.memberId === member.id && e.month === month);
        return { invoices: [inv], extras, month };
      }
      recalculateInvoicesForMonth(db, month);
      const invoices = db.invoices
        .filter((i) => i.month === month)
        .map((i) => ({
          ...i,
          memberName: i.memberName || resolveMemberDisplay(db, i.memberId).name,
        }));
      const extras = db.extraCharges.filter((e) => e.month === month);
      return { invoices, extras, month };
    });
    res.json(result);
  });

  app.post('/api/billing/recalculate', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const month = isValidMonthStr(req.body?.month) ? req.body.month : getCurrentMonthIST();
    const invoices = await updateMessDb(req, (db) => recalculateInvoicesForMonth(db, month));
    res.json({ invoices, month });
  });

  app.post('/api/billing/extras', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const { memberId, date, description, amount } = req.body ?? {};
    if (!isNonEmptyString(memberId) || !isNonEmptyString(description, 160) || typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'memberId, description, and positive amount are required.' });
      return;
    }
    const chargeDate = isValidDateStr(date) ? date : getTodayIST();
    const month = chargeDate.slice(0, 7);

    const result = await updateMessDb(req, (db, rootDb) => {
      const member = db.users.find((u) => u.id === memberId && u.role === 'MEMBER');
      if (!member) return { error: 'Member not found.', status: 404 as const };
      if (member.status === 'RESIGNED') {
        return { error: `${member.name} is marked RESIGNED. No extra charges can be added.`, status: 403 as const };
      }
      const existingInv = db.invoices.find((i) => i.memberId === member.id && i.month === month);
      if (existingInv?.locked) {
        return { error: `Invoice for ${month} is paid and locked. Add extras to the current open month instead.`, status: 400 as const };
      }
      const actorName = resolveActorName(rootDb, db, req.auth);
      const extra = {
        id: `ext_${crypto.randomUUID()}`,
        memberId: member.id,
        month,
        date: chargeDate,
        description: description.trim(),
        amount: Math.round(amount),
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      db.extraCharges.push(extra);
      const invoice = recalculateMemberInvoice(db, member, month);
      return { extra, invoice };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.post('/api/payments/razorpay/create-order', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const month = isValidMonthStr(req.body?.month) ? req.body.month : getCurrentMonthIST();
      const targetMemberId = req.auth!.role === 'MEMBER' ? req.auth!.userId : String(req.body?.memberId || '');
      if (!targetMemberId) {
        res.status(400).json({ error: 'memberId is required.' });
        return;
      }
      if (!isRazorpayConfigured()) {
        res.status(503).json({
          configured: false,
          error: 'Razorpay keys (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured. Pay via UPI QR & UTR proof or Cash.',
        });
        return;
      }

      const prep = await updateMessDb(req, (db) => {
        const member = db.users.find((u) => u.id === targetMemberId && u.role === 'MEMBER');
        if (!member) return null;
        return {
          inv: recalculateMemberInvoice(db, member, month),
          messId: db.messConfig.id,
        };
      });

      if (!prep) {
        res.status(404).json({ error: 'Member invoice not found.' });
        return;
      }
      const { inv, messId } = prep;
      if (inv.netPayable <= 0) {
        res.status(400).json({ error: 'No payable balance remaining on this invoice.' });
        return;
      }

      const order = await createRazorpayOrder({
        amountInr: inv.netPayable,
        receipt: `fee_${month}_${inv.memberId.slice(-8)}`,
        notes: {
          purpose: 'MESS_FEE',
          memberId: inv.memberId,
          month,
          invoiceId: inv.id,
          messId,
        },
      });
      res.json({ order, invoice: inv });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Razorpay order creation failed.' });
    }
  });

  app.post('/api/payments/razorpay/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, month, memberId } = req.body ?? {};
      if (!isNonEmptyString(razorpay_order_id) || !isNonEmptyString(razorpay_payment_id) || !isNonEmptyString(razorpay_signature)) {
        res.status(400).json({ error: 'Razorpay payment verification parameters are required.' });
        return;
      }

      const targetMemberId = req.auth!.role === 'MEMBER' ? req.auth!.userId : String(memberId || req.auth!.userId);
      const targetMonth = isValidMonthStr(month) ? month : getCurrentMonthIST();

      const captured = await verifyAndFetchRazorpayCapture({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
        expectedPurpose: 'MESS_FEE',
        expectedMemberId: targetMemberId,
      });

      const result = await updateMessDb(req, (db) => {
        const member = db.users.find((u) => u.id === targetMemberId && u.role === 'MEMBER');
        if (!member) return { error: 'Member not found.', status: 404 as const };
        const existing = db.payments.find((p) => p.razorpayPaymentId === razorpay_payment_id);
        if (existing) {
          const inv = recalculateMemberInvoice(db, member, targetMonth);
          return { payment: existing, invoice: inv };
        }
        const inv = recalculateMemberInvoice(db, member, targetMonth);
        const now = new Date().toISOString();
        const payment = {
          id: `pay_${crypto.randomUUID()}`,
          invoiceId: inv.id,
          memberId: member.id,
          memberName: member.name,
          month: targetMonth,
          amount: captured.amountInr,
          method: 'RAZORPAY' as const,
          status: 'VERIFIED' as const,
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          receiptNumber: makeReceiptNumber(),
          createdAt: now,
          verifiedAt: now,
          verifiedBy: 'Razorpay Checkout',
        };
        db.payments.push(payment);
        const updatedInvoice = recalculateMemberInvoice(db, member, targetMonth);
        return { payment, invoice: updatedInvoice };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Payment verification failed.' });
    }
  });

  app.post('/api/payments/submit-proof', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { month, amount, utrOrRef, proofImageBase64 } = req.body ?? {};
      const targetMonth = isValidMonthStr(month) ? month : getCurrentMonthIST();
      if (!isNonEmptyString(utrOrRef, 80) || utrOrRef.trim().length < 4 || typeof amount !== 'number' || amount <= 0) {
        res.status(400).json({ error: 'Valid payment amount and UTR/reference ID (min 4 characters) are required.' });
        return;
      }
      const cleanUtr = utrOrRef.trim();

      const preCheck = await readMessDb(req);
      if (
        preCheck.payments.some(
          (p) => p.status !== 'REJECTED' && p.utrOrRef?.trim().toLowerCase() === cleanUtr.toLowerCase()
        )
      ) {
        res.status(409).json({ error: 'This UTR / transaction reference has already been submitted.' });
        return;
      }

      let proofImageUrl: string | undefined;
      if (isNonEmptyString(proofImageBase64, 8_000_000)) {
        const saved = await saveImageAsset(proofImageBase64, 'payment_proof');
        proofImageUrl = saved.url;
      }

      const result = await updateMessDb(req, (db) => {
        if (
          db.payments.some(
            (p) => p.status !== 'REJECTED' && p.utrOrRef?.trim().toLowerCase() === cleanUtr.toLowerCase()
          )
        ) {
          return { error: 'Duplicate UTR reference detected.', status: 409 as const };
        }
        const member = db.users.find((u) => u.id === req.auth!.userId && u.role === 'MEMBER');
        if (!member) return { error: 'Member account required to submit payment proof.', status: 403 as const };
        const inv = recalculateMemberInvoice(db, member, targetMonth);
        const now = new Date().toISOString();
        const payment = {
          id: `pay_${crypto.randomUUID()}`,
          invoiceId: inv.id,
          memberId: member.id,
          memberName: member.name,
          month: targetMonth,
          amount: Math.round(amount),
          method: 'UPI_QR' as const,
          status: 'PENDING_VERIFICATION' as const,
          utrOrRef: cleanUtr,
          proofImageUrl,
          receiptNumber: makeReceiptNumber(),
          createdAt: now,
        };
        db.payments.push(payment);
        return { payment, invoice: inv };
      });

      if ('error' in result) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not submit payment proof.' });
    }
  });

  app.post('/api/payments/record-offline', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const { memberId, month, amount, method, utrOrRef } = req.body ?? {};
    const targetMonth = isValidMonthStr(month) ? month : getCurrentMonthIST();
    if (!isNonEmptyString(memberId) || typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'memberId and positive amount are required.' });
      return;
    }
    const payMethod: PaymentMethod = method === 'UPI_QR' ? 'UPI_QR' : 'CASH';

    const result = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const member = db.users.find((u) => u.id === memberId && u.role === 'MEMBER');
      if (!member) return { error: 'Member not found.', status: 404 as const };
      if (member.status === 'RESIGNED') {
        return { error: `${member.name} is marked RESIGNED. No payment activity is permitted on previous mess.`, status: 403 as const };
      }
      const inv = recalculateMemberInvoice(db, member, targetMonth);
      const now = new Date().toISOString();
      const payment = {
        id: `pay_${crypto.randomUUID()}`,
        invoiceId: inv.id,
        memberId: member.id,
        memberName: member.name,
        month: targetMonth,
        amount: Math.round(amount),
        method: payMethod,
        status: 'VERIFIED' as const,
        utrOrRef: typeof utrOrRef === 'string' ? utrOrRef.trim() : undefined,
        receiptNumber: makeReceiptNumber(),
        createdAt: now,
        verifiedAt: now,
        verifiedBy: actorName,
      };
      db.payments.push(payment);
      const updatedInvoice = recalculateMemberInvoice(db, member, targetMonth);
      return { payment, invoice: updatedInvoice };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.patch('/api/payments/:id/verify', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const { action, rejectionReason } = req.body ?? {};
    if (action !== 'APPROVE' && action !== 'REJECT') {
      res.status(400).json({ error: 'action must be APPROVE or REJECT.' });
      return;
    }

    const result = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const payment = db.payments.find((p) => p.id === req.params.id);
      if (!payment) return { error: 'Payment record not found.', status: 404 as const };
      if (payment.status !== 'PENDING_VERIFICATION') {
        return { error: 'Payment has already been reviewed.', status: 400 as const };
      }
      const now = new Date().toISOString();
      payment.status = action === 'APPROVE' ? 'VERIFIED' : 'REJECTED';
      payment.verifiedAt = now;
      payment.verifiedBy = actorName;
      if (action === 'REJECT' && typeof rejectionReason === 'string') {
        payment.rejectionReason = rejectionReason.trim();
      }
      const member = db.users.find((u) => u.id === payment.memberId);
      const invoice = member ? recalculateMemberInvoice(db, member, payment.month) : undefined;
      return { payment, invoice };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get('/api/payments', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const monthParam = isValidMonthStr(req.query.month) ? req.query.month : undefined;
    let payments = db.payments;
    if (req.auth!.role === 'MEMBER') {
      payments = payments.filter((p) => p.memberId === req.auth!.userId);
    }
    if (monthParam) {
      payments = payments.filter((p) => p.month === monthParam);
    }
    res.json({
      payments: [...payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  // ---------------------------------------------------------------------------
  // Expenses & Diner Feedback & WhatsApp Logs
  // ---------------------------------------------------------------------------
  app.get('/api/expenses', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const monthParam = isValidMonthStr(req.query.month) ? req.query.month : undefined;
    let expenses = db.expenses;
    if (monthParam) expenses = expenses.filter((e) => e.month === monthParam);
    res.json({
      expenses: [...expenses].sort((a, b) => b.date.localeCompare(a.date)),
    });
  });

  app.post('/api/expenses', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { date, category, description, amount, paymentMode } = req.body ?? {};
    const expDate = isValidDateStr(date) ? date : getTodayIST();
    const validCategories: ExpenseCategory[] = [
      'GROCERIES',
      'VEGETABLES',
      'DAIRY',
      'FUEL_GAS',
      'STAFF',
      'UTILITIES',
      'OTHER',
    ];
    const expCat: ExpenseCategory = validCategories.includes(category) ? category : 'OTHER';
    const validPaymentMode: ExpensePaymentMode =
      paymentMode === 'UPI' || paymentMode === 'BANK' ? paymentMode : 'CASH';
    if (!isNonEmptyString(description, 200) || typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'description and positive amount are required.' });
      return;
    }
    const expense = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const rec = {
        id: `exp_${crypto.randomUUID()}`,
        date: expDate,
        month: expDate.slice(0, 7),
        category: expCat,
        description: description.trim(),
        amount: Math.round(amount),
        paymentMode: validPaymentMode,
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      db.expenses.push(rec);
      return rec;
    });
    res.status(201).json({ expense });
  });

  app.delete('/api/expenses/:id', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const removed = await updateMessDb(req, (db) => {
      const idx = db.expenses.findIndex((e) => e.id === req.params.id);
      if (idx === -1) return false;
      db.expenses.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/feedback', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const dateParam = typeof req.query.date === 'string' && isValidDateStr(req.query.date)
      ? req.query.date
      : getTodayIST();
    let list = db.feedback;
    if (req.auth!.role === 'MEMBER') {
      list = list.filter((f) => f.memberId === req.auth!.userId);
    }
    const enriched = [...list]
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
      .map((f) => ({
        ...f,
        memberName: f.memberName || resolveMemberDisplay(db, f.memberId).name,
      }));
    const dailySummary = computeDailyFoodRatingSummary(db, dateParam, req.auth!.userId);
    res.json({ feedback: enriched, dailySummary });
  });

  app.get('/api/feedback/daily', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const dateParam = typeof req.query.date === 'string' && isValidDateStr(req.query.date)
      ? req.query.date
      : getTodayIST();
    const dailySummary = computeDailyFoodRatingSummary(db, dateParam, req.auth!.userId);
    res.json({ dailySummary });
  });

  app.post('/api/feedback', requireAuth, rateLimitEndpoint(30, 10 * 60_000), async (req: AuthenticatedRequest, res) => {
    const {
      date,
      mealType,
      rating,
      tasteRating,
      hygieneRating,
      quantityRating,
      tags,
      comment,
    } = req.body ?? {};
    const today = getTodayIST();
    const fbDate = isValidDateStr(date) ? date : today;
    if (req.auth!.role === 'MEMBER' && fbDate > today) {
      res.status(400).json({ error: 'Cannot rate a meal for a future date.' });
      return;
    }
    const fbMeal: MealType = mealType === 'DINNER' ? 'DINNER' : 'LUNCH';
    if (typeof rating !== 'number' || Number.isNaN(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Valid star rating between 1 and 5 is required.' });
      return;
    }
    const numRating = Math.min(5, Math.max(1, Math.round(rating)));
    const parseOptSub = (val: unknown): number | undefined =>
      typeof val === 'number' && !Number.isNaN(val) && val >= 1 && val <= 5
        ? Math.min(5, Math.max(1, Math.round(val)))
        : undefined;
    const cleanComment = typeof comment === 'string' ? comment.trim().slice(0, 400) : '';
    const cleanTags: FoodQualityTag[] = Array.isArray(tags)
      ? Array.from(
          new Set(
            tags.filter((t): t is FoodQualityTag =>
              typeof t === 'string' && VALID_FOOD_QUALITY_TAGS.includes(t as FoodQualityTag)
            )
          )
        )
      : [];

    const result = await updateMessDb(req, (db) => {
      const schedule = getOrCreateMealSchedule(db, fbDate);
      const shiftSlot = fbMeal === 'LUNCH' ? schedule.lunch : schedule.dinner;
      if (req.auth!.role === 'MEMBER' && shiftSlot.status === 'OFF') {
        return {
          error: `${fbMeal === 'LUNCH' ? 'Lunch' : 'Dinner'} service was marked OFF on ${fbDate}.`,
          status: 400 as const,
        };
      }
      const user = db.users.find((u) => u.id === req.auth!.userId);
      const nowIso = new Date().toISOString();
      const menuItemsSnapshot = [...shiftSlot.items];
      const existing = db.feedback.find(
        (f) => f.memberId === req.auth!.userId && f.date === fbDate && f.mealType === fbMeal
      );

      let savedItem;
      let updated = false;
      if (existing) {
        existing.rating = numRating;
        existing.tasteRating = parseOptSub(tasteRating);
        existing.hygieneRating = parseOptSub(hygieneRating);
        existing.quantityRating = parseOptSub(quantityRating);
        existing.tags = cleanTags.length > 0 ? cleanTags : undefined;
        existing.menuItemsSnapshot = menuItemsSnapshot;
        existing.comment = cleanComment;
        existing.updatedAt = nowIso;
        savedItem = existing;
        updated = true;
      } else {
        savedItem = {
          id: `fb_${crypto.randomUUID()}`,
          memberId: req.auth!.userId,
          date: fbDate,
          mealType: fbMeal,
          rating: numRating,
          tasteRating: parseOptSub(tasteRating),
          hygieneRating: parseOptSub(hygieneRating),
          quantityRating: parseOptSub(quantityRating),
          tags: cleanTags.length > 0 ? cleanTags : undefined,
          menuItemsSnapshot,
          comment: cleanComment,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.feedback.push(savedItem);
      }

      const dailySummary = computeDailyFoodRatingSummary(db, fbDate, req.auth!.userId);
      return {
        updated,
        feedback: { ...savedItem, memberName: user?.name ?? 'Member' },
        dailySummary,
      };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.status(result.updated ? 200 : 201).json({
      feedback: result.feedback,
      updated: result.updated,
      dailySummary: result.dailySummary,
    });
  });

  app.get('/api/whatsapp/logs', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json({
      configured: isWhatsAppConfigured(),
      planAllowed: hasPlanFeature(db.messConfig, 'WHATSAPP_ALERTS'),
      logs: db.whatsappLogs.slice(0, 50),
    });
  });

  app.post('/api/whatsapp/send-due-reminders', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const month = isValidMonthStr(req.body?.month) ? req.body.month : getCurrentMonthIST();
    const rootDb = await readDb();
    const targetMessId = resolveRequestedMessId(req, rootDb);
    const db = resolveMessWorkspace(rootDb, targetMessId);
    const gate = enforcePlanFeature(db, 'WHATSAPP_ALERTS');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const invoices = db.invoices.filter((i) => i.month === month && i.netPayable > 0);
    const targets = invoices
      .map((inv) => ({
        inv,
        member: db.users.find((u) => u.id === inv.memberId && u.status === 'ACTIVE'),
      }))
      .filter((x) => x.member && x.member.phone.trim().length >= 10);

    if (targets.length === 0) {
      res.json({ sent: 0, logs: [], message: 'No active members with phone numbers have pending dues for this month.' });
      return;
    }

    if (!isWhatsAppConfigured()) {
      const now = new Date().toISOString();
      const actor = resolveActorName(rootDb, db, req.auth);
      const shareLinks = targets.slice(0, 40).map(({ inv, member }) => {
        const message = `[${db.messConfig.name}] Fee reminder for ${month}: Net payable is INR ${inv.netPayable} (Rebate applied: INR ${inv.rebateAmount}). Pay via Annix app.`;
        return {
          memberName: member!.name,
          memberCode: member!.memberCode,
          phone: member!.phone,
          amountDue: inv.netPayable,
          waUrl: buildWhatsAppShareUrl(member!.phone, message),
          message,
        };
      });

      const noticeTitle = `Fee Due Reminder — ${month}`;
      const logs = shareLinks.map((s) => ({
        id: `wa_${crypto.randomUUID()}`,
        recipientPhone: s.phone,
        memberName: s.memberName,
        event: 'FEE_DUE_REMINDER',
        message: s.message,
        status: 'SENT' as const,
        detail: 'In-App Notice posted + 1-click wa.me share link generated (Zero-API mode).',
        createdAt: now,
      }));

      await updateMessDb(req, (state) => {
        if (!state.notices.some((n) => n.title === noticeTitle)) {
          state.notices.unshift({
            id: `ntc_${crypto.randomUUID()}`,
            title: noticeTitle,
            body: `Monthly mess invoices for ${month} are open. Members with pending balance can view their exact rebate deduction & UPI Payment QR in the Billing tab.`,
            priority: 'URGENT',
            createdBy: actor,
            createdAt: now,
          });
          state.notices = state.notices.slice(0, 60);
        }
        state.whatsappLogs.unshift(...logs);
        state.whatsappLogs = state.whatsappLogs.slice(0, 200);
      });

      res.json({
        configured: false,
        mode: 'BUILTIN_NOTICE_AND_LINKS',
        attempted: shareLinks.length,
        sent: shareLinks.length,
        shareLinks,
        logs,
        message: `Published in-app Fee Reminder Notice and prepared ${shareLinks.length} direct WhatsApp (wa.me) links with zero external API keys.`,
      });
      return;
    }

    const logs = await Promise.all(
      targets.slice(0, 40).map(({ inv, member }) =>
        sendWhatsAppMessage({
          recipientPhone: member!.phone,
          memberName: member!.name,
          event: 'FEE_DUE_REMINDER',
          message: `[${db.messConfig.name}] Fee reminder for ${month}: Net payable is INR ${inv.netPayable} (Rebate applied: INR ${inv.rebateAmount}). Pay via Annix app.`,
        })
      )
    );

    await updateMessDb(req, (state) => {
      state.whatsappLogs.unshift(...logs);
      state.whatsappLogs = state.whatsappLogs.slice(0, 200);
    });

    res.json({
      configured: true,
      attempted: logs.length,
      sent: logs.filter((l) => l.status === 'SENT').length,
      logs,
    });
  });

  // ---------------------------------------------------------------------------
  // Real Email Dispatch System (Resend HTTP API / SMTP + Built-In Mailto & In-App Fallback)
  // ---------------------------------------------------------------------------
  app.get('/api/email/status', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json({
      configured: isEmailConfigured(),
      provider: getEmailProvider(),
      planAllowed: hasPlanFeature(db.messConfig, 'EMAIL_AUTOMATION'),
      emailSettings: toPublicMessConfig(db.messConfig).emailSettings,
    });
  });

  app.get('/api/email/logs', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json({
      configured: isEmailConfigured(),
      provider: getEmailProvider(),
      logs: db.emailLogs.slice(0, 60),
    });
  });

  app.post('/api/email/test', requireAuth, requireRole('ADMIN'), rateLimitEndpoint(10, 10 * 60_000), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const gate = enforcePlanFeature(db, 'EMAIL_AUTOMATION');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const targetEmail = sanitizeEmail(req.body?.toEmail) || req.auth!.email;
    if (!isValidEmail(targetEmail)) {
      res.status(400).json({ error: 'Please provide a valid recipient email address.' });
      return;
    }
    const subject = `[${db.messConfig.name}] Annix Email Dispatch Verified`;
    const bodyText = `Hello,\n\nThis is a live test message from ${db.messConfig.name} on Annix.\n\nMonthly billing notices and member onboarding alerts are ready.\n\n— Annix`;

    if (!isEmailConfigured()) {
      const mailtoUrl = buildMailtoUrl(targetEmail, subject, bodyText);
      res.json({
        ok: true,
        configured: false,
        provider: 'NONE',
        mode: 'MAILTO_FALLBACK',
        mailtoUrl,
        message: 'Zero-API Mailto Composer ready — click to open in your device email app, or optionally add SMTP/Resend for background sending.',
      });
      return;
    }
    const log = await sendEmailMessage({
      recipientEmail: targetEmail,
      recipientName: db.messConfig.name,
      replyTo: db.messConfig.emailSettings?.replyToEmail || undefined,
      event: 'TEST_EMAIL',
      subject,
      text: bodyText,
    });

    await updateMessDb(req, (state) => {
      state.emailLogs.unshift(log);
      state.emailLogs = state.emailLogs.slice(0, 200);
    });

    if (log.status !== 'SENT') {
      res.status(502).json({ ok: false, error: log.detail, log });
      return;
    }
    res.json({ ok: true, configured: true, provider: log.provider, log });
  });

  app.post('/api/email/send-due-reminders', requireAuth, requireRole('ADMIN'), rateLimitEndpoint(10, 10 * 60_000), async (req: AuthenticatedRequest, res) => {
    const month = isValidMonthStr(req.body?.month) ? req.body.month : getCurrentMonthIST();
    const rootDb = await readDb();
    const targetMessId = resolveRequestedMessId(req, rootDb);
    const db = resolveMessWorkspace(rootDb, targetMessId);
    const gate = enforcePlanFeature(db, 'EMAIL_AUTOMATION');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }

    const invoices = db.invoices.filter((i) => i.month === month && i.netPayable > 0);
    const targets = invoices
      .map((inv) => ({
        inv,
        member: db.users.find((u) => u.id === inv.memberId && u.status === 'ACTIVE'),
      }))
      .filter((x) => x.member && isValidEmail(x.member.email));

    if (targets.length === 0) {
      res.json({
        configured: isEmailConfigured(),
        provider: getEmailProvider(),
        attempted: 0,
        sent: 0,
        failed: 0,
        logs: [],
        message: 'No active members with pending dues and valid emails found for this month.',
      });
      return;
    }

    if (!isEmailConfigured()) {
      const now = new Date().toISOString();
      const actor = resolveActorName(rootDb, db, req.auth);
      const mailtoLinks = targets.slice(0, 40).map(({ inv, member }) => {
        const subject = `[${db.messConfig.name}] Mess Fee Reminder (${month}) — INR ${inv.netPayable} Due`;
        const body = `Hello ${member!.name} (${member!.memberCode}),\n\nHere is your ${month} mess billing summary for ${db.messConfig.name}:\n• Base + Extras: INR ${inv.baseFee + inv.extrasTotal}\n• Continuous-Absence Rebate: -INR ${inv.rebateAmount}\n• Paid So Far: INR ${inv.paidTotal}\n• Net Payable Balance: INR ${inv.netPayable}\n\nPlease settle your balance via UPI QR inside your Annix app.\n\n— ${db.messConfig.name}`;
        return {
          memberName: member!.name,
          memberCode: member!.memberCode,
          email: member!.email,
          amountDue: inv.netPayable,
          mailtoUrl: buildMailtoUrl(member!.email, subject, body),
        };
      });

      const noticeTitle = `Fee Due Reminder — ${month}`;
      await updateMessDb(req, (state) => {
        if (!state.notices.some((n) => n.title === noticeTitle)) {
          state.notices.unshift({
            id: `ntc_${crypto.randomUUID()}`,
            title: noticeTitle,
            body: `Monthly mess invoices for ${month} are open. Members with pending balance can check their itemized rebate and UPI QR in the Billing tab.`,
            priority: 'URGENT',
            createdBy: actor,
            createdAt: now,
          });
          state.notices = state.notices.slice(0, 60);
        }
      });

      res.json({
        configured: false,
        provider: 'NONE',
        mode: 'MAILTO_AND_IN_APP',
        attempted: mailtoLinks.length,
        sent: 0,
        mailtoLinks,
        logs: [],
        message: `Published in-app Fee Reminder Notice and prepared ${mailtoLinks.length} 1-click email (mailto:) links with zero external API keys.`,
      });
      return;
    }

    const replyTo = db.messConfig.emailSettings?.replyToEmail || undefined;
    const logs = await Promise.all(
      targets.slice(0, 40).map(({ inv, member }) =>
        sendEmailMessage({
          recipientEmail: member!.email,
          recipientName: member!.name,
          replyTo,
          event: 'FEE_DUE_REMINDER',
          subject: `[${db.messConfig.name}] Mess Fee Reminder (${month}) — ₹${inv.netPayable} Due`,
          text: `Hello ${member!.name} (${member!.memberCode}),\n\nHere is your ${month} mess billing summary for ${db.messConfig.name}:\n• Base + Extras: ₹${inv.baseFee + inv.extrasTotal}\n• Continuous-Absence Rebate: -₹${inv.rebateAmount}\n• Paid So Far: ₹${inv.paidTotal}\n• Net Payable Balance: ₹${inv.netPayable}\n\nPlease settle your balance via UPI QR or Razorpay inside your Annix app.\n\n— ${db.messConfig.name}`,
        })
      )
    );

    await updateMessDb(req, (state) => {
      state.emailLogs.unshift(...logs);
      state.emailLogs = state.emailLogs.slice(0, 200);
    });

    res.json({
      configured: true,
      provider: getEmailProvider(),
      attempted: logs.length,
      sent: logs.filter((l) => l.status === 'SENT').length,
      failed: logs.filter((l) => l.status !== 'SENT').length,
      logs,
    });
  });

  // ---------------------------------------------------------------------------
  // Built-In Statistical & Optional Gemini Operations Routes
  // ---------------------------------------------------------------------------
  app.post('/api/ai/menu-planner', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    try {
      const db = await readMessDb(req);
      const gate = enforcePlanFeature(db, 'AI_PLANNER_FORECAST');
      if (gate) {
        res.status(gate.status).json(gate.body);
        return;
      }
      const days = typeof req.body?.days === 'number' ? req.body.days : 7;
      const focusNote = typeof req.body?.focusNote === 'string' ? req.body.focusNote : '';
      const result = await generateSmartMenuPlan(db, { days, focusNote });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Smart Menu Planner failed.' });
    }
  });

  app.post('/api/ai/demand-forecast', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    try {
      const db = await readMessDb(req);
      const gate = enforcePlanFeature(db, 'AI_PLANNER_FORECAST');
      if (gate) {
        res.status(gate.status).json(gate.body);
        return;
      }
      const targetDate = isValidDateStr(req.body?.date) ? req.body.date : getTodayIST();
      const result = await generateDemandForecast(db, targetDate);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Demand Forecast failed.' });
    }
  });

  app.post('/api/ai/monthly-digest', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    try {
      const db = await readMessDb(req);
      const gate = enforcePlanFeature(db, 'AI_MARGIN_DIGEST');
      if (gate) {
        res.status(gate.status).json(gate.body);
        return;
      }
      const month = isValidMonthStr(req.body?.month) ? req.body.month : getCurrentMonthIST();
      const result = await generateMonthlyDigest(db, month);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Monthly Digest failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // MessMate Industrial Operations: Analytics, Meal RSVP, Pass Scan, Inventory, Notices & Tickets
  // ---------------------------------------------------------------------------
  app.get('/api/analytics/summary', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json(computeAnalyticsSummary(db));
  });

  app.get('/api/meals/rsvp', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const today = getTodayIST();
    const dateParam = isValidDateStr(req.query.date) ? req.query.date : undefined;
    let rsvps = db.mealRsvps;
    if (req.auth!.role === 'MEMBER') {
      rsvps = rsvps.filter((r) => r.memberId === req.auth!.userId);
    }
    if (dateParam) {
      rsvps = rsvps.filter((r) => r.date === dateParam);
    } else {
      rsvps = rsvps.filter((r) => r.date >= today);
    }
    const enriched = rsvps.map((r) => {
      const info = resolveMemberDisplay(db, r.memberId);
      return {
        ...r,
        memberName: r.memberName || info.name,
        memberCode: r.memberCode || info.memberCode,
      };
    });
    res.json({
      rsvps: enriched,
      todayIST: today,
      currentTimeIST: getCurrentTimeHHMMIST(),
      mealCutoff: db.messConfig.mealCutoff,
    });
  });

  app.post('/api/meals/rsvp', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { date, mealType, choice, diningMode, parcelNote } = req.body ?? {};
    if (!isValidDateStr(date) || (mealType !== 'LUNCH' && mealType !== 'DINNER') || (choice !== 'EAT' && choice !== 'SKIP')) {
      res.status(400).json({ error: 'Valid date, mealType (LUNCH|DINNER), and choice (EAT|SKIP) are required.' });
      return;
    }
    const nextDiningMode: DiningMode = diningMode === 'TIFFIN_PARCEL' ? 'TIFFIN_PARCEL' : 'DINE_IN';
    const cleanNote = typeof parcelNote === 'string' ? parcelNote.trim().slice(0, 100) : '';

    const result = await updateMessDb(req, (db) => {
      const member = db.users.find((u) => u.id === req.auth!.userId && u.role === 'MEMBER');
      if (!member) {
        return { error: 'Member account required to update meal bookings.', status: 403 as const };
      }
      if (member.mealPlanType === 'LUNCH_ONLY' && mealType === 'DINNER') {
        return {
          error: 'Your plan is One-Time (Lunch Only). Dinner booking is disabled.',
          status: 403 as const,
        };
      }
      if (member.mealPlanType === 'DINNER_ONLY' && mealType === 'LUNCH') {
        return {
          error: 'Your plan is One-Time (Dinner Only). Lunch booking is disabled.',
          status: 403 as const,
        };
      }
      const sched = getOrCreateMealSchedule(db, date);
      const slot = mealType === 'LUNCH' ? sched.lunch : sched.dinner;
      if (slot.status === 'OFF') {
        return { error: `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF on ${date}.`, status: 400 as const };
      }
      const cutoff =
        mealType === 'LUNCH' ? db.messConfig.mealCutoff.lunchCutoffTime : db.messConfig.mealCutoff.dinnerCutoffTime;
      if (isPastCutoffForDate(date, cutoff)) {
        return {
          error: `Booking cutoff (${cutoff} IST) has passed for ${mealType.toLowerCase()} on ${date}.`,
          status: 400 as const,
        };
      }

      const now = new Date().toISOString();
      let record = db.mealRsvps.find(
        (r) => r.memberId === member.id && r.date === date && r.mealType === mealType
      );
      if (!record) {
        record = {
          id: `rsvp_${crypto.randomUUID()}`,
          memberId: member.id,
          date,
          mealType,
          choice,
          diningMode: choice === 'EAT' ? nextDiningMode : 'DINE_IN',
          parcelStatus: choice === 'EAT' && nextDiningMode === 'TIFFIN_PARCEL' ? 'REQUESTED' : undefined,
          parcelCode:
            choice === 'EAT' && nextDiningMode === 'TIFFIN_PARCEL'
              ? `TIF-${mealType === 'LUNCH' ? 'L' : 'D'}-${crypto.randomInt(100, 999)}`
              : undefined,
          parcelNote: choice === 'EAT' && nextDiningMode === 'TIFFIN_PARCEL' ? cleanNote : undefined,
          updatedAt: now,
        };
        db.mealRsvps.push(record);
      } else {
        record.choice = choice;
        if (choice === 'EAT') {
          record.diningMode = nextDiningMode;
          if (nextDiningMode === 'TIFFIN_PARCEL') {
            record.parcelStatus = record.parcelStatus || 'REQUESTED';
            record.parcelCode = record.parcelCode || `TIF-${mealType === 'LUNCH' ? 'L' : 'D'}-${crypto.randomInt(100, 999)}`;
            record.parcelNote = cleanNote || record.parcelNote;
          } else {
            record.parcelStatus = undefined;
            record.parcelCode = undefined;
            record.parcelNote = undefined;
          }
        } else {
          record.diningMode = 'DINE_IN';
          record.parcelStatus = undefined;
          record.parcelCode = undefined;
          record.parcelNote = undefined;
        }
        record.updatedAt = now;
      }

      // If member skipped both Lunch & Dinner on this date and has no PRESENT attendance, reflect skip note cleanly
      const lunchChoice =
        db.mealRsvps.find((r) => r.memberId === member.id && r.date === date && r.mealType === 'LUNCH')?.choice ?? 'EAT';
      const dinnerChoice =
        db.mealRsvps.find((r) => r.memberId === member.id && r.date === date && r.mealType === 'DINNER')?.choice ?? 'EAT';

      if (lunchChoice === 'SKIP' && dinnerChoice === 'SKIP') {
        const existingAtt = db.attendance.find((a) => a.memberId === member.id && a.date === date);
        if (!existingAtt) {
          db.attendance.push({
            id: `att_${crypto.randomUUID()}`,
            memberId: member.id,
            date,
            status: 'ABSENT',
            source: 'MANUAL',
            note: 'Pre-skipped both meals before cutoff',
            updatedAt: now,
          });
          recalculateMemberInvoice(db, member, date.slice(0, 7));
        }
      }

      return { rsvp: { ...record, memberName: member.name, memberCode: member.memberCode } };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.patch('/api/meals/rsvp/:id/parcel', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const nextStatus = req.body?.parcelStatus as ParcelStatus;
    if (nextStatus !== 'REQUESTED' && nextStatus !== 'PACKED' && nextStatus !== 'PICKED_UP') {
      res.status(400).json({ error: 'parcelStatus must be REQUESTED, PACKED, or PICKED_UP.' });
      return;
    }
    const result = await updateMessDb(req, (db) => {
      const rsvp = db.mealRsvps.find((r) => r.id === req.params.id);
      if (!rsvp || rsvp.diningMode !== 'TIFFIN_PARCEL' || rsvp.choice !== 'EAT') {
        return { error: 'Tiffin parcel booking not found.', status: 404 as const };
      }
      rsvp.parcelStatus = nextStatus;
      rsvp.updatedAt = new Date().toISOString();
      const member = db.users.find((u) => u.id === rsvp.memberId);
      return { rsvp: { ...rsvp, memberName: member?.name ?? 'Member', memberCode: member?.memberCode ?? '' } };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/attendance/member-pass-checkin', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { memberCode, mealType, action } = req.body ?? {};
    if (!isNonEmptyString(memberCode, 40)) {
      res.status(400).json({ error: 'Member code (e.g., MM-101) is required.' });
      return;
    }
    const today = getTodayIST();
    const shift: MealType = mealType === 'LUNCH' || mealType === 'DINNER' ? mealType : getCurrentMealShiftIST();
    const cleanCode = memberCode.trim().toUpperCase();
    const passAction: 'CHECK_IN' | 'CHECK_OUT' = action === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN';

    const result = await updateMessDb(req, (db) => {
      const member = db.users.find(
        (u) => u.role === 'MEMBER' && u.memberCode.toUpperCase() === cleanCode
      );
      if (!member) {
        return { error: `No member found with pass code ${cleanCode}.`, status: 404 as const };
      }
      if (member.status === 'RESIGNED') {
        return { error: `${member.name} is marked RESIGNED. No activity permitted on previous mess.`, status: 403 as const };
      }
      if (member.status === 'ARCHIVED') {
        return { error: `${member.name} is archived.`, status: 403 as const };
      }
      if (member.mealPlanType === 'LUNCH_ONLY' && shift === 'DINNER') {
        return {
          error: `${member.name} is on One-Time (Lunch Only) plan — Dinner is not included.`,
          status: 403 as const,
        };
      }
      if (member.mealPlanType === 'DINNER_ONLY' && shift === 'LUNCH') {
        return {
          error: `${member.name} is on One-Time (Dinner Only) plan — Lunch is not included.`,
          status: 403 as const,
        };
      }
      const sched = getOrCreateMealSchedule(db, today);
      const slot = shift === 'LUNCH' ? sched.lunch : sched.dinner;
      if (slot.status === 'OFF') {
        return { error: `${shift === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF today.`, status: 400 as const };
      }

      const now = new Date().toISOString();
      let rec = db.attendance.find((a) => a.memberId === member.id && a.date === today);

      if (passAction === 'CHECK_OUT') {
        const mealSlot = shift === 'LUNCH' ? rec?.lunchCheckIn : rec?.dinnerCheckIn;
        if (!rec || !mealSlot) {
          return {
            error: `${member.name} has not checked in for ${shift.toLowerCase()} today.`,
            status: 400 as const,
          };
        }
        mealSlot.checkedOutAt = now;
        mealSlot.checkOutMethod = 'PASS';
        rec.updatedAt = now;
        const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
        return {
          record: rec,
          memberName: member.name,
          memberCode: member.memberCode,
          shift,
          action: 'CHECK_OUT' as const,
          invoice,
        };
      }

      if (!rec) {
        rec = {
          id: `att_${crypto.randomUUID()}`,
          memberId: member.id,
          date: today,
          status: 'PRESENT',
          source: 'PASS_SCAN',
          updatedAt: now,
        };
        db.attendance.push(rec);
      } else {
        rec.status = 'PRESENT';
        rec.source = 'PASS_SCAN';
        rec.updatedAt = now;
      }

      if (shift === 'LUNCH') {
        rec.lunchCheckIn = {
          checkedInAt: rec.lunchCheckIn?.checkedInAt || now,
          checkedOutAt: rec.lunchCheckIn?.checkedOutAt,
          checkOutMethod: rec.lunchCheckIn?.checkOutMethod,
          method: 'PASS',
        };
      } else {
        rec.dinnerCheckIn = {
          checkedInAt: rec.dinnerCheckIn?.checkedInAt || now,
          checkedOutAt: rec.dinnerCheckIn?.checkedOutAt,
          checkOutMethod: rec.dinnerCheckIn?.checkOutMethod,
          method: 'PASS',
        };
      }

      const invoice = recalculateMemberInvoice(db, member, today.slice(0, 7));
      return {
        record: rec,
        memberName: member.name,
        memberCode: member.memberCode,
        shift,
        action: 'CHECK_IN' as const,
        invoice,
      };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get('/api/meals/guest-requests', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    let list = db.guestMealRequests;
    if (req.auth!.role === 'MEMBER') {
      list = list.filter((g) => g.memberId === req.auth!.userId);
    }
    res.json({
      guestRequests: [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      guestPlateRateInr: db.messConfig.mealCutoff.guestPlateRateInr || 80,
    });
  });

  app.post('/api/meals/guest-requests', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { date, mealType, guestCount, note } = req.body ?? {};
    const targetDate = isValidDateStr(date) ? date : getTodayIST();
    const shift: MealType = mealType === 'DINNER' ? 'DINNER' : 'LUNCH';
    const count = typeof guestCount === 'number' ? Math.min(5, Math.max(1, Math.round(guestCount))) : 1;

    const result = await updateMessDb(req, (db) => {
      const member = db.users.find((u) => u.id === req.auth!.userId && u.role === 'MEMBER');
      if (!member) {
        return { error: 'Member account required to request guest plates.', status: 403 as const };
      }
      const sched = getOrCreateMealSchedule(db, targetDate);
      const slot = shift === 'LUNCH' ? sched.lunch : sched.dinner;
      if (slot.status === 'OFF') {
        return { error: `${shift === 'LUNCH' ? 'Lunch' : 'Dinner'} is OFF on ${targetDate}.`, status: 400 as const };
      }
      const rate = db.messConfig.mealCutoff.guestPlateRateInr || 80;
      const reqRecord = {
        id: `gst_${crypto.randomUUID()}`,
        memberId: member.id,
        memberName: member.name,
        memberCode: member.memberCode,
        date: targetDate,
        mealType: shift,
        guestCount: count,
        amountInr: rate * count,
        note: typeof note === 'string' ? note.trim().slice(0, 160) : '',
        status: 'PENDING' as const,
        createdAt: new Date().toISOString(),
      };
      db.guestMealRequests.unshift(reqRecord);
      return { guestRequest: reqRecord };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.patch('/api/meals/guest-requests/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { status } = req.body ?? {};
    if (status !== 'APPROVED' && status !== 'REJECTED') {
      res.status(400).json({ error: 'status must be APPROVED or REJECTED.' });
      return;
    }
    const result = await updateMessDb(req, (db, rootDb) => {
      const g = db.guestMealRequests.find((r) => r.id === req.params.id);
      if (!g) return { error: 'Guest meal request not found.', status: 404 as const };
      if (g.status !== 'PENDING') return { error: 'Request already reviewed.', status: 400 as const };
      const actorName = resolveActorName(rootDb, db, req.auth);
      const now = new Date().toISOString();
      g.status = status;
      g.reviewedAt = now;
      g.reviewedBy = actorName;

      if (status === 'APPROVED') {
        const member = db.users.find((u) => u.id === g.memberId);
        if (member) {
          const month = g.date.slice(0, 7);
          const inv = db.invoices.find((i) => i.memberId === member.id && i.month === month);
          if (!inv?.locked) {
            db.extraCharges.push({
              id: `ext_${crypto.randomUUID()}`,
              memberId: member.id,
              month,
              date: g.date,
              description: `Guest ${g.mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} x${g.guestCount}${g.note ? ` (${g.note})` : ''}`,
              amount: g.amountInr,
              createdAt: now,
              createdBy: actorName,
            });
            recalculateMemberInvoice(db, member, month);
          }
        }
      }
      return { guestRequest: g };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get('/api/inventory', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json({ inventory: db.inventory });
  });

  app.post('/api/inventory', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'INVENTORY');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const { name, category, quantity, unit, minThreshold } = req.body ?? {};
    if (!isNonEmptyString(name, 80) || !isNonEmptyString(unit, 20) || typeof quantity !== 'number' || quantity < 0) {
      res.status(400).json({ error: 'Item name, unit, and non-negative quantity are required.' });
      return;
    }
    const validCat = ['STAPLES', 'PRODUCE', 'DAIRY', 'FUEL', 'OTHER'].includes(category) ? category : 'OTHER';
    const item = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const rec = {
        id: `inv_item_${crypto.randomUUID()}`,
        name: name.trim(),
        category: validCat as 'STAPLES' | 'PRODUCE' | 'DAIRY' | 'FUEL' | 'OTHER',
        quantity: Number(quantity),
        unit: unit.trim(),
        minThreshold: typeof minThreshold === 'number' && minThreshold >= 0 ? Number(minThreshold) : 5,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      db.inventory.push(rec);
      return rec;
    });
    res.status(201).json({ item });
  });

  app.patch('/api/inventory/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'INVENTORY');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const { quantity, minThreshold } = req.body ?? {};
    if (typeof quantity !== 'number' || quantity < 0) {
      res.status(400).json({ error: 'Non-negative quantity is required.' });
      return;
    }
    const updated = await updateMessDb(req, (db, rootDb) => {
      const item = db.inventory.find((i) => i.id === req.params.id);
      if (!item) return null;
      const actorName = resolveActorName(rootDb, db, req.auth);
      item.quantity = Number(quantity);
      if (typeof minThreshold === 'number' && minThreshold >= 0) item.minThreshold = Number(minThreshold);
      item.updatedAt = new Date().toISOString();
      item.updatedBy = actorName;
      return item;
    });
    if (!updated) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    res.json({ item: updated });
  });

  app.delete('/api/inventory/:id', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'INVENTORY');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const ok = await updateMessDb(req, (db) => {
      const idx = db.inventory.findIndex((i) => i.id === req.params.id);
      if (idx === -1) return false;
      db.inventory.splice(idx, 1);
      return true;
    });
    if (!ok) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/notices', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    res.json({ notices: [...db.notices].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  });

  app.post('/api/notices', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { title, body, priority } = req.body ?? {};
    if (!isNonEmptyString(title, 120) || !isNonEmptyString(body, 600)) {
      res.status(400).json({ error: 'Notice title and body are required.' });
      return;
    }
    const notice = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const rec = {
        id: `ntc_${crypto.randomUUID()}`,
        title: title.trim(),
        body: body.trim(),
        priority: priority === 'URGENT' ? ('URGENT' as const) : ('NORMAL' as const),
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      db.notices.unshift(rec);
      db.notices = db.notices.slice(0, 50);
      return rec;
    });
    res.status(201).json({ notice });
  });

  app.delete('/api/notices/:id', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const ok = await updateMessDb(req, (db) => {
      const idx = db.notices.findIndex((n) => n.id === req.params.id);
      if (idx === -1) return false;
      db.notices.splice(idx, 1);
      return true;
    });
    if (!ok) {
      res.status(404).json({ error: 'Notice not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/tickets', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    let list = db.tickets;
    if (req.auth!.role === 'MEMBER') {
      list = list.filter((t) => t.memberId === req.auth!.userId);
    }
    const enriched = [...list]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => ({
        ...t,
        memberName: t.memberName || resolveMemberDisplay(db, t.memberId).name,
      }));
    res.json({ tickets: enriched });
  });

  app.post('/api/tickets', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { category, subject, description } = req.body ?? {};
    const validCats: TicketCategory[] = ['FOOD_QUALITY', 'HYGIENE', 'BILLING_REBATE', 'QR_APP', 'OTHER'];
    const cat: TicketCategory = validCats.includes(category) ? category : 'OTHER';
    if (!isNonEmptyString(subject, 120) || !isNonEmptyString(description, 600)) {
      res.status(400).json({ error: 'Subject and description are required.' });
      return;
    }
    const ticket = await updateMessDb(req, (db) => {
      const user = db.users.find((u) => u.id === req.auth!.userId);
      const now = new Date().toISOString();
      const rec = {
        id: `tkt_${crypto.randomUUID()}`,
        memberId: req.auth!.userId,
        category: cat,
        subject: subject.trim(),
        description: description.trim(),
        status: 'OPEN' as const,
        createdAt: now,
        updatedAt: now,
      };
      db.tickets.unshift(rec);
      return { ...rec, memberName: user?.name ?? 'Member' };
    });
    res.status(201).json({ ticket });
  });

  app.patch('/api/tickets/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { status, adminNote } = req.body ?? {};
    const validStatuses: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }
    const updated = await updateMessDb(req, (db) => {
      const tkt = db.tickets.find((t) => t.id === req.params.id);
      if (!tkt) return null;
      tkt.status = status;
      if (typeof adminNote === 'string') tkt.adminNote = adminNote.trim().slice(0, 400);
      tkt.updatedAt = new Date().toISOString();
      return {
        ...tkt,
        memberName: db.users.find((u) => u.id === tkt.memberId)?.name ?? 'Member',
      };
    });
    if (!updated) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ticket: updated });
  });

  // ---------------------------------------------------------------------------
  // Special Menu Polls & Live Member Voting
  // ---------------------------------------------------------------------------
  app.get('/api/polls', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const polls = [...db.menuPolls]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => toPublicPoll(p, req.auth!.userId));
    res.json({ polls });
  });

  app.post('/api/polls', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const { question, mealType, targetDate, options } = req.body ?? {};
    if (!isNonEmptyString(question, 160)) {
      res.status(400).json({ error: 'Poll question is required.' });
      return;
    }
    const cleanOptions = Array.isArray(options)
      ? options.map((o) => (typeof o === 'string' ? o.trim().slice(0, 80) : '')).filter(Boolean)
      : [];
    if (cleanOptions.length < 2 || cleanOptions.length > 5) {
      res.status(400).json({ error: 'Provide between 2 and 5 dish options.' });
      return;
    }
    const shift: MealType = mealType === 'DINNER' ? 'DINNER' : 'LUNCH';
    const dateVal = isValidDateStr(targetDate) ? targetDate : addDays(getTodayIST(), 1);

    const poll = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const rec: MenuPollRecord = {
        id: `poll_${crypto.randomUUID()}`,
        question: question.trim(),
        mealType: shift,
        targetDate: dateVal,
        status: 'OPEN',
        options: cleanOptions.map((label) => ({
          id: `opt_${crypto.randomUUID().slice(0, 8)}`,
          label,
          voterIds: [],
        })),
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      db.menuPolls.unshift(rec);
      db.menuPolls = db.menuPolls.slice(0, 40);
      return toPublicPoll(rec, req.auth!.userId);
    });
    res.status(201).json({ poll });
  });

  app.post('/api/polls/:id/vote', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { optionId } = req.body ?? {};
    if (!isNonEmptyString(optionId, 60)) {
      res.status(400).json({ error: 'optionId is required.' });
      return;
    }
    const result = await updateMessDb(req, (db) => {
      const poll = db.menuPolls.find((p) => p.id === req.params.id);
      if (!poll) return { error: 'Poll not found.', status: 404 as const };
      if (poll.status !== 'OPEN') return { error: 'This menu poll is closed.', status: 400 as const };
      const chosen = poll.options.find((o) => o.id === optionId);
      if (!chosen) return { error: 'Poll option not found.', status: 404 as const };

      for (const opt of poll.options) {
        opt.voterIds = opt.voterIds.filter((uid) => uid !== req.auth!.userId);
      }
      chosen.voterIds.push(req.auth!.userId);
      return { poll: toPublicPoll(poll, req.auth!.userId) };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.patch('/api/polls/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const nextStatus = req.body?.status === 'CLOSED' ? 'CLOSED' : 'OPEN';
    const result = await updateMessDb(req, (db) => {
      const poll = db.menuPolls.find((p) => p.id === req.params.id);
      if (!poll) return null;
      poll.status = nextStatus;
      return toPublicPoll(poll, req.auth!.userId);
    });
    if (!result) {
      res.status(404).json({ error: 'Poll not found.' });
      return;
    }
    res.json({ poll: result });
  });

  app.delete('/api/polls/:id', requireAuth, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
    const removed = await updateMessDb(req, (db) => {
      const idx = db.menuPolls.findIndex((p) => p.id === req.params.id);
      if (idx === -1) return false;
      db.menuPolls.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Poll not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Admin Notes / Daily Mess Logbook & Member Dining Insights
  // ---------------------------------------------------------------------------
  app.get('/api/admin-notes', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const notes = [...db.adminNotes].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    res.json({ notes });
  });

  app.post('/api/admin-notes', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'ADMIN_NOTES');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const { title, content, category, pinned, date } = req.body ?? {};
    if (!isNonEmptyString(title, 120) || !isNonEmptyString(content, 1200)) {
      res.status(400).json({ error: 'Note title and content are required.' });
      return;
    }
    const validCats: AdminNoteCategory[] = ['KITCHEN', 'VENDOR', 'MEMBER', 'FINANCE', 'REMINDER'];
    const noteCat: AdminNoteCategory = validCats.includes(category) ? category : 'REMINDER';
    const noteDate = isValidDateStr(date) ? date : getTodayIST();
    const now = new Date().toISOString();

    const note = await updateMessDb(req, (db, rootDb) => {
      const actorName = resolveActorName(rootDb, db, req.auth);
      const rec = {
        id: `note_${crypto.randomUUID()}`,
        title: title.trim(),
        content: content.trim(),
        category: noteCat,
        pinned: Boolean(pinned),
        date: noteDate,
        createdAt: now,
        updatedAt: now,
        createdBy: actorName,
      };
      db.adminNotes.unshift(rec);
      return rec;
    });
    res.status(201).json({ note });
  });

  app.patch('/api/admin-notes/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'ADMIN_NOTES');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const { title, content, category, pinned } = req.body ?? {};
    const validCats: AdminNoteCategory[] = ['KITCHEN', 'VENDOR', 'MEMBER', 'FINANCE', 'REMINDER'];
    const updated = await updateMessDb(req, (db) => {
      const note = db.adminNotes.find((n) => n.id === req.params.id);
      if (!note) return null;
      if (isNonEmptyString(title, 120)) note.title = title.trim();
      if (isNonEmptyString(content, 1200)) note.content = content.trim();
      if (validCats.includes(category)) note.category = category;
      if (typeof pinned === 'boolean') note.pinned = pinned;
      note.updatedAt = new Date().toISOString();
      return note;
    });
    if (!updated) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    res.json({ note: updated });
  });

  app.delete('/api/admin-notes/:id', requireAuth, requireRole('ADMIN', 'STAFF'), async (req: AuthenticatedRequest, res) => {
    const preDb = await readMessDb(req);
    const gate = enforcePlanFeature(preDb, 'ADMIN_NOTES');
    if (gate) {
      res.status(gate.status).json(gate.body);
      return;
    }
    const removed = await updateMessDb(req, (db) => {
      const idx = db.adminNotes.findIndex((n) => n.id === req.params.id);
      if (idx === -1) return false;
      db.adminNotes.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/member/dining-insights', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readMessDb(req);
    const monthStr = isValidMonthStr(req.query.month) ? req.query.month : getCurrentMonthIST();
    const targetMemberId =
      req.auth!.role === 'MEMBER'
        ? req.auth!.userId
        : isNonEmptyString(req.query.memberId)
          ? req.query.memberId.trim()
          : req.auth!.userId;
    res.json({
      insights: computeMemberDiningInsights(db, targetMemberId, monthStr),
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // ---------------------------------------------------------------------------
  // Frontend Mounting (Vite Dev Middleware or Static Production Dist)
  // ---------------------------------------------------------------------------
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use('/@vite/client', (req, res, next) => {
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      delete req.headers['accept-encoding'];
      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      res.write = ((chunk: unknown) => {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        return true;
      }) as typeof res.write;
      res.end = ((chunk?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        res.write = origWrite;
        res.end = origEnd;
        if (chunks.length === 0) {
          return origEnd();
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        const body =
          res.statusCode >= 400
            ? raw
            : raw
                .replace('transport.connect(createHMRHandler(handleMessage));', '/* Vite HMR WebSocket disabled */')
                .replace('else throw new SendBeforeConnectError("send was called before connect");', 'else return;')
                .replace('else throw new SendBeforeConnectError("invoke was called before connect");', 'else return;');
        if (!res.headersSent) {
          res.removeHeader('Content-Length');
          res.setHeader('Content-Length', String(Buffer.byteLength(body)));
        }
        return origEnd(body);
      }) as typeof res.end;
      next();
    });
    app.use((req, res, next) => {
      if (req.path === '/manifest.json') {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
      } else if (req.path === '/service-worker.js') {
        res.setHeader('Service-Worker-Allowed', '/');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distPath, 'index.html');
    const hasValidDistBuild = (): boolean => {
      try {
        if (!fs.existsSync(distIndexPath)) return false;
        const html = fs.readFileSync(distIndexPath, 'utf8');
        return html.includes('/assets/') && !html.includes('/src/main.tsx');
      } catch {
        return false;
      }
    };
    if (!hasValidDistBuild()) {
      console.warn('Production dist/index.html missing or unbuilt — running vite build automatically...');
      await buildViteApp({ configFile: path.resolve(process.cwd(), 'vite.config.ts') });
    }
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('manifest.json') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('offline.html') ||
            filePath.endsWith('service-worker.js') ||
            filePath.endsWith('sw.js')
          ) {
            if (filePath.endsWith('service-worker.js') || filePath.endsWith('sw.js')) {
              res.setHeader('Service-Worker-Allowed', '/');
            }
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const triggerScheduledAutomation = async () => {
    try {
      const current = await readDb();
      const workspaces = getAllMessWorkspaces(current);
      for (const ws of workspaces) {
        if (ws.messConfig.status === 'SUSPENDED') continue;
        if (!ws.users.some((u) => u.role === 'ADMIN')) continue;
        const targetId = ws.messConfig.id;
        await updateDb((rootDb) => {
          const targetWs = resolveMessWorkspaceStrict(rootDb, targetId);
          if (targetWs) {
            runScheduledMessAutomation(targetWs, false);
          }
        });
        if (
          hasPlanFeature(ws.messConfig, 'AUTONOMOUS_AI') &&
          (ws.messConfig.automation?.autoAiMenuEnabled ||
            ws.messConfig.automation?.autoAiOpsGuardEnabled)
        ) {
          await executeAiAutomationsCycle({
            mode: 'all',
            force: false,
            actorName: 'IST Scheduler',
            messId: targetId,
          });
        }
      }
    } catch (err) {
      console.warn('Scheduled automation tick error:', err instanceof Error ? err.message : err);
    }
  };
  setInterval(() => void triggerScheduledAutomation(), 15 * 60 * 1000).unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Annix server (${isProd ? 'production' : 'development'}) listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

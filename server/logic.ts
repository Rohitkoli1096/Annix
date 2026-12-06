import crypto from 'crypto';
import type {
  AnalyticsSummary,
  AttendanceRecord,
  AutomationRunSummary,
  DailyFoodRatingSummary,
  DailyMealRatingStat,
  FoodQualityTag,
  InvoiceRecord,
  MealPlanType,
  MealSchedule,
  MealType,
  MemberDiningInsights,
  MessConfigPublic,
  RebateStreakDetail,
  SeatStats,
} from '../src/types.ts';
import {
  addDays,
  enumerateDates,
  getCurrentMealShiftIST,
  getDayOfWeekIST,
  getDaysInMonth,
  getMonthBounds,
  getPreviousMonthStr,
  getTodayIST,
} from './time.ts';
import type { MessWorkspaceRecord, StoredMessConfig, StoredUser } from './types.ts';

export type PlanGatedFeature =
  | 'UNLIMITED_MEMBERS'
  | 'UNLIMITED_STAFF'
  | 'QR_ROTATION'
  | 'INVENTORY'
  | 'ADMIN_NOTES'
  | 'EXCEL_EXPORT'
  | 'AI_PLANNER_FORECAST'
  | 'EMAIL_AUTOMATION'
  | 'WHATSAPP_ALERTS'
  | 'AUTONOMOUS_AI'
  | 'AI_MARGIN_DIGEST';

export function getEffectivePlanId(cfg: StoredMessConfig): 'FREE' | 'PRO' | 'ENTERPRISE' {
  const raw = cfg.subscriptionPlanId || (cfg.subscriptionTier === 'PRO' ? 'PRO' : 'FREE');
  if (raw === 'ENTERPRISE') return 'ENTERPRISE';
  if (raw === 'PRO') return 'PRO';
  return 'FREE';
}

export function getRequiredPlanForFeature(feature: PlanGatedFeature): 'PRO' | 'ENTERPRISE' {
  switch (feature) {
    case 'EMAIL_AUTOMATION':
    case 'WHATSAPP_ALERTS':
    case 'AUTONOMOUS_AI':
    case 'AI_MARGIN_DIGEST':
      return 'ENTERPRISE';
    default:
      return 'PRO';
  }
}

export function hasPlanFeature(cfg: StoredMessConfig, feature: PlanGatedFeature): boolean {
  const plan = getEffectivePlanId(cfg);
  if (plan === 'ENTERPRISE') return true;
  const required = getRequiredPlanForFeature(feature);
  if (plan === 'PRO') return required === 'PRO';
  return false;
}

export function toPublicMessConfig(cfg: StoredMessConfig): MessConfigPublic {
  const planId = getEffectivePlanId(cfg);
  return {
    id: cfg.id,
    name: cfg.name,
    timezone: cfg.timezone,
    currency: cfg.currency,
    subscriptionTier: planId === 'FREE' ? 'FREE' : 'PRO',
    subscriptionPlanId: planId,
    subscriptionBillingCycle: cfg.subscriptionBillingCycle,
    freeSeatLimit: cfg.freeSeatLimit,
    proPlanPriceInr: cfg.proPlanPriceInr && cfg.proPlanPriceInr !== 999 ? cfg.proPlanPriceInr : 99,
    enterprisePlanPriceInr:
      cfg.enterprisePlanPriceInr && cfg.enterprisePlanPriceInr !== 2499 ? cfg.enterprisePlanPriceInr : 299,
    subscriptionPaidAt: cfg.subscriptionPaidAt,
    subscriptionExpiresAt: cfg.subscriptionExpiresAt,
    rebateRules: { ...cfg.rebateRules },
    mealCutoff: { ...cfg.mealCutoff },
    paymentQr: {
      ...cfg.paymentQr,
      history: [...cfg.paymentQr.history],
    },
    dailyQr: {
      activeShift: cfg.dailyQr.activeShift,
      version: cfg.dailyQr.version,
      rotatedAt: cfg.dailyQr.rotatedAt,
      rotatedBy: cfg.dailyQr.rotatedBy,
    },
    whatsappSettings: { ...cfg.whatsappSettings },
    emailSettings: cfg.emailSettings
      ? { ...cfg.emailSettings }
      : {
          enabled: true,
          notifyMemberWelcome: true,
          notifyFeeDue: true,
          notifyMealOff: false,
          replyToEmail: '',
        },
    status: cfg.status ?? 'ACTIVE',
    createdAt: cfg.createdAt,
    automation: cfg.automation
      ? {
          ...cfg.automation,
          lastRunSummary: cfg.automation.lastRunSummary
            ? { ...cfg.automation.lastRunSummary }
            : undefined,
        }
      : {
          autoEodEnabled: true,
          autoRotateDailyQr: true,
          autoCheckoutHours: 3,
          autoLowStockAlert: true,
          autoMonthlyInvoiceRollover: true,
        },
  };
}

export function getSubscriptionPlansCatalog(cfg: StoredMessConfig) {
  const proMonthly = cfg.proPlanPriceInr && cfg.proPlanPriceInr !== 999 ? cfg.proPlanPriceInr : 99;
  const entMonthly =
    cfg.enterprisePlanPriceInr && cfg.enterprisePlanPriceInr !== 2499 ? cfg.enterprisePlanPriceInr : 299;
  return [
    {
      id: 'FREE' as const,
      name: 'Community Starter',
      tagline: 'Core mess attendance, daily menu ratings, rebates & UPI fee tracking.',
      seatLimit: cfg.freeSeatLimit || 30,
      monthlyPriceInr: 0,
      annualPriceInr: 0,
      features: [
        'Up to 30 active member seats & 2 staff accounts',
        'Lunch & Dinner QR Check-In / Check-Out & pass verification',
        'Daily menu ON/OFF toggles, food quality ratings & tiffin mode',
        'Continuous-absence rebate engine & UPI QR / UTR billing',
      ],
    },
    {
      id: 'PRO' as const,
      name: 'Annix Pro',
      tagline: 'Unlimited members, pantry inventory, admin logbook, AI planner & Excel audits.',
      seatLimit: null,
      monthlyPriceInr: proMonthly,
      annualPriceInr: Math.round(proMonthly * 10),
      highlighted: true,
      features: [
        'Unlimited active member seats & unlimited cook/staff logins',
        'Kitchen Pantry inventory stock + Admin Note-Down logbook',
        'Custom Daily QR rotation & Gemini AI Menu Planner + Demand Forecast',
        'Formatted Excel (.xlsx) financial & attendance exports',
      ],
    },
    {
      id: 'ENTERPRISE' as const,
      name: 'Campus Scale',
      tagline: 'Full institutional automation with real Email, WhatsApp & AI Ops Guard.',
      seatLimit: null,
      monthlyPriceInr: entMonthly,
      annualPriceInr: Math.round(entMonthly * 10),
      features: [
        'Everything in Annix Pro with multi-shift campus controls',
        'Real Email Dispatch (Member welcome credentials & fee-due blasts)',
        'WhatsApp Cloud fee reminders & OTP-verified mess sender alerts',
        'Autonomous IST AI Menu & Ops Guard + AI Monthly Margin Digest',
      ],
    },
  ];
}

export function computeSubscriptionPricing(
  cfg: StoredMessConfig,
  planId: 'PRO' | 'ENTERPRISE',
  billingCycle: 'MONTHLY' | 'ANNUAL'
) {
  const catalog = getSubscriptionPlansCatalog(cfg);
  const plan = catalog.find((p) => p.id === planId) ?? catalog[1];
  const baseAmountInr = billingCycle === 'ANNUAL' ? plan.annualPriceInr : plan.monthlyPriceInr;
  const gstAmountInr = Math.round(baseAmountInr * 0.18);
  const totalAmountInr = baseAmountInr + gstAmountInr;
  const durationDays = billingCycle === 'ANNUAL' ? 365 : 30;
  return {
    plan,
    baseAmountInr,
    gstAmountInr,
    totalAmountInr,
    durationDays,
  };
}

export function generateMemberCode(db: MessWorkspaceRecord, role: 'ADMIN' | 'STAFF' | 'MEMBER'): string {
  if (role === 'ADMIN') return 'MM-ADM';
  const existingCodes = new Set([
    ...db.users.map((u) => u.memberCode),
    ...(db.removedMembers ?? []).map((u) => u.memberCode),
  ]);
  const prefix = role === 'STAFF' ? 'MM-STF-' : 'MM-';
  let seq = role === 'STAFF' ? 1 : 101;
  while (existingCodes.has(`${prefix}${seq}`)) {
    seq += 1;
  }
  return `${prefix}${seq}`;
}

export function getSeatStats(db: MessWorkspaceRecord): SeatStats {
  const members = db.users.filter((u) => u.role === 'MEMBER');
  const activeCount = members.filter((u) => u.status === 'ACTIVE').length;
  const archivedCount = members.filter((u) => u.status === 'ARCHIVED').length;
  const resignedCount = members.filter((u) => u.status === 'RESIGNED').length;
  const removedCount = (db.removedMembers ?? []).length;
  const staffCount = db.users.filter((u) => u.role === 'STAFF' && u.status === 'ACTIVE').length;
  const freeSeatLimit = db.messConfig.freeSeatLimit || 30;
  const subscriptionPlanId =
    db.messConfig.subscriptionPlanId || (db.messConfig.subscriptionTier === 'PRO' ? 'PRO' : 'FREE');
  const subscriptionTier = subscriptionPlanId === 'FREE' ? 'FREE' : 'PRO';
  const remainingFreeSeats = Math.max(0, freeSeatLimit - activeCount);

  return {
    activeCount,
    archivedCount,
    resignedCount,
    removedCount,
    staffCount,
    freeSeatLimit,
    subscriptionTier,
    subscriptionPlanId,
    nearLimit: subscriptionTier === 'FREE' && activeCount >= 25,
    atLimit: subscriptionTier === 'FREE' && activeCount >= freeSeatLimit,
    remainingFreeSeats,
  };
}

export function canActivateMember(db: MessWorkspaceRecord): { allowed: boolean; seatStats: SeatStats } {
  const seatStats = getSeatStats(db);
  if (seatStats.subscriptionTier === 'PRO') {
    return { allowed: true, seatStats };
  }
  return {
    allowed: seatStats.activeCount < seatStats.freeSeatLimit,
    seatStats,
  };
}

export function getOrCreateMealSchedule(db: MessWorkspaceRecord, dateStr: string): MealSchedule {
  if (!db.mealSchedules[dateStr]) {
    const now = new Date().toISOString();
    db.mealSchedules[dateStr] = {
      date: dateStr,
      lunch: { status: 'ON', items: [], note: '', updatedAt: now },
      dinner: { status: 'ON', items: [], note: '', updatedAt: now },
      updatedAt: now,
    };
  }
  return db.mealSchedules[dateStr];
}

export function isMessClosedFullDay(db: MessWorkspaceRecord, dateStr: string): boolean {
  const sched = db.mealSchedules[dateStr];
  if (!sched) return false;
  return sched.lunch.status === 'OFF' && sched.dinner.status === 'OFF';
}

export function getPlanDefaultFee(config: StoredMessConfig, mealPlanType?: MealPlanType): number {
  const rules = config.rebateRules;
  if (mealPlanType === 'LUNCH_ONLY') {
    return rules.lunchOnlyMonthlyBaseFee ?? Math.round(rules.defaultMonthlyBaseFee * 0.55);
  }
  if (mealPlanType === 'DINNER_ONLY') {
    return rules.dinnerOnlyMonthlyBaseFee ?? Math.round(rules.defaultMonthlyBaseFee * 0.55);
  }
  return rules.defaultMonthlyBaseFee;
}

export function getEffectiveDailyRebateRate(
  config: StoredMessConfig,
  member: StoredUser,
  monthStr: string
): number {
  const rules = config.rebateRules;
  if (rules.enabled === false) return 0;
  if (rules.rebateMode === 'PERCENT_OF_DAILY_RATE') {
    const days = getDaysInMonth(monthStr);
    const base = member.monthlyBaseFee || getPlanDefaultFee(config, member.mealPlanType);
    const perDay = base / days;
    return Math.round(perDay * ((rules.rebatePercent ?? 100) / 100));
  }
  const isOneTime = member.mealPlanType === 'LUNCH_ONLY' || member.mealPlanType === 'DINNER_ONLY';
  return Math.max(0, Math.round(isOneTime ? rules.rebatePerDay * 0.5 : rules.rebatePerDay));
}

export function calculateMemberMonthRebate(
  db: MessWorkspaceRecord,
  member: StoredUser,
  targetMonth: string
): {
  rebateAmount: number;
  rebateDays: number;
  streaks: RebateStreakDetail[];
} {
  const rules = db.messConfig.rebateRules;
  if (rules.enabled === false) {
    return { rebateAmount: 0, rebateDays: 0, streaks: [] };
  }

  const threshold = Math.max(1, Math.floor(rules.minContinuousAbsentDays || 3));
  const prevMonth = getPreviousMonthStr(targetMonth);
  const prevBounds = getMonthBounds(prevMonth);
  const targetBounds = getMonthBounds(targetMonth);

  const attendanceMap = new Map<string, AttendanceRecord>();
  for (const rec of db.attendance) {
    if (rec.memberId === member.id && rec.date >= prevBounds.start && rec.date <= targetBounds.end) {
      attendanceMap.set(rec.date, rec);
    }
  }

  const approvedLeaveDates = new Set<string>();
  for (const leave of db.leaves) {
    if (leave.memberId === member.id && leave.status === 'APPROVED') {
      for (const d of enumerateDates(leave.startDate, leave.endDate)) {
        if (d >= prevBounds.start && d <= targetBounds.end) {
          approvedLeaveDates.add(d);
        }
      }
    }
  }

  const timeline = enumerateDates(prevBounds.start, targetBounds.end);

  type Segment = {
    startDate: string;
    endDate: string;
    absentDates: string[];
  };

  const segments: Segment[] = [];
  let current: Segment | null = null;

  for (const d of timeline) {
    if (isMessClosedFullDay(db, d)) {
      continue;
    }

    const att = attendanceMap.get(d);
    const isAbsentOrLeave =
      att?.status === 'ABSENT' ||
      att?.status === 'ON_LEAVE' ||
      (!att && approvedLeaveDates.has(d));

    if (isAbsentOrLeave) {
      if (!current) {
        current = { startDate: d, endDate: d, absentDates: [d] };
      } else {
        current.endDate = d;
        current.absentDates.push(d);
      }
    } else if (current) {
      segments.push(current);
      current = null;
    }
  }
  if (current) {
    segments.push(current);
  }

  const dailyRate = getEffectiveDailyRebateRate(db.messConfig, member, targetMonth);
  const streaks: RebateStreakDetail[] = [];
  let totalRebateDays = 0;

  for (const seg of segments) {
    const len = seg.absentDates.length;
    if (len < threshold) continue;

    let eligibleDates: string[] = [];
    if (rules.streakCountMode === 'DAYS_AFTER_THRESHOLD') {
      eligibleDates = seg.absentDates.slice(threshold);
    } else {
      eligibleDates = seg.absentDates;
    }

    if (eligibleDates.length === 0) continue;

    const datesInTargetMonth = eligibleDates.filter((d) => d.startsWith(targetMonth));
    if (datesInTargetMonth.length === 0) continue;

    const amountInMonth = Math.round(datesInTargetMonth.length * dailyRate);
    totalRebateDays += datesInTargetMonth.length;
    streaks.push({
      startDate: seg.startDate,
      endDate: seg.endDate,
      totalAbsentDays: len,
      eligibleDaysInStreak: eligibleDates.length,
      daysAllocatedToMonth: datesInTargetMonth.length,
      amountInMonth,
    });
  }

  const rebateAmount = streaks.reduce((sum, s) => sum + s.amountInMonth, 0);
  return { rebateAmount, rebateDays: totalRebateDays, streaks };
}

export function recalculateMemberInvoice(
  db: MessWorkspaceRecord,
  member: StoredUser,
  monthStr: string
): InvoiceRecord {
  const now = new Date().toISOString();
  let invoice = db.invoices.find((inv) => inv.memberId === member.id && inv.month === monthStr);

  const verifiedPayments = db.payments.filter(
    (p) => p.memberId === member.id && p.month === monthStr && p.status === 'VERIFIED'
  );
  const paidTotal = verifiedPayments.reduce((sum, p) => sum + p.amount, 0);

  if (invoice && invoice.locked) {
    invoice.paidTotal = paidTotal;
    invoice.netPayable = Math.max(
      0,
      invoice.baseFee - invoice.rebateAmount + invoice.extrasTotal - invoice.carryForwardApplied - paidTotal
    );
    invoice.updatedAt = now;
    return invoice;
  }

  const baseFee = member.monthlyBaseFee || getPlanDefaultFee(db.messConfig, member.mealPlanType);
  const extrasTotal = db.extraCharges
    .filter((e) => e.memberId === member.id && e.month === monthStr)
    .reduce((sum, e) => sum + e.amount, 0);

  const { rebateAmount, rebateDays, streaks } = calculateMemberMonthRebate(db, member, monthStr);

  const carryForwardApplied = Math.min(
    Math.max(0, member.carryForwardCredit || 0),
    Math.max(0, baseFee - rebateAmount + extrasTotal)
  );

  const rawBill = baseFee - rebateAmount + extrasTotal - carryForwardApplied;
  const netPayable = Math.max(0, rawBill - paidTotal);
  const excessCreditGenerated =
    db.messConfig.rebateRules.billingModel === 'PREPAID' && paidTotal > Math.max(0, rawBill)
      ? paidTotal - Math.max(0, rawBill)
      : 0;

  let status: InvoiceRecord['status'] = 'UNPAID';
  if (netPayable <= 0 && (paidTotal > 0 || rawBill <= 0)) {
    status = 'PAID';
  } else if (paidTotal > 0) {
    status = 'PARTIAL';
  }

  const shouldLock = status === 'PAID' && paidTotal > 0;

  if (!invoice) {
    invoice = {
      id: `inv_${crypto.randomUUID()}`,
      memberId: member.id,
      memberName: member.name,
      month: monthStr,
      baseFee,
      rebateAmount,
      rebateDays,
      streaks,
      extrasTotal,
      carryForwardApplied,
      paidTotal,
      netPayable,
      excessCreditGenerated,
      status,
      locked: shouldLock,
      lockedAt: shouldLock ? now : undefined,
      updatedAt: now,
    };
    db.invoices.push(invoice);
  } else {
    invoice.memberName = member.name;
    invoice.baseFee = baseFee;
    invoice.rebateAmount = rebateAmount;
    invoice.rebateDays = rebateDays;
    invoice.streaks = streaks;
    invoice.extrasTotal = extrasTotal;
    invoice.carryForwardApplied = carryForwardApplied;
    invoice.paidTotal = paidTotal;
    invoice.netPayable = netPayable;
    invoice.excessCreditGenerated = excessCreditGenerated;
    invoice.status = status;
    if (shouldLock) {
      invoice.locked = true;
      invoice.lockedAt = now;
    }
    invoice.updatedAt = now;
  }

  if (shouldLock && excessCreditGenerated > 0) {
    member.carryForwardCredit = Math.max(0, (member.carryForwardCredit || 0) - carryForwardApplied) + excessCreditGenerated;
  }

  return invoice;
}

export function recalculateInvoicesForMonth(db: MessWorkspaceRecord, monthStr: string): InvoiceRecord[] {
  const members = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const results: InvoiceRecord[] = [];
  for (const m of members) {
    results.push(recalculateMemberInvoice(db, m, monthStr));
  }
  return results;
}

export function processEodAutoAbsent(
  db: MessWorkspaceRecord,
  targetDate: string,
  actorNote = 'End-of-day auto-absent run'
): { processedCount: number; skippedClosedDay: boolean; date: string } {
  if (isMessClosedFullDay(db, targetDate)) {
    return { processedCount: 0, skippedClosedDay: true, date: targetDate };
  }

  const now = new Date().toISOString();
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  let processedCount = 0;

  for (const member of activeMembers) {
    const joinedDate = member.joinedAt.slice(0, 10);
    if (targetDate < joinedDate) continue;

    const existing = db.attendance.find((a) => a.memberId === member.id && a.date === targetDate);
    if (existing) continue;

    const onApprovedLeave = db.leaves.some(
      (l) =>
        l.memberId === member.id &&
        l.status === 'APPROVED' &&
        l.startDate <= targetDate &&
        l.endDate >= targetDate
    );

    db.attendance.push({
      id: `att_${crypto.randomUUID()}`,
      memberId: member.id,
      date: targetDate,
      status: onApprovedLeave ? 'ON_LEAVE' : 'ABSENT',
      source: onApprovedLeave ? 'LEAVE_APPROVED' : 'EOD_AUTO',
      note: onApprovedLeave ? 'Approved leave' : actorNote,
      updatedAt: now,
    });
    processedCount++;
  }

  const monthStr = targetDate.slice(0, 7);
  recalculateInvoicesForMonth(db, monthStr);

  const nextDayMonth = addDays(targetDate, 1).slice(0, 7);
  if (nextDayMonth !== monthStr && targetDate <= getTodayIST()) {
    recalculateInvoicesForMonth(db, nextDayMonth);
  }

  return { processedCount, skippedClosedDay: false, date: targetDate };
}

export function computeAnalyticsSummary(db: MessWorkspaceRecord): AnalyticsSummary {
  const today = getTodayIST();
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const activeMemberIds = new Set(activeMembers.map((m) => m.id));
  const todaySched = getOrCreateMealSchedule(db, today);

  const todayAttendance = db.attendance.filter(
    (a) => a.date === today && activeMemberIds.has(a.memberId)
  );
  const lunchServedToday = todayAttendance.filter((a) => Boolean(a.lunchCheckIn)).length;
  const dinnerServedToday = todayAttendance.filter((a) => Boolean(a.dinnerCheckIn)).length;
  const lunchCheckedOutToday = todayAttendance.filter((a) => Boolean(a.lunchCheckIn?.checkedOutAt)).length;
  const dinnerCheckedOutToday = todayAttendance.filter((a) => Boolean(a.dinnerCheckIn?.checkedOutAt)).length;
  const currentlyDiningLunch = Math.max(0, lunchServedToday - lunchCheckedOutToday);
  const currentlyDiningDinner = Math.max(0, dinnerServedToday - dinnerCheckedOutToday);
  const lunchEligibleMembers = activeMembers.filter((m) => m.mealPlanType !== 'DINNER_ONLY');
  const dinnerEligibleMembers = activeMembers.filter((m) => m.mealPlanType !== 'LUNCH_ONLY');
  const todayMealsCapacity =
    (todaySched.lunch.status === 'ON' ? lunchEligibleMembers.length : 0) +
    (todaySched.dinner.status === 'ON' ? dinnerEligibleMembers.length : 0);
  const todayMealsServed = lunchServedToday + dinnerServedToday;

  const approvedLeavesToday = new Set(
    db.leaves
      .filter((l) => l.status === 'APPROVED' && l.startDate <= today && l.endDate >= today)
      .map((l) => l.memberId)
  );

  const lunchEligibleIds = new Set(lunchEligibleMembers.map((m) => m.id));
  const dinnerEligibleIds = new Set(dinnerEligibleMembers.map((m) => m.id));

  const todayLunchSkipped = db.mealRsvps.filter(
    (r) =>
      r.date === today &&
      r.mealType === 'LUNCH' &&
      r.choice === 'SKIP' &&
      lunchEligibleIds.has(r.memberId) &&
      !approvedLeavesToday.has(r.memberId)
  ).length;

  const todayDinnerSkipped = db.mealRsvps.filter(
    (r) =>
      r.date === today &&
      r.mealType === 'DINNER' &&
      r.choice === 'SKIP' &&
      dinnerEligibleIds.has(r.memberId) &&
      !approvedLeavesToday.has(r.memberId)
  ).length;

  const lunchApprovedLeaves = [...approvedLeavesToday].filter((id) => lunchEligibleIds.has(id)).length;
  const dinnerApprovedLeaves = [...approvedLeavesToday].filter((id) => dinnerEligibleIds.has(id)).length;

  const todayLunchPlatesExpected =
    todaySched.lunch.status === 'OFF'
      ? 0
      : Math.max(0, lunchEligibleMembers.length - lunchApprovedLeaves - todayLunchSkipped);

  const todayDinnerPlatesExpected =
    todaySched.dinner.status === 'OFF'
      ? 0
      : Math.max(0, dinnerEligibleMembers.length - dinnerApprovedLeaves - todayDinnerSkipped);

  const todayLunchParcels = db.mealRsvps.filter(
    (r) =>
      r.date === today &&
      r.mealType === 'LUNCH' &&
      r.choice === 'EAT' &&
      r.diningMode === 'TIFFIN_PARCEL' &&
      activeMemberIds.has(r.memberId)
  ).length;

  const todayDinnerParcels = db.mealRsvps.filter(
    (r) =>
      r.date === today &&
      r.mealType === 'DINNER' &&
      r.choice === 'EAT' &&
      r.diningMode === 'TIFFIN_PARCEL' &&
      activeMemberIds.has(r.memberId)
  ).length;

  const todayPendingParcels = db.mealRsvps.filter(
    (r) =>
      r.date === today &&
      r.choice === 'EAT' &&
      r.diningMode === 'TIFFIN_PARCEL' &&
      r.parcelStatus !== 'PICKED_UP' &&
      activeMemberIds.has(r.memberId)
  ).length;

  const absentOrLeaveToday = todayAttendance.filter(
    (a) => a.status === 'ABSENT' || a.status === 'ON_LEAVE'
  ).length;
  const absenceRatePercent =
    activeMembers.length > 0 ? Math.round((absentOrLeaveToday / activeMembers.length) * 100) : 0;

  const dietBreakdown = {
    VEG: activeMembers.filter((m) => m.dietaryPreference === 'VEG').length,
    NON_VEG: activeMembers.filter((m) => m.dietaryPreference === 'NON_VEG').length,
    JAIN: activeMembers.filter((m) => m.dietaryPreference === 'JAIN').length,
  };

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const recs = db.attendance.filter((a) => a.date === d && activeMemberIds.has(a.memberId));
    return {
      date: d,
      label: getDayOfWeekIST(d),
      present: recs.filter((r) => r.status === 'PRESENT').length,
      absent: recs.filter((r) => r.status === 'ABSENT').length,
      onLeave: recs.filter((r) => r.status === 'ON_LEAVE').length,
      lunchServed: recs.filter((r) => Boolean(r.lunchCheckIn)).length,
      dinnerServed: recs.filter((r) => Boolean(r.dinnerCheckIn)).length,
    };
  });

  const feedItems: AnalyticsSummary['liveFeed'] = [];

  for (const rec of db.attendance) {
    const member = db.users.find((u) => u.id === rec.memberId);
    if (!member) continue;
    if (rec.lunchCheckIn) {
      feedItems.push({
        id: `${rec.id}_lunch`,
        type: 'CHECKIN',
        title: `${member.name} checked in for Lunch`,
        subtitle: `${rec.date} · ${rec.lunchCheckIn.method}`,
        timestamp: rec.lunchCheckIn.checkedInAt,
      });
      if (rec.lunchCheckIn.checkedOutAt) {
        feedItems.push({
          id: `${rec.id}_lunch_out`,
          type: 'CHECKOUT',
          title: `${member.name} checked out from Lunch`,
          subtitle: `${rec.date} · ${rec.lunchCheckIn.checkOutMethod || 'SELF'}`,
          timestamp: rec.lunchCheckIn.checkedOutAt,
        });
      }
    }
    if (rec.dinnerCheckIn) {
      feedItems.push({
        id: `${rec.id}_dinner`,
        type: 'CHECKIN',
        title: `${member.name} checked in for Dinner`,
        subtitle: `${rec.date} · ${rec.dinnerCheckIn.method}`,
        timestamp: rec.dinnerCheckIn.checkedInAt,
      });
      if (rec.dinnerCheckIn.checkedOutAt) {
        feedItems.push({
          id: `${rec.id}_dinner_out`,
          type: 'CHECKOUT',
          title: `${member.name} checked out from Dinner`,
          subtitle: `${rec.date} · ${rec.dinnerCheckIn.checkOutMethod || 'SELF'}`,
          timestamp: rec.dinnerCheckIn.checkedOutAt,
        });
      }
    }
  }

  for (const u of db.users) {
    if (u.role === 'MEMBER') {
      feedItems.push({
        id: `join_${u.id}`,
        type: 'SIGNUP',
        title: `${u.name} joined (${u.memberCode})`,
        subtitle: `${u.dietaryPreference}${u.roomOrHostel ? ` · ${u.roomOrHostel}` : ''}`,
        timestamp: u.joinedAt,
      });
    }
  }

  for (const p of db.payments) {
    feedItems.push({
      id: `pay_${p.id}`,
      type: 'PAYMENT',
      title: `${p.memberName || 'Member'} ${p.status === 'VERIFIED' ? 'paid' : 'submitted'} ₹${p.amount}`,
      subtitle: `${p.method} · ${p.status}`,
      timestamp: p.verifiedAt || p.createdAt,
    });
  }

  for (const lv of db.leaves) {
    const member = db.users.find((u) => u.id === lv.memberId);
    feedItems.push({
      id: `lv_${lv.id}`,
      type: 'LEAVE',
      title: `${member?.name || 'Member'} leave ${lv.status.toLowerCase()}`,
      subtitle: `${lv.startDate} to ${lv.endDate}`,
      timestamp: lv.reviewedAt || lv.createdAt,
    });
  }

  feedItems.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    todayMealsServed,
    todayMealsCapacity,
    todayLunchServed: lunchServedToday,
    todayDinnerServed: dinnerServedToday,
    currentlyDiningLunch,
    currentlyDiningDinner,
    lunchCheckedOutToday,
    dinnerCheckedOutToday,
    todayLunchPlatesExpected,
    todayDinnerPlatesExpected,
    todayLunchSkipped,
    todayDinnerSkipped,
    todayLunchParcels,
    todayDinnerParcels,
    todayPendingParcels,
    absenceRatePercent,
    dietBreakdown,
    last7Days,
    liveFeed: feedItems.slice(0, 12),
  };
}

export function computeMemberDiningInsights(
  db: MessWorkspaceRecord,
  memberId: string,
  monthStr: string
): MemberDiningInsights {
  const today = getTodayIST();
  const shift = getCurrentMealShiftIST();
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const activeIds = new Set(activeMembers.map((m) => m.id));

  const todayAtt = db.attendance.filter((a) => a.date === today && activeIds.has(a.memberId));
  const currentlyDiningCount = todayAtt.filter((a) => {
    const slot = shift === 'LUNCH' ? a.lunchCheckIn : a.dinnerCheckIn;
    return Boolean(slot && !slot.checkedOutAt);
  }).length;

  const eligibleForShift = activeMembers.filter((m) =>
    shift === 'LUNCH' ? m.mealPlanType !== 'DINNER_ONLY' : m.mealPlanType !== 'LUNCH_ONLY'
  ).length;
  const activeCapacity = Math.max(1, eligibleForShift);
  const occupancyPercent = Math.min(100, Math.round((currentlyDiningCount / activeCapacity) * 100));
  const crowdLevel: MemberDiningInsights['crowdLevel'] =
    occupancyPercent >= 70 ? 'PEAK' : occupancyPercent >= 35 ? 'MODERATE' : 'QUIET';

  const myAtt = db.attendance.filter((a) => a.memberId === memberId);
  const myAttByDate = new Map(myAtt.map((a) => [a.date, a]));

  // Consecutive present days ending today or yesterday
  let currentStreakDays = 0;
  let cursor = today;
  if (myAttByDate.get(today)?.status !== 'PRESENT') {
    cursor = addDays(today, -1);
  }
  for (let i = 0; i < 60; i++) {
    const rec = myAttByDate.get(cursor);
    if (rec?.status === 'PRESENT') {
      currentStreakDays += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  const monthAtt = myAtt.filter((a) => a.date.startsWith(monthStr));
  const monthPresentDays = monthAtt.filter((a) => a.status === 'PRESENT').length;
  const monthAbsentDays = monthAtt.filter((a) => a.status === 'ABSENT').length;
  const monthLeaveDays = monthAtt.filter((a) => a.status === 'ON_LEAVE').length;
  const monthLunchCount = monthAtt.filter((a) => Boolean(a.lunchCheckIn)).length;
  const monthDinnerCount = monthAtt.filter((a) => Boolean(a.dinnerCheckIn)).length;

  const monthTiffinCount = db.mealRsvps.filter(
    (r) =>
      r.memberId === memberId &&
      r.date.startsWith(monthStr) &&
      r.choice === 'EAT' &&
      r.diningMode === 'TIFFIN_PARCEL'
  ).length;

  const myFeedback = db.feedback.filter((f) => f.memberId === memberId);
  const avgMealRatingGiven =
    myFeedback.length > 0
      ? Math.round((myFeedback.reduce((s, f) => s + f.rating, 0) / myFeedback.length) * 10) / 10
      : 0;

  return {
    todayIST: today,
    currentShiftIST: shift,
    crowdLevel,
    currentlyDiningCount,
    activeCapacity,
    occupancyPercent,
    currentStreakDays,
    monthPresentDays,
    monthAbsentDays,
    monthLeaveDays,
    monthLunchCount,
    monthDinnerCount,
    monthTiffinCount,
    avgMealRatingGiven,
  };
}

export function runScheduledMessAutomation(
  db: MessWorkspaceRecord,
  forceManual = false
): AutomationRunSummary {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const today = getTodayIST();
  const yesterday = addDays(today, -1);
  const currentMonth = today.slice(0, 7);

  if (!db.messConfig.automation) {
    db.messConfig.automation = {
      autoEodEnabled: true,
      autoRotateDailyQr: true,
      autoCheckoutHours: 3,
      autoLowStockAlert: true,
      autoMonthlyInvoiceRollover: true,
    };
  }
  const autoCfg = db.messConfig.automation;

  let eodProcessedCount = 0;
  let autoCheckedOutCount = 0;
  let qrRotated = false;
  let lowStockItemsCount = 0;
  let invoicesSyncedCount = 0;

  // 1. Auto End-of-Day Absent & Rebate Sync for yesterday (once per IST day or on manual trigger)
  if (autoCfg.autoEodEnabled && (autoCfg.lastAutoEodDate !== yesterday || forceManual)) {
    const eodRes = processEodAutoAbsent(db, yesterday, 'Automated EOD absent & rebate sync');
    eodProcessedCount = eodRes.processedCount;
    autoCfg.lastAutoEodDate = yesterday;
  }

  // 2. Auto Shift Check-Out Sweeper (closes open Lunch/Dinner check-ins older than autoCheckoutHours)
  const sweepHours = Number(autoCfg.autoCheckoutHours) || 0;
  if (sweepHours > 0) {
    const maxOpenMs = sweepHours * 3600_000;
    for (const rec of db.attendance) {
      if (rec.lunchCheckIn?.checkedInAt && !rec.lunchCheckIn.checkedOutAt) {
        const inMs = Date.parse(rec.lunchCheckIn.checkedInAt);
        if (Number.isFinite(inMs) && nowMs - inMs >= maxOpenMs) {
          rec.lunchCheckIn.checkedOutAt = new Date(inMs + maxOpenMs).toISOString();
          rec.lunchCheckIn.checkOutMethod = 'AUTO';
          rec.updatedAt = nowIso;
          autoCheckedOutCount += 1;
        }
      }
      if (rec.dinnerCheckIn?.checkedInAt && !rec.dinnerCheckIn.checkedOutAt) {
        const inMs = Date.parse(rec.dinnerCheckIn.checkedInAt);
        if (Number.isFinite(inMs) && nowMs - inMs >= maxOpenMs) {
          rec.dinnerCheckIn.checkedOutAt = new Date(inMs + maxOpenMs).toISOString();
          rec.dinnerCheckIn.checkOutMethod = 'AUTO';
          rec.updatedAt = nowIso;
          autoCheckedOutCount += 1;
        }
      }
    }
  }

  // 3. Auto Daily Counter QR Rotation at new IST date (prevents yesterday's counter QR reuse)
  if (autoCfg.autoRotateDailyQr) {
    const rotatedDateIST = db.messConfig.dailyQr.rotatedAt
      ? getTodayIST(new Date(db.messConfig.dailyQr.rotatedAt))
      : '';
    if (rotatedDateIST !== today) {
      db.messConfig.dailyQr = {
        ...db.messConfig.dailyQr,
        lunchToken: `LCH_${crypto.randomBytes(12).toString('hex')}`,
        dinnerToken: `DNR_${crypto.randomBytes(12).toString('hex')}`,
        generalToken: `GEN_${crypto.randomBytes(12).toString('hex')}`,
        version: (db.messConfig.dailyQr.version || 1) + 1,
        rotatedAt: nowIso,
        rotatedBy: 'Auto Daily Scheduler',
      };
      qrRotated = true;
    }
  }

  // 4. Auto Low-Stock Pantry Alert Note (creates/updates pinned Inventory Alert when stock <= minThreshold)
  if (autoCfg.autoLowStockAlert) {
    const lowItems = db.inventory.filter((item) => item.quantity <= item.minThreshold);
    lowStockItemsCount = lowItems.length;
    if (lowItems.length > 0 && (autoCfg.lastLowStockAlertDate !== today || forceManual)) {
      const alertTitle = `Low-Stock Pantry Alert (${today})`;
      const summaryLine = lowItems
        .map((i) => `${i.name}: ${i.quantity} ${i.unit} (min ${i.minThreshold})`)
        .join(' · ');
      const existingNote = db.adminNotes.find((n) => n.title === alertTitle);
      if (existingNote) {
        existingNote.content = `Auto-detected ${lowItems.length} item(s) at or below restock threshold: ${summaryLine}`;
        existingNote.updatedAt = nowIso;
      } else {
        db.adminNotes.unshift({
          id: `note_${crypto.randomBytes(6).toString('hex')}`,
          title: alertTitle,
          content: `Auto-detected ${lowItems.length} item(s) at or below restock threshold: ${summaryLine}`,
          category: 'KITCHEN',
          pinned: true,
          date: today,
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: 'Automation Engine',
        });
      }
      autoCfg.lastLowStockAlertDate = today;
    }
  }

  // 5. Auto Monthly Invoice Sync / Rollover (ensures current month invoices exist & reflect latest rebates)
  if (autoCfg.autoMonthlyInvoiceRollover && (autoCfg.lastAutoInvoiceMonth !== currentMonth || forceManual)) {
    const synced = recalculateInvoicesForMonth(db, currentMonth);
    invoicesSyncedCount = synced.length;
    autoCfg.lastAutoInvoiceMonth = currentMonth;
  }

  const summary: AutomationRunSummary = {
    ranAt: nowIso,
    eodProcessedCount,
    autoCheckedOutCount,
    qrRotated,
    lowStockItemsCount,
    invoicesSyncedCount,
  };
  autoCfg.lastRunAt = nowIso;
  autoCfg.lastRunSummary = summary;
  return summary;
}

export const VALID_FOOD_QUALITY_TAGS: FoodQualityTag[] = [
  'TASTE',
  'HYGIENE',
  'PORTION',
  'TEMPERATURE',
  'FRESHNESS',
  'SPICE_BALANCE',
];

function roundAvg(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

export function computeDailyFoodRatingSummary(
  db: MessWorkspaceRecord,
  targetDate: string,
  requesterUserId?: string
): DailyFoodRatingSummary {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : getTodayIST();
  const schedule = getOrCreateMealSchedule(db, safeDate);

  const buildMealStat = (mealType: MealType): DailyMealRatingStat => {
    const entries = db.feedback.filter((f) => f.date === safeDate && f.mealType === mealType);
    const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const tagCounts = new Map<FoodQualityTag, number>();
    const tasteVals: number[] = [];
    const hygieneVals: number[] = [];
    const quantityVals: number[] = [];

    for (const f of entries) {
      const r = Math.min(5, Math.max(1, Math.round(f.rating))) as 1 | 2 | 3 | 4 | 5;
      distribution[r] += 1;
      if (typeof f.tasteRating === 'number' && f.tasteRating >= 1 && f.tasteRating <= 5) {
        tasteVals.push(f.tasteRating);
      }
      if (typeof f.hygieneRating === 'number' && f.hygieneRating >= 1 && f.hygieneRating <= 5) {
        hygieneVals.push(f.hygieneRating);
      }
      if (typeof f.quantityRating === 'number' && f.quantityRating >= 1 && f.quantityRating <= 5) {
        quantityVals.push(f.quantityRating);
      }
      if (Array.isArray(f.tags)) {
        for (const t of f.tags) {
          if (VALID_FOOD_QUALITY_TAGS.includes(t)) {
            tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
          }
        }
      }
    }

    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag, count]) => ({ tag, count }));

    const myRaw = requesterUserId
      ? entries.find((f) => f.memberId === requesterUserId) ?? null
      : null;
    const myRating = myRaw
      ? {
          ...myRaw,
          memberName: db.users.find((u) => u.id === myRaw.memberId)?.name ?? 'Member',
        }
      : null;

    const menuItems = mealType === 'LUNCH' ? [...schedule.lunch.items] : [...schedule.dinner.items];
    const mealStatus = mealType === 'LUNCH' ? schedule.lunch.status : schedule.dinner.status;

    return {
      date: safeDate,
      mealType,
      mealStatus,
      avgRating: roundAvg(entries.map((e) => e.rating)),
      totalRatings: entries.length,
      avgTaste: roundAvg(tasteVals),
      avgHygiene: roundAvg(hygieneVals),
      avgQuantity: roundAvg(quantityVals),
      distribution,
      topTags,
      menuItems,
      myRating,
    };
  };

  const today = getTodayIST();
  const anchor = safeDate <= today ? safeDate : today;
  const last7Days: DailyFoodRatingSummary['last7Days'] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = addDays(anchor, -offset);
    const dayFeedback = db.feedback.filter((f) => f.date === d);
    const lunchEntries = dayFeedback.filter((f) => f.mealType === 'LUNCH');
    const dinnerEntries = dayFeedback.filter((f) => f.mealType === 'DINNER');
    last7Days.push({
      date: d,
      lunchAvg: roundAvg(lunchEntries.map((e) => e.rating)),
      lunchCount: lunchEntries.length,
      dinnerAvg: roundAvg(dinnerEntries.map((e) => e.rating)),
      dinnerCount: dinnerEntries.length,
    });
  }

  return {
    date: safeDate,
    lunch: buildMealStat('LUNCH'),
    dinner: buildMealStat('DINNER'),
    last7Days,
  };
}



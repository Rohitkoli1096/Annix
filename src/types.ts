export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF' | 'MEMBER';
export type MemberStatus = 'ACTIVE' | 'ARCHIVED' | 'RESIGNED';
export type DietaryPreference = 'VEG' | 'NON_VEG' | 'JAIN';
export type MealPlanType = 'FULL_TIME' | 'LUNCH_ONLY' | 'DINNER_ONLY';
export type MealType = 'LUNCH' | 'DINNER';
export type MealStatus = 'ON' | 'OFF';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'ON_LEAVE';
export type StreakCountMode = 'ALL_STREAK_DAYS' | 'DAYS_AFTER_THRESHOLD';
export type RebateRateMode = 'FIXED_PER_DAY' | 'PERCENT_OF_DAILY_RATE';
export type BillingModel = 'POSTPAID' | 'PREPAID';
export type PaymentMethod = 'RAZORPAY' | 'UPI_QR' | 'CASH';
export type PaymentStatus = 'VERIFIED' | 'PENDING_VERIFICATION' | 'REJECTED';
export type SubscriptionPlanId = 'FREE' | 'PRO' | 'ENTERPRISE';
export type SubscriptionBillingCycle = 'MONTHLY' | 'ANNUAL';
export type ExpenseCategory =
  | 'GROCERIES'
  | 'VEGETABLES'
  | 'DAIRY'
  | 'FUEL_GAS'
  | 'STAFF'
  | 'UTILITIES'
  | 'OTHER';
export type ExpensePaymentMode = 'CASH' | 'UPI' | 'BANK';
export type AdminNoteCategory = 'KITCHEN' | 'VENDOR' | 'MEMBER' | 'FINANCE' | 'REMINDER';
export type TicketCategory = 'FOOD_QUALITY' | 'HYGIENE' | 'BILLING_REBATE' | 'QR_APP' | 'OTHER';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export interface PublicUser {
  id: string;
  memberCode: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: MemberStatus;
  dietaryPreference: DietaryPreference;
  mealPlanType?: MealPlanType;
  roomOrHostel: string;
  avatarUrl?: string;
  emergencyContact?: string;
  dietaryNotes?: string;
  monthlyBaseFee: number;
  carryForwardCredit: number;
  joinedAt: string;
  archivedAt?: string;
  resignedAt?: string;
  resignedToMessId?: string;
  resignedToMessName?: string;
  messId?: string;
  messName?: string;
}

export interface RemovedMemberRecord {
  id: string;
  memberCode: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  previousStatus: MemberStatus;
  dietaryPreference: DietaryPreference;
  mealPlanType?: MealPlanType;
  roomOrHostel: string;
  monthlyBaseFee: number;
  carryForwardCredit: number;
  joinedAt: string;
  removedAt: string;
  removedBy: string;
  removalReason?: string;
  summary: {
    totalPresentDays: number;
    totalAbsentDays: number;
    totalLeaveDays: number;
    totalPaidInr: number;
    totalRebateInr: number;
    pendingDuesInr: number;
  };
}

export interface RebateRules {
  enabled: boolean;
  minContinuousAbsentDays: number;
  rebatePerDay: number;
  rebateMode: RebateRateMode;
  rebatePercent: number;
  streakCountMode: StreakCountMode;
  defaultMonthlyBaseFee: number;
  lunchOnlyMonthlyBaseFee?: number;
  dinnerOnlyMonthlyBaseFee?: number;
  billingModel: BillingModel;
}

export interface MealCutoffSettings {
  lunchCutoffTime: string; // HH:mm in IST, e.g. "11:30"
  dinnerCutoffTime: string; // HH:mm in IST, e.g. "19:00"
  lunchServingWindow: string; // e.g. "12:30 PM – 2:30 PM"
  dinnerServingWindow: string; // e.g. "7:30 PM – 9:30 PM"
  guestPlateRateInr?: number;
}

export interface PaymentQrHistoryItem {
  version: number;
  upiId: string;
  payeeName: string;
  imageUrl: string;
  dynamicAmountPrefill: boolean;
  instructions: string;
  updatedAt: string;
  updatedBy: string;
}

export interface PaymentQrConfig {
  upiId: string;
  payeeName: string;
  imageUrl: string;
  dynamicAmountPrefill: boolean;
  instructions: string;
  version: number;
  updatedAt: string;
  history: PaymentQrHistoryItem[];
}

export interface DailyQrPublicConfig {
  activeShift: 'AUTO' | MealType;
  version: number;
  rotatedAt: string;
  rotatedBy: string;
}

export interface WhatsAppSettings {
  enabled: boolean;
  notifyMealOff: boolean;
  notifyFeeDue: boolean;
  notifyRebate: boolean;
  senderPhone?: string;
  senderPhoneVerified?: boolean;
  senderPhoneVerifiedAt?: string;
}

export interface EmailSettings {
  enabled: boolean;
  notifyMemberWelcome: boolean;
  notifyFeeDue: boolean;
  notifyMealOff: boolean;
  replyToEmail?: string;
}

export interface EmailLogRecord {
  id: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  event: string;
  provider: 'RESEND' | 'SMTP' | 'NONE';
  status: 'SENT' | 'SKIPPED_NOT_CONFIGURED' | 'FAILED';
  detail: string;
  createdAt: string;
}

export interface AiAutomationRunSummary {
  ranAt: string;
  menuAutoFilledDate?: string;
  menuLunchCount?: number;
  menuDinnerCount?: number;
  opsGuardNoteTitle?: string;
  predictedLunchPlates?: number;
  predictedDinnerPlates?: number;
  opsAlertsCount?: number;
  summaryText: string;
}

export interface AutomationRunSummary {
  ranAt: string;
  eodProcessedCount: number;
  autoCheckedOutCount: number;
  qrRotated: boolean;
  lowStockItemsCount: number;
  invoicesSyncedCount: number;
}

export interface AutomationSettings {
  autoEodEnabled: boolean;
  autoRotateDailyQr: boolean;
  autoCheckoutHours: number; // 0 = disabled, e.g., 3 = auto check-out open shifts after 3h
  autoLowStockAlert: boolean;
  autoMonthlyInvoiceRollover: boolean;
  autoAiMenuEnabled?: boolean;
  autoAiOpsGuardEnabled?: boolean;
  lastAutoEodDate?: string;
  lastLowStockAlertDate?: string;
  lastAutoInvoiceMonth?: string;
  lastAiMenuDate?: string;
  lastAiOpsDate?: string;
  lastAiMenuSummary?: string;
  lastAiOpsSummary?: string;
  lastAiRunSummary?: AiAutomationRunSummary;
  lastRunAt?: string;
  lastRunSummary?: AutomationRunSummary;
}

export interface MessConfigPublic {
  id: string;
  name: string;
  timezone: 'Asia/Kolkata';
  currency: 'INR';
  subscriptionTier: 'FREE' | 'PRO';
  subscriptionPlanId: SubscriptionPlanId;
  subscriptionBillingCycle?: SubscriptionBillingCycle;
  freeSeatLimit: number;
  proPlanPriceInr: number;
  enterprisePlanPriceInr?: number;
  subscriptionPaidAt?: string;
  subscriptionExpiresAt?: string;
  rebateRules: RebateRules;
  mealCutoff: MealCutoffSettings;
  paymentQr: PaymentQrConfig;
  dailyQr: DailyQrPublicConfig;
  whatsappSettings: WhatsAppSettings;
  emailSettings?: EmailSettings;
  automation?: AutomationSettings;
  status?: 'ACTIVE' | 'SUSPENDED';
  createdAt?: string;
}

export interface SubscriptionPlanCatalogItem {
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  seatLimit: number | null; // null = unlimited
  monthlyPriceInr: number;
  annualPriceInr: number;
  features: string[];
  highlighted?: boolean;
}

export interface SubscriptionOrderRecord {
  id: string;
  planId: 'PRO' | 'ENTERPRISE';
  planName: string;
  billingCycle: SubscriptionBillingCycle;
  baseAmountInr: number;
  gstAmountInr: number;
  totalAmountInr: number;
  method: 'RAZORPAY' | 'UPI_TRANSFER';
  status: 'ACTIVE' | 'PENDING_VERIFICATION' | 'REJECTED';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  utrOrRef?: string;
  proofImageUrl?: string;
  receiptNumber: string;
  validFrom: string;
  validUntil: string;
  createdAt: string;
  verifiedAt?: string;
  purchasedBy: string;
}

export interface SeatStats {
  activeCount: number;
  archivedCount: number;
  resignedCount?: number;
  removedCount?: number;
  staffCount: number;
  freeSeatLimit: number;
  subscriptionTier: 'FREE' | 'PRO';
  subscriptionPlanId: SubscriptionPlanId;
  nearLimit: boolean;
  atLimit: boolean;
  remainingFreeSeats: number;
}

export interface MealSlot {
  status: MealStatus;
  items: string[];
  note: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface MealSchedule {
  date: string;
  lunch: MealSlot;
  dinner: MealSlot;
  updatedAt: string;
}

export type DiningMode = 'DINE_IN' | 'TIFFIN_PARCEL';
export type ParcelStatus = 'REQUESTED' | 'PACKED' | 'PICKED_UP';

export interface MealRsvpRecord {
  id: string;
  memberId: string;
  memberName?: string;
  memberCode?: string;
  date: string;
  mealType: MealType;
  choice: 'EAT' | 'SKIP';
  diningMode?: DiningMode;
  parcelStatus?: ParcelStatus;
  parcelCode?: string;
  parcelNote?: string;
  updatedAt: string;
}

export interface MenuPollOptionPublic {
  id: string;
  label: string;
  voteCount: number;
  votedByMe: boolean;
}

export interface MenuPollPublic {
  id: string;
  question: string;
  mealType: MealType;
  targetDate: string;
  status: 'OPEN' | 'CLOSED';
  totalVotes: number;
  options: MenuPollOptionPublic[];
  createdAt: string;
  createdBy: string;
}

export interface GuestMealRequest {
  id: string;
  memberId: string;
  memberName?: string;
  memberCode?: string;
  date: string;
  mealType: MealType;
  guestCount: number;
  amountInr: number;
  note: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface MealCheckIn {
  checkedInAt: string;
  checkedOutAt?: string;
  method: 'QR' | 'MANUAL' | 'AUTO' | 'PASS';
  checkOutMethod?: 'QR' | 'MANUAL' | 'PASS' | 'SELF' | 'AUTO';
  qrVersion?: number;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  date: string;
  status: AttendanceStatus;
  lunchCheckIn?: MealCheckIn;
  dinnerCheckIn?: MealCheckIn;
  source: 'QR' | 'MANUAL' | 'LEAVE_APPROVED' | 'EOD_AUTO' | 'PASS_SCAN';
  note?: string;
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  memberId: string;
  memberName?: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface ExtraCharge {
  id: string;
  memberId: string;
  month: string;
  date: string;
  description: string;
  amount: number;
  createdAt: string;
  createdBy: string;
}

export interface RebateStreakDetail {
  startDate: string;
  endDate: string;
  totalAbsentDays: number;
  eligibleDaysInStreak: number;
  daysAllocatedToMonth: number;
  amountInMonth: number;
}

export interface InvoiceRecord {
  id: string;
  memberId: string;
  memberName?: string;
  month: string;
  baseFee: number;
  rebateAmount: number;
  rebateDays: number;
  streaks: RebateStreakDetail[];
  extrasTotal: number;
  carryForwardApplied: number;
  paidTotal: number;
  netPayable: number;
  excessCreditGenerated: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID';
  locked: boolean;
  lockedAt?: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  memberId: string;
  memberName?: string;
  month: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  utrOrRef?: string;
  proofImageUrl?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  receiptNumber: string;
  createdAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
  rejectionReason?: string;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  month: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMode?: ExpensePaymentMode;
  createdAt: string;
  createdBy: string;
}

export interface AdminNoteRecord {
  id: string;
  title: string;
  content: string;
  category: AdminNoteCategory;
  pinned: boolean;
  date: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface MemberDiningInsights {
  todayIST: string;
  currentShiftIST: MealType;
  crowdLevel: 'QUIET' | 'MODERATE' | 'PEAK';
  currentlyDiningCount: number;
  activeCapacity: number;
  occupancyPercent: number;
  currentStreakDays: number;
  monthPresentDays: number;
  monthAbsentDays: number;
  monthLeaveDays: number;
  monthLunchCount: number;
  monthDinnerCount: number;
  monthTiffinCount: number;
  avgMealRatingGiven: number;
}

export type FoodQualityTag =
  | 'TASTE'
  | 'HYGIENE'
  | 'PORTION'
  | 'TEMPERATURE'
  | 'FRESHNESS'
  | 'SPICE_BALANCE';

export interface FeedbackRecord {
  id: string;
  memberId: string;
  memberName?: string;
  date: string;
  mealType: MealType;
  rating: number;
  tasteRating?: number;
  hygieneRating?: number;
  quantityRating?: number;
  tags?: FoodQualityTag[];
  menuItemsSnapshot?: string[];
  comment: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DailyMealRatingStat {
  date: string;
  mealType: MealType;
  mealStatus: MealStatus;
  avgRating: number | null;
  totalRatings: number;
  avgTaste: number | null;
  avgHygiene: number | null;
  avgQuantity: number | null;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  topTags: Array<{ tag: FoodQualityTag; count: number }>;
  menuItems: string[];
  myRating: FeedbackRecord | null;
}

export interface DailyFoodRatingSummary {
  date: string;
  lunch: DailyMealRatingStat;
  dinner: DailyMealRatingStat;
  last7Days: Array<{
    date: string;
    lunchAvg: number | null;
    lunchCount: number;
    dinnerAvg: number | null;
    dinnerCount: number;
  }>;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: 'STAPLES' | 'PRODUCE' | 'DAIRY' | 'FUEL' | 'OTHER';
  quantity: number;
  unit: string;
  minThreshold: number;
  updatedAt: string;
  updatedBy: string;
}

export interface MessNotice {
  id: string;
  title: string;
  body: string;
  priority: 'NORMAL' | 'URGENT';
  createdAt: string;
  createdBy: string;
}

export interface SupportTicket {
  id: string;
  memberId: string;
  memberName?: string;
  category: TicketCategory;
  subject: string;
  description: string;
  status: TicketStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppLogRecord {
  id: string;
  recipientPhone: string;
  memberName: string;
  event: string;
  message: string;
  status: 'SENT' | 'SKIPPED_NOT_CONFIGURED' | 'FAILED';
  detail: string;
  createdAt: string;
}

export interface ContactInquiryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  messSize: string;
  message: string;
  createdAt: string;
}

export interface IntegrationStatus {
  database: 'cloudsql' | 'json-file';
  gemini: boolean;
  razorpay: boolean;
  razorpayMode?: 'live' | 'unconfigured';
  googleOAuth: boolean;
  cloudinary: boolean;
  whatsapp: boolean;
  email: boolean;
  emailProvider?: 'RESEND' | 'SMTP' | 'NONE';
  todayIST: string;
  currentMonthIST: string;
  currentShiftIST: MealType;
  currentTimeIST: string;
}

export interface QrScanEventResult {
  eventType:
    | 'ATTENDANCE'
    | 'MEMBER_PASS'
    | 'PARCEL'
    | 'PAYMENT_RECEIPT'
    | 'SUBSCRIPTION_INVOICE';
  verified: boolean;
  signed?: boolean;
  title: string;
  detail: string;
  shift?: MealType;
  action?: string;
  memberName?: string;
  memberCode?: string;
  parcelCode?: string;
  parcelStatus?: ParcelStatus;
  receiptNumber?: string;
  amountInr?: number;
  statusLabel?: string;
  timestamp?: string;
  payment?: PaymentRecord;
  subscriptionOrder?: SubscriptionOrderRecord;
}

export interface AnalyticsSummary {
  todayMealsServed: number;
  todayMealsCapacity: number;
  todayLunchServed: number;
  todayDinnerServed: number;
  currentlyDiningLunch: number;
  currentlyDiningDinner: number;
  lunchCheckedOutToday: number;
  dinnerCheckedOutToday: number;
  todayLunchPlatesExpected: number;
  todayDinnerPlatesExpected: number;
  todayLunchSkipped: number;
  todayDinnerSkipped: number;
  todayLunchParcels: number;
  todayDinnerParcels: number;
  todayPendingParcels: number;
  absenceRatePercent: number;
  dietBreakdown: { VEG: number; NON_VEG: number; JAIN: number };
  last7Days: Array<{
    date: string;
    label: string;
    present: number;
    absent: number;
    onLeave: number;
    lunchServed: number;
    dinnerServed: number;
  }>;
  liveFeed: Array<{
    id: string;
    type: 'CHECKIN' | 'CHECKOUT' | 'SIGNUP' | 'PAYMENT' | 'LEAVE' | 'MEAL_STATUS';
    title: string;
    subtitle: string;
    timestamp: string;
  }>;
}

export interface SuperAdminMessSummary {
  id: string;
  name: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt?: string;
  isPrimary: boolean;
  subscriptionTier: 'FREE' | 'PRO';
  subscriptionPlanId: SubscriptionPlanId;
  subscriptionBillingCycle?: SubscriptionBillingCycle;
  subscriptionPaidAt?: string;
  subscriptionExpiresAt?: string;
  freeSeatLimit: number;
  activeMembers: number;
  archivedMembers: number;
  resignedMembers?: number;
  removedMembersCount?: number;
  staffCount: number;
  adminCount: number;
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  todayMealsServed: number;
  todayMealsCapacity: number;
  monthlyCollectedInr: number;
  monthlyPendingDuesInr: number;
  monthlyExpensesInr: number;
  pendingPaymentsCount: number;
  openTicketsCount: number;
  upiId: string;
}

export interface SuperAdminGlobalUser {
  messId: string;
  messName: string;
  user: PublicUser;
}

export interface SuperAdminOverviewResponse {
  platformTotals: {
    totalMesses: number;
    activeMesses: number;
    suspendedMesses: number;
    proOrCampusMesses: number;
    totalActiveMembers: number;
    totalRemovedMembers?: number;
    totalStaff: number;
    totalAdmins: number;
    totalMonthlyCollectedInr: number;
    totalPendingDuesInr: number;
    totalMonthlyExpensesInr: number;
    todayMealsServed: number;
    pendingPaymentApprovals: number;
    pendingSubOrders: number;
    openTickets: number;
    totalInquiries: number;
    newsletterCount: number;
  };
  messes: SuperAdminMessSummary[];
  users: SuperAdminGlobalUser[];
  superAdmins: PublicUser[];
  subscriptionOrders: Array<SubscriptionOrderRecord & { messId: string; messName: string }>;
  inquiries: ContactInquiryRecord[];
  newsletterSubscribers: Array<{ id: string; email: string; subscribedAt: string }>;
  currentMonthIST: string;
  todayIST: string;
  privacyMode?: 'FULL_PLATFORM_OVERSIGHT' | 'STRICT_TENANT_ISOLATION';
  databaseMode?: 'cloudsql' | 'json-file';
  emailConfigured?: boolean;
  razorpayConfigured?: boolean;
}

export interface SuperAdminMessDetailsResponse {
  mess: SuperAdminMessSummary;
  messConfig: MessConfigPublic;
  members: PublicUser[];
  removedMembers: RemovedMemberRecord[];
  financials: {
    currentMonthIST: string;
    monthCollectedInr: number;
    monthPendingDuesInr: number;
    monthExpensesInr: number;
    allTimeCollectedInr: number;
    allTimeExpensesInr: number;
    totalInvoicesCount: number;
    totalPaymentsCount: number;
    pendingPaymentsCount: number;
    recentInvoices: InvoiceRecord[];
    recentPayments: PaymentRecord[];
    recentExpenses: ExpenseRecord[];
    subscriptionOrders: SubscriptionOrderRecord[];
  };
  operations: {
    todayIST: string;
    todaySchedule: MealSchedule;
    totalAttendanceRecords: number;
    totalLeavesCount: number;
    pendingLeavesCount: number;
    totalFeedbackCount: number;
    avgFoodRating: number | null;
    totalNoticesCount: number;
    totalTicketsCount: number;
    openTicketsCount: number;
    inventoryCount: number;
    lowStockCount: number;
    recentTickets: SupportTicket[];
    recentNotices: MessNotice[];
  };
}

export interface DeviceSessionPublic {
  id: string;
  deviceType: 'MOBILE' | 'TABLET' | 'DESKTOP';
  deviceLabel: string;
  browser: string;
  os: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}


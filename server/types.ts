import type {
  AdminNoteRecord,
  AttendanceRecord,
  ContactInquiryRecord,
  EmailLogRecord,
  ExpenseRecord,
  ExtraCharge,
  FeedbackRecord,
  GuestMealRequest,
  InventoryItem,
  InvoiceRecord,
  LeaveRequest,
  MealRsvpRecord,
  MealSchedule,
  MealType,
  MessConfigPublic,
  MessNotice,
  PaymentRecord,
  PublicUser,
  RemovedMemberRecord,
  SubscriptionOrderRecord,
  SupportTicket,
  UserRole,
  WhatsAppLogRecord,
} from '../src/types.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
  googleSub?: string;
}

export interface DailyQrSecretConfig {
  lunchToken: string;
  dinnerToken: string;
  generalToken: string;
  activeShift: 'AUTO' | 'LUNCH' | 'DINNER';
  version: number;
  rotatedAt: string;
  rotatedBy: string;
}

export interface PendingMemberTransferOtp {
  id: string;
  email: string;
  sourceMessId: string;
  sourceMessName: string;
  sourceUserId: string;
  otpHash: string;
  expiresAt: string;
  attempts: number;
  createdAt: string;
}

export interface StoredMessConfig extends Omit<MessConfigPublic, 'dailyQr'> {
  dailyQr: DailyQrSecretConfig;
  razorpaySubscriptionPaymentId?: string;
  pendingPhoneOtp?: {
    phone: string;
    otpHash: string;
    expiresAt: string;
    attempts: number;
  };
  pendingMemberTransferOtps?: PendingMemberTransferOtp[];
}

export interface MenuPollOptionStored {
  id: string;
  label: string;
  voterIds: string[];
}

export interface MenuPollRecord {
  id: string;
  question: string;
  mealType: MealType;
  targetDate: string;
  status: 'OPEN' | 'CLOSED';
  options: MenuPollOptionStored[];
  createdAt: string;
  createdBy: string;
}

export interface NewsletterSubscriberRecord {
  id: string;
  email: string;
  subscribedAt: string;
}

export interface MessWorkspaceRecord {
  messConfig: StoredMessConfig;
  users: StoredUser[];
  removedMembers: RemovedMemberRecord[];
  mealSchedules: Record<string, MealSchedule>;
  mealRsvps: MealRsvpRecord[];
  menuPolls: MenuPollRecord[];
  guestMealRequests: GuestMealRequest[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  extraCharges: ExtraCharge[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  subscriptionOrders: SubscriptionOrderRecord[];
  expenses: ExpenseRecord[];
  adminNotes: AdminNoteRecord[];
  feedback: FeedbackRecord[];
  inventory: InventoryItem[];
  notices: MessNotice[];
  tickets: SupportTicket[];
  whatsappLogs: WhatsAppLogRecord[];
  emailLogs: EmailLogRecord[];
}

export interface DeviceSessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  role: UserRole;
  email: string;
  messId: string;
  deviceType?: 'MOBILE' | 'TABLET' | 'DESKTOP';
  deviceLabel?: string;
  browser?: string;
  os?: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface MandairyDatabase extends MessWorkspaceRecord {
  superAdmins: StoredUser[];
  messes: MessWorkspaceRecord[];
  contactInquiries: ContactInquiryRecord[];
  newsletterSubscribers: NewsletterSubscriberRecord[];
  deviceSessions?: DeviceSessionRecord[];
}

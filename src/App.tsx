import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarCheck,
  Camera,
  Clock,
  Command,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  LogOut,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Save,
  Search,
  Settings,
  Trash2,
  TrendingUp,
  User as UserIcon,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { LoggedInDevicesPanel } from './components/ActionFeedbackMotion.tsx';
import { AttendanceView } from './components/AttendanceView.tsx';
import { AppReloadSplash, BrandLogoLoader } from './components/AppReloadSplash.tsx';
import { AuthScreen, type PostAuthIntent } from './components/AuthScreen.tsx';
import { BillingView } from './components/BillingView.tsx';
import { BrandMark } from './components/BrandMark.tsx';
import { ExpensesNotesView } from './components/ExpensesNotesView.tsx';
import { InsightsView } from './components/InsightsView.tsx';
import { MemberMobileApp } from './components/MemberMobileApp.tsx';
import { MembersView } from './components/MembersView.tsx';
import { MenuView } from './components/MenuView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { DirectQrDownloadGate, OfflineIndicator } from './components/PWAControls.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SubscriptionView } from './components/SubscriptionView.tsx';
import { SuperAdminConsole } from './components/SuperAdminConsole.tsx';
import { ApiError, apiFetch, formatINR, logoutSession, resolveApiUrl, setAuthToken } from './lib/api.ts';
import { setAnalyticsUserContext } from './lib/analytics.ts';
import { setClarityTag } from './lib/clarity.ts';
import { useLanguage } from './lib/i18n.tsx';
import { compressProfileImage } from './lib/image.ts';
import type {
  AdminNoteRecord,
  AnalyticsSummary,
  AttendanceRecord,
  DailyFoodRatingSummary,
  DietaryPreference,
  ExpenseRecord,
  ExtraCharge,
  FeedbackRecord,
  GuestMealRequest,
  IntegrationStatus,
  InventoryItem,
  InvoiceRecord,
  LeaveRequest,
  MealRsvpRecord,
  MealSchedule,
  MealType,
  MenuPollPublic,
  MessConfigPublic,
  MessNotice,
  PaymentRecord,
  PublicUser,
  RemovedMemberRecord,
  SeatStats,
  SubscriptionBillingCycle,
  SubscriptionPlanId,
  SupportTicket,
} from './types.ts';

type NavTab =
  | 'overview'
  | 'menu'
  | 'attendance'
  | 'members'
  | 'billing'
  | 'expenses'
  | 'insights'
  | 'subscription'
  | 'settings';

interface PaletteAction {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  run: () => void | Promise<void>;
}

export default function App() {
  const { t } = useLanguage();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [messConfig, setMessConfig] = useState<MessConfigPublic | null>(null);
  const [seatStats, setSeatStats] = useState<SeatStats | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showSplash, setShowSplash] = useState(true);
  const [restoringSession, setRestoringSession] = useState(true);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 950);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Persistent Light / Dark Theme
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('messmate_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('messmate_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Top bar popovers, command palette & collapsible sidebar preference
  const [globalSearch, setGlobalSearch] = useState('');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandIndex, setCommandIndex] = useState(0);
  const [commandStatus, setCommandStatus] = useState<string | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  const [showQuickStats, setShowQuickStats] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [sidebarHidden, setSidebarHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem('messmate_sidebar_hidden') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('messmate_sidebar_hidden', String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  // Operational datasets
  const [todayIST, setTodayIST] = useState('');
  const [currentTimeIST, setCurrentTimeIST] = useState('');
  const [currentShiftIST, setCurrentShiftIST] = useState<MealType>('LUNCH');
  const [todaySchedule, setTodaySchedule] = useState<MealSchedule | null>(null);
  const [upcomingMenus, setUpcomingMenus] = useState<MealSchedule[]>([]);
  const [rsvps, setRsvps] = useState<MealRsvpRecord[]>([]);
  const [members, setMembers] = useState<PublicUser[]>([]);
  const [removedMembers, setRemovedMembers] = useState<RemovedMemberRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [extras, setExtras] = useState<ExtraCharge[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [adminNotes, setAdminNotes] = useState<AdminNoteRecord[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([]);
  const [dailyFoodSummary, setDailyFoodSummary] = useState<DailyFoodRatingSummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [notices, setNotices] = useState<MessNotice[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [guestRequests, setGuestRequests] = useState<GuestMealRequest[]>([]);
  const [polls, setPolls] = useState<MenuPollPublic[]>([]);

  // Post-auth subscription preselection
  const [preselectedPlan, setPreselectedPlan] = useState<SubscriptionPlanId | null>(null);
  const [preselectedCycle, setPreselectedCycle] = useState<SubscriptionBillingCycle | null>(null);

  // Admin / Staff Profile & Password Modal
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profRoom, setProfRoom] = useState('');
  const [profDiet, setProfDiet] = useState<DietaryPreference>('VEG');
  const [profAvatarBase64, setProfAvatarBase64] = useState('');
  const [profClearAvatar, setProfClearAvatar] = useState(false);
  const [profSaving, setProfSaving] = useState(false);
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [profMsg, setProfMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadWorkspace = useCallback(
    async (currentUser: PublicUser, monthOverride?: string) => {
      setLoading(true);
      setLoadError('');
      try {
        const health = await apiFetch<IntegrationStatus & { ok: boolean }>('/api/health');
        setIntegrations(health);
        setTodayIST(health.todayIST);
        setCurrentTimeIST(health.currentTimeIST);
        setCurrentShiftIST(health.currentShiftIST);
        const monthToUse = monthOverride || selectedMonth || health.currentMonthIST;
        if (!selectedMonth) setSelectedMonth(health.currentMonthIST);

        const isAdminOrStaff = currentUser.role === 'ADMIN' || currentUser.role === 'STAFF';

        const [
          meRes,
          menuRes,
          rsvpRes,
          attRes,
          leaveRes,
          billRes,
          payRes,
          fbRes,
          noticeRes,
          ticketRes,
          guestRes,
          pollRes,
        ] = await Promise.all([
          apiFetch<{ user: PublicUser; messConfig: MessConfigPublic; seatStats: SeatStats }>('/api/auth/me'),
          apiFetch<{ todaySchedule: MealSchedule; upcoming: MealSchedule[] }>('/api/menus'),
          apiFetch<{ rsvps: MealRsvpRecord[]; currentTimeIST: string }>('/api/meals/rsvp'),
          apiFetch<{ records: AttendanceRecord[] }>(`/api/attendance?month=${monthToUse}`),
          apiFetch<{ leaves: LeaveRequest[] }>('/api/leaves'),
          apiFetch<{ invoices: InvoiceRecord[]; extras: ExtraCharge[] }>(
            `/api/billing/invoices?month=${monthToUse}`
          ),
          apiFetch<{ payments: PaymentRecord[] }>(`/api/payments?month=${monthToUse}`),
          apiFetch<{ feedback: FeedbackRecord[]; dailySummary?: DailyFoodRatingSummary }>('/api/feedback'),
          apiFetch<{ notices: MessNotice[] }>('/api/notices'),
          apiFetch<{ tickets: SupportTicket[] }>('/api/tickets'),
          apiFetch<{ guestRequests: GuestMealRequest[]; guestPlateRateInr: number }>('/api/meals/guest-requests'),
          apiFetch<{ polls: MenuPollPublic[] }>('/api/polls'),
        ]);

        setUser(meRes.user);
        setMessConfig(meRes.messConfig);
        setSeatStats(meRes.seatStats);
        setTodaySchedule(menuRes.todaySchedule);
        setUpcomingMenus(menuRes.upcoming);
        setRsvps(rsvpRes.rsvps);
        setCurrentTimeIST(rsvpRes.currentTimeIST || health.currentTimeIST);
        setAttendance(attRes.records);
        setLeaves(leaveRes.leaves);
        setInvoices(billRes.invoices);
        setExtras(billRes.extras);
        setPayments(payRes.payments);
        setFeedback(fbRes.feedback);
        setDailyFoodSummary(fbRes.dailySummary ?? null);
        setNotices(noticeRes.notices);
        setTickets(ticketRes.tickets);
        setGuestRequests(guestRes.guestRequests);
        setPolls(pollRes.polls);

        if (isAdminOrStaff) {
          const [memRes, expRes, anaRes, invRes, notesRes] = await Promise.all([
            apiFetch<{ members: PublicUser[]; removedMembers?: RemovedMemberRecord[]; seatStats: SeatStats }>('/api/members'),
            apiFetch<{ expenses: ExpenseRecord[] }>(`/api/expenses?month=${monthToUse}`),
            apiFetch<AnalyticsSummary>('/api/analytics/summary'),
            apiFetch<{ inventory: InventoryItem[] }>('/api/inventory'),
            apiFetch<{ notes: AdminNoteRecord[] }>('/api/admin-notes'),
          ]);
          setMembers(memRes.members);
          setRemovedMembers(memRes.removedMembers ?? []);
          setSeatStats(memRes.seatStats);
          setExpenses(expRes.expenses);
          setAnalytics(anaRes);
          setInventory(invRes.inventory);
          setAdminNotes(notesRes.notes);
        } else {
          setMembers([]);
          setRemovedMembers([]);
          setExpenses([]);
          setAdminNotes([]);
          setAnalytics(null);
          setInventory([]);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Could not load workspace data.');
      } finally {
        setLoading(false);
      }
    },
    [selectedMonth]
  );

  // Restore persisted user session across page refresh & PWA reopen (via HttpOnly cookie)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fetchMe = () => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 12000);
        return apiFetch<{ user: PublicUser; messConfig: MessConfigPublic; seatStats: SeatStats }>(
          '/api/auth/me',
          { signal: controller.signal }
        ).finally(() => window.clearTimeout(timer));
      };

      try {
        let me: { user: PublicUser; messConfig: MessConfigPublic; seatStats: SeatStats };
        try {
          me = await fetchMe();
        } catch (firstErr) {
          if (firstErr instanceof ApiError && (firstErr.status === 401 || firstErr.status === 403)) {
            throw firstErr;
          }
          await new Promise((r) => setTimeout(r, 700));
          if (cancelled) return;
          me = await fetchMe();
        }
        if (cancelled) return;
        setUser(me.user);
        if (me.user.role !== 'SUPER_ADMIN') {
          setMessConfig(me.messConfig);
          setSeatStats(me.seatStats);
          await loadWorkspace(me.user);
        }
      } catch {
        if (!cancelled) {
          setAuthToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setRestoringSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (user) {
      setClarityTag('role', user.role);
      if (user.messId) {
        setClarityTag('mess_id', user.messId);
      }
      setAnalyticsUserContext(user.role, user.messId);
    }
  }, [user]);

  useEffect(() => {
    if (user && selectedMonth && user.role !== 'SUPER_ADMIN') {
      void loadWorkspace(user, selectedMonth);
    }
  }, [selectedMonth]);

  // Global Ctrl+K / Cmd+K Command Palette Shortcut
  useEffect(() => {
    if (!user || user.role === 'MEMBER') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        setCommandStatus(null);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
        setShowQuickStats(false);
        setShowNotifications(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  useEffect(() => {
    if (commandOpen) {
      setCommandIndex(0);
      setTimeout(() => commandInputRef.current?.focus(), 30);
    }
  }, [commandOpen]);

  const handleAuthenticated = (authedUser: PublicUser, intent?: PostAuthIntent) => {
    setUser(authedUser);
    if (authedUser.role === 'SUPER_ADMIN') {
      setPreselectedPlan(null);
      setPreselectedCycle(null);
      setActiveTab('overview');
      return;
    }
    if (authedUser.role === 'ADMIN' && intent?.openTab === 'subscription') {
      setPreselectedPlan(intent.planId ?? null);
      setPreselectedCycle(intent.billingCycle ?? null);
      setActiveTab('subscription');
    } else {
      setPreselectedPlan(null);
      setPreselectedCycle(null);
      setActiveTab('overview');
    }
    void loadWorkspace(authedUser);
  };

  const handleSignOut = () => {
    void logoutSession();
    setAuthToken(null);
    setUser(null);
    setMessConfig(null);
    setSeatStats(null);
    setPreselectedPlan(null);
    setPreselectedCycle(null);
    setActiveTab('overview');
    setShowProfileModal(false);
    setCommandOpen(false);
  };

  const openProfileModal = () => {
    if (!user) return;
    setProfName(user.name);
    setProfPhone(user.phone || '');
    setProfRoom(user.roomOrHostel || '');
    setProfDiet(user.dietaryPreference || 'VEG');
    setProfAvatarBase64('');
    setProfClearAvatar(false);
    setCurPassword('');
    setNewPassword('');
    setProfMsg(null);
    setShowProfileModal(true);
  };

  const handleProfilePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressProfileImage(file);
      setProfAvatarBase64(compressed);
      setProfClearAvatar(false);
      setProfMsg(null);
    } catch (err) {
      setProfMsg({ type: 'err', text: err instanceof Error ? err.message : 'Invalid image file.' });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setProfSaving(true);
    setProfMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profName,
          phone: profPhone,
          roomOrHostel: profRoom,
          dietaryPreference: profDiet,
          avatarBase64: profAvatarBase64 || undefined,
          clearAvatar: profClearAvatar || undefined,
        }),
      });
      setProfAvatarBase64('');
      setProfClearAvatar(false);
      await loadWorkspace(user);
      setProfMsg({ type: 'ok', text: 'Profile updated successfully.' });
    } catch (err) {
      setProfMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update profile.' });
    } finally {
      setProfSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    setProfMsg(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: curPassword,
          newPassword,
        }),
      });
      setCurPassword('');
      setNewPassword('');
      setProfMsg({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setProfMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update password.' });
    } finally {
      setPwSaving(false);
    }
  };

  // Admin & Staff Workspace Navigation (Strictly Single-Mess)
  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = useMemo(
    () => [
      { id: 'overview', label: t('tab.overview'), icon: LayoutDashboard },
      { id: 'menu', label: t('tab.menu'), icon: Utensils },
      { id: 'attendance', label: t('tab.attendance'), icon: CalendarCheck },
      { id: 'members', label: t('tab.members'), icon: Users },
      { id: 'billing', label: t('tab.billing'), icon: Receipt },
      { id: 'expenses', label: t('tab.expenses', 'Expenses & Notes'), icon: NotebookPen },
      { id: 'insights', label: t('tab.insights'), icon: BarChart3 },
      ...(user?.role === 'ADMIN'
        ? [{ id: 'subscription' as const, label: t('tab.subscription'), icon: CreditCard }]
        : []),
      { id: 'settings' as const, label: t('tab.settings'), icon: Settings },
    ],
    [t, user?.role]
  );

  // Command Palette Items
  const paletteActions: PaletteAction[] = useMemo(() => {
    if (!user || user.role === 'MEMBER') return [];
    const cq = commandQuery.trim().toLowerCase();
    const list: PaletteAction[] = [];

    for (const item of navItems) {
      list.push({
        id: `nav-${item.id}`,
        title: `Go to ${item.label}`,
        subtitle: `Open ${item.label} workspace`,
        category: 'Navigation',
        run: () => {
          setActiveTab(item.id);
          setCommandOpen(false);
        },
      });
    }

    const lunchStatus = todaySchedule?.lunch.status ?? 'ON';
    const dinnerStatus = todaySchedule?.dinner.status ?? 'ON';

    list.push({
      id: 'act-theme',
      title: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
      subtitle: 'Toggle emerald light & slate dark appearance',
      category: 'Preferences',
      run: () => {
        toggleTheme();
        setCommandOpen(false);
      },
    });

    list.push({
      id: 'act-lunch-toggle',
      title: `Switch Today's Lunch ${lunchStatus === 'ON' ? 'OFF' : 'ON'}`,
      subtitle: `Currently ${lunchStatus} for ${todayIST || 'today'}`,
      category: 'Quick Action',
      run: async () => {
        const next = lunchStatus === 'ON' ? 'OFF' : 'ON';
        await apiFetch('/api/menus/today/toggle', {
          method: 'POST',
          body: JSON.stringify({
            mealType: 'LUNCH',
            status: next,
            note: next === 'OFF' ? 'Toggled via quick command' : '',
          }),
        });
        await loadWorkspace(user);
        setCommandStatus(`Today's Lunch switched ${next}.`);
      },
    });

    list.push({
      id: 'act-dinner-toggle',
      title: `Switch Today's Dinner ${dinnerStatus === 'ON' ? 'OFF' : 'ON'}`,
      subtitle: `Currently ${dinnerStatus} for ${todayIST || 'today'}`,
      category: 'Quick Action',
      run: async () => {
        const next = dinnerStatus === 'ON' ? 'OFF' : 'ON';
        await apiFetch('/api/menus/today/toggle', {
          method: 'POST',
          body: JSON.stringify({
            mealType: 'DINNER',
            status: next,
            note: next === 'OFF' ? 'Toggled via quick command' : '',
          }),
        });
        await loadWorkspace(user);
        setCommandStatus(`Today's Dinner switched ${next}.`);
      },
    });

    list.push({
      id: 'act-eod',
      title: 'Run End-of-Day Auto-Absent',
      subtitle: `Process unmarked active members for ${todayIST || 'today'}`,
      category: 'Quick Action',
      run: async () => {
        const res = await apiFetch<{ processedCount: number; skippedClosedDay: boolean; date: string }>(
          '/api/attendance/process-eod',
          { method: 'POST', body: JSON.stringify({ date: todayIST }) }
        );
        await loadWorkspace(user);
        setCommandStatus(
          res.skippedClosedDay
            ? `Skipped EOD for ${res.date} (closed day).`
            : `EOD processed ${res.processedCount} unmarked member(s) for ${res.date}.`
        );
      },
    });

    for (const m of members) {
      if (
        !cq ||
        m.name.toLowerCase().includes(cq) ||
        m.memberCode.toLowerCase().includes(cq) ||
        m.roomOrHostel.toLowerCase().includes(cq)
      ) {
        list.push({
          id: `mem-${m.id}`,
          title: `${m.name} (${m.memberCode})`,
          subtitle: `${m.role} · ${m.status} · ${m.roomOrHostel || m.email}`,
          category: 'Members',
          run: () => {
            setActiveTab('members');
            setCommandOpen(false);
          },
        });
      }
    }

    for (const tk of tickets) {
      if (!cq || tk.subject.toLowerCase().includes(cq) || (tk.memberName || '').toLowerCase().includes(cq)) {
        list.push({
          id: `tkt-${tk.id}`,
          title: `Ticket: ${tk.subject}`,
          subtitle: `${tk.status} · ${tk.memberName || 'Member'}`,
          category: 'Support Tickets',
          run: () => {
            setActiveTab('insights');
            setCommandOpen(false);
          },
        });
      }
    }

    if (!cq) return list.slice(0, 12);
    return list
      .filter(
        (item) =>
          item.title.toLowerCase().includes(cq) ||
          item.subtitle.toLowerCase().includes(cq) ||
          item.category.toLowerCase().includes(cq)
      )
      .slice(0, 14);
  }, [commandQuery, loadWorkspace, members, navItems, theme, tickets, todayIST, todaySchedule, toggleTheme, user]);

  if (!user) {
    if (restoringSession) {
      return (
        <>
          <BrandLogoLoader label="Restoring Annix session..." />
          <AppReloadSplash visible={showSplash} />
        </>
      );
    }
    return (
      <>
        <AuthScreen onAuthenticated={handleAuthenticated} />
        <DirectQrDownloadGate />
        <OfflineIndicator />
        <AppReloadSplash visible={showSplash} />
      </>
    );
  }

  // Website Owner (Super Admin) Multi-Mess Platform Console (Strictly Isolated from Member Data)
  if (user.role === 'SUPER_ADMIN') {
    return (
      <>
        <SuperAdminConsole
          user={user}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSignOut={handleSignOut}
          onUserUpdated={(updated) => setUser(updated)}
        />
        <DirectQrDownloadGate />
        <OfflineIndicator />
        <AppReloadSplash visible={showSplash} />
      </>
    );
  }

  // Dedicated Member Mobile Application Experience
  if (user.role === 'MEMBER') {
    if (!messConfig || !integrations) {
      return (
        <>
          <BrandLogoLoader label="Opening Annix Member App..." />
          <AppReloadSplash visible={showSplash} />
        </>
      );
    }

    return (
      <>
        <MemberMobileApp
          user={user}
          messConfig={messConfig}
          todayIST={todayIST}
          currentTimeIST={currentTimeIST}
          currentShiftIST={currentShiftIST}
          currentMonthIST={integrations.currentMonthIST}
          selectedMonth={selectedMonth || integrations.currentMonthIST}
          onMonthChange={setSelectedMonth}
          todaySchedule={todaySchedule}
          upcomingMenus={upcomingMenus}
          rsvps={rsvps}
          attendance={attendance}
          leaves={leaves}
          guestRequests={guestRequests}
          invoices={invoices}
          payments={payments}
          feedback={feedback}
          dailyFoodSummary={dailyFoodSummary}
          notices={notices}
          tickets={tickets}
          polls={polls}
          razorpayConfigured={integrations.razorpay}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRefresh={() => loadWorkspace(user)}
          onSignOut={handleSignOut}
        />
        <DirectQrDownloadGate />
        <OfflineIndicator />
        <AppReloadSplash visible={showSplash} />
      </>
    );
  }

  const mobileBottomTabs = navItems.slice(0, 5);

  const pendingProofs = payments.filter((p) => p.status === 'PENDING_VERIFICATION');
  const pendingLeaves = leaves.filter((l) => l.status === 'PENDING');
  const pendingGuests = guestRequests.filter((g) => g.status === 'PENDING');
  const lowStockItems = inventory.filter((i) => i.quantity <= i.minThreshold);
  const openTickets = tickets.filter((t) => t.status !== 'RESOLVED');
  const alertCount =
    pendingProofs.length + pendingLeaves.length + pendingGuests.length + lowStockItems.length + openTickets.length;

  const q = globalSearch.trim().toLowerCase();
  const matchedMembers = q
    ? members
        .filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.memberCode.toLowerCase().includes(q) ||
            m.roomOrHostel.toLowerCase().includes(q)
        )
        .slice(0, 4)
    : [];
  const matchedTickets = q
    ? tickets.filter((t) => t.subject.toLowerCase().includes(q)).slice(0, 3)
    : [];

  const seatPct = seatStats
    ? seatStats.subscriptionPlanId === 'FREE'
      ? Math.min(100, Math.round((seatStats.activeCount / Math.max(1, seatStats.freeSeatLimit)) * 100))
      : 100
    : 0;

  const activeNavItem = navItems.find((item) => item.id === activeTab);
  const sq = sidebarQuery.trim().toLowerCase();
  const sidebarGroups: Array<{ label: string; items: typeof navItems }> = [
    {
      label: 'Overview',
      items: navItems.filter((i) => i.id === 'overview'),
    },
    {
      label: 'Operations',
      items: navItems.filter((i) => i.id === 'menu' || i.id === 'attendance' || i.id === 'members'),
    },
    {
      label: 'Finance & Platform',
      items: navItems.filter(
        (i) => i.id === 'billing' || i.id === 'expenses' || i.id === 'insights' || i.id === 'subscription' || i.id === 'settings'
      ),
    },
  ]
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => !sq || item.label.toLowerCase().includes(sq)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div
      style={isDesktopViewport ? { zoom: 0.8 } : undefined}
      className={`${
        isDesktopViewport ? 'lg:h-[125dvh]' : 'lg:h-dvh'
      } min-h-screen lg:overflow-hidden bg-[#F7FAF8] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex transition-colors duration-200`}
    >
      {/* Fixed-Size Desktop Sidebar */}
      {!sidebarHidden && (
        <aside className="hidden lg:flex lg:w-64 shrink-0 lg:h-full lg:flex-col border-r border-emerald-950/10 dark:border-slate-800 bg-white dark:bg-slate-900 z-30">
          <div className="h-14 px-5 flex items-center justify-between border-b border-emerald-950/10 dark:border-slate-800 shrink-0">
            <BrandMark size="md" variant={theme === 'dark' ? 'inverted' : 'default'} />
            <button
              type="button"
              onClick={toggleSidebar}
              className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              title="Hide sidebar"
              aria-label="Hide sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          <div className="px-4 py-3 border-b border-emerald-950/10 dark:border-slate-800 space-y-2.5 shrink-0">
            <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50/70 dark:bg-slate-800/80 border border-emerald-900/10 dark:border-slate-700 px-3 py-2">
              <div className="h-8 w-8 rounded-lg bg-[#1B5E3A] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {(messConfig?.name || 'M').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1B5E3A] dark:text-emerald-300 truncate">
                  {messConfig?.name || 'Annix'}
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {user.role} Console
                </p>
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={sidebarQuery}
                onChange={(e) => setSidebarQuery(e.target.value)}
                placeholder="Search menu..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7FAF8] dark:bg-slate-800/70 pl-8 pr-7 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1B5E3A] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
              {sidebarQuery && (
                <button
                  type="button"
                  onClick={() => setSidebarQuery('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Clear menu search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <nav className="flex-1 min-h-0 px-3 py-3 overflow-y-auto mm-thin-scroll space-y-4">
            {sidebarGroups.length === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-400 dark:text-slate-500">No menu sections match.</p>
            ) : (
              sidebarGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {group.label}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1B5E3A] text-white font-semibold shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-[#F1F8F4] dark:hover:bg-slate-800 hover:text-[#1B5E3A] dark:hover:text-emerald-300'
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </nav>

          <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
            {seatStats && (
              <div className="rounded-xl bg-[#F4FAF6] dark:bg-slate-800/80 border border-emerald-900/10 dark:border-slate-700 p-3 text-xs space-y-2">
                <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                  <span className="font-semibold">Active Seats</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {seatStats.activeCount}
                    {seatStats.subscriptionPlanId === 'FREE' ? ` / ${seatStats.freeSeatLimit}` : ' · Unlimited'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      seatStats.atLimit ? 'bg-rose-600' : seatStats.nearLimit ? 'bg-[#F96E2A]' : 'bg-[#1B5E3A]'
                    }`}
                    style={{ width: `${seatPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Plan:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {seatStats.subscriptionPlanId === 'ENTERPRISE'
                        ? 'Campus'
                        : seatStats.subscriptionPlanId === 'PRO'
                          ? 'Pro'
                          : 'Free'}
                    </strong>
                  </span>
                </div>
                {user.role === 'ADMIN' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('subscription')}
                    className="w-full min-h-[32px] rounded-lg bg-[#1B5E3A] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#14472B] transition-colors cursor-pointer"
                  >
                    {seatStats.subscriptionPlanId === 'FREE' ? 'Upgrade Plan' : 'Manage Plan & GST'}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={openProfileModal}
                className="min-w-0 flex-1 flex items-center gap-2.5 text-left rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Edit Profile & Password"
              >
                {user.avatarUrl ? (
                  <img
                    src={resolveApiUrl(user.avatarUrl)}
                    alt={user.name}
                    className="h-8 w-8 rounded-full object-cover border border-emerald-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <span className="h-8 w-8 rounded-full bg-[#1B5E3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.role} · Edit</p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
            <p className="text-center text-[10px] font-medium text-slate-400 dark:text-slate-500">
              Handcrafted by Rohit Koli
            </p>
          </div>
        </aside>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-hidden">
        {/* Top Workspace Header */}
        <header className="shrink-0 sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pt-safe">
          <div className="h-12 lg:h-14 px-3.5 lg:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1 max-w-2xl">
              {/* Desktop Sidebar Show/Hide Toggle */}
              <button
                type="button"
                onClick={toggleSidebar}
                className="hidden lg:inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer shrink-0"
                title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
                aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
              >
                {sidebarHidden ? (
                  <>
                    <PanelLeftOpen className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                    <span>Menu</span>
                  </>
                ) : (
                  <PanelLeftClose className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                )}
              </button>

              <span className={`${sidebarHidden ? 'inline-flex' : 'lg:hidden'} shrink-0`}>
                <BrandMark size="sm" variant={theme === 'dark' ? 'inverted' : 'default'} />
              </span>

              <div className="hidden lg:block min-w-0 pr-2 border-r border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                  <span className="text-slate-400 dark:text-slate-500">Dashboard</span>
                  <span className="text-slate-300 dark:text-slate-600">&rsaquo;</span>
                  <span className="text-[#1B5E3A] dark:text-emerald-400 font-bold">{activeNavItem?.label || 'Overview'}</span>
                </p>
                <p className="font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate tabular-nums">
                  {todayIST || 'Today'} · {currentTimeIST || 'Live'} IST
                </p>
              </div>

              {/* Global Search + Ctrl+K Command Palette Trigger */}
              <div className="relative hidden sm:block flex-1 max-w-sm">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                      e.preventDefault();
                      setCommandOpen(true);
                    }
                  }}
                  placeholder="Search members, Pass ID, tickets..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-16 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="absolute right-2 top-1.5 rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-300 hover:text-[#1B5E3A] cursor-pointer"
                  title="Open Command Palette (Ctrl + K)"
                >
                  Ctrl + K
                </button>
                {q && (matchedMembers.length > 0 || matchedTickets.length > 0) && (
                  <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2 z-50 space-y-1 text-xs">
                    {matchedMembers.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          setActiveTab('members');
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-medium text-slate-900 dark:text-white">{m.name}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {m.memberCode} · {m.roomOrHostel || m.role}
                        </span>
                      </button>
                    ))}
                    {matchedTickets.map((tk) => (
                      <button
                        key={tk.id}
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          setActiveTab('insights');
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-medium text-slate-900 dark:text-white truncate">Ticket: {tk.subject}</span>
                        <span className="font-mono text-amber-700 dark:text-amber-400">{tk.status}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 relative">
              {/* Quick Stats Popover Trigger */}
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickStats(!showQuickStats);
                    setShowNotifications(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <TrendingUp className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />
                  Quick stats
                </button>

                {showQuickStats && analytics && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-4 z-50 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                      <span className="font-bold text-slate-900 dark:text-white">Live Mess Snapshot</span>
                      <span className="font-mono text-slate-400">{currentTimeIST} IST</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Meals Served Today</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {analytics.todayMealsServed}/{analytics.todayMealsCapacity}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Currently Dining</span>
                      <span className="font-mono font-semibold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
                        L {analytics.currentlyDiningLunch} · D {analytics.currentlyDiningDinner}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Tiffin / Parcels Today</span>
                      <span className="font-mono font-semibold text-[#F96E2A] tabular-nums">
                        L {analytics.todayLunchParcels} · D {analytics.todayDinnerParcels} ({analytics.todayPendingParcels} pending)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Monthly Collected</span>
                      <span className="font-mono font-semibold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
                        {formatINR(invoices.reduce((s, i) => s + i.paidTotal, 0))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Outstanding Dues</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatINR(invoices.reduce((s, i) => s + i.netPayable, 0))}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Command Palette Mobile/Compact Button */}
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="sm:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                aria-label="Open Command Palette"
              >
                <Command className="h-4 w-4" />
              </button>

              {/* Real Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(!showNotifications);
                    setShowQuickStats(false);
                  }}
                  className="relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="Action notifications"
                >
                  <Bell className="h-4 w-4" />
                  {alertCount > 0 && (
                    <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[#F96E2A] text-[10px] font-mono font-bold text-white flex items-center justify-center">
                      {alertCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-4 z-50 space-y-2.5 text-xs">
                    <p className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                      Operational Action Queue ({alertCount})
                    </p>
                    {alertCount === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400 py-2">All queues are clear.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {pendingProofs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              setActiveTab('billing');
                            }}
                            className="w-full text-left rounded-lg bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-amber-900 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                          >
                            {pendingProofs.length} pending UTR payment proof(s)
                          </button>
                        )}
                        {pendingLeaves.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              setActiveTab('attendance');
                            }}
                            className="w-full text-left rounded-lg bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-800 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                          >
                            {pendingLeaves.length} pending member leave request(s)
                          </button>
                        )}
                        {pendingGuests.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              setActiveTab('attendance');
                            }}
                            className="w-full text-left rounded-lg bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 cursor-pointer"
                          >
                            {pendingGuests.length} pending guest meal plate request(s)
                          </button>
                        )}
                        {lowStockItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              setActiveTab('insights');
                            }}
                            className="w-full text-left rounded-lg bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-rose-900 dark:text-rose-200 hover:bg-rose-100 cursor-pointer"
                          >
                            {lowStockItems.length} low pantry stock alert(s)
                          </button>
                        )}
                        {openTickets.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              setActiveTab('insights');
                            }}
                            className="w-full text-left rounded-lg bg-teal-50 dark:bg-teal-950/50 px-3 py-2 text-teal-900 dark:text-teal-200 hover:bg-teal-100 cursor-pointer"
                          >
                            {openTickets.length} open member support ticket(s)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={openProfileModal}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                aria-label="Edit Profile"
              >
                {user.avatarUrl ? (
                  <img
                    src={resolveApiUrl(user.avatarUrl)}
                    alt={user.name}
                    className="h-6 w-6 rounded-full object-cover border border-emerald-200 dark:border-slate-600"
                  />
                ) : (
                  <span className="h-6 w-6 rounded-full bg-[#1B5E3A] text-white text-[11px] font-bold flex items-center justify-center">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden md:inline truncate max-w-[110px]">{user.name}</span>
              </button>

              {activeTab !== 'settings' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="Settings"
                  title="Settings (Language, Theme, Get App & Mess Rules)"
                >
                  <Settings className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className={`${sidebarHidden ? 'inline-flex' : 'lg:hidden'} min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer`}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Horizontal Quick-Nav Strip when Desktop Sidebar is Hidden */}
          {sidebarHidden && (
            <nav
              aria-label="Compact Workspace Navigation"
              className="hidden lg:flex items-center gap-1 border-t border-slate-100 dark:border-slate-800 px-8 py-2 bg-[#F7FAF8]/90 dark:bg-slate-900/90 overflow-x-auto"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1B5E3A] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-[#1B5E3A] dark:hover:text-emerald-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}
          {loading && <div className="h-0.5 w-full mm-top-loader" aria-hidden="true" />}
        </header>

        {/* Independently Scrollable Main Viewport */}
        <main className="flex-1 min-h-0 lg:overflow-y-auto mm-thin-scroll px-3.5 py-4 lg:px-6 lg:py-5 w-full pb-20 lg:pb-8">
          <div className="max-w-[1440px] w-full mx-auto">

          {loadError && (
            <div className="mb-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
              {loadError}
            </div>
          )}

          {loading && !messConfig ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-36 sm:h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
                ))}
              </div>
              <div className="h-56 sm:h-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
            </div>
          ) : messConfig && seatStats && integrations ? (
            <div key={activeTab} className="mm-page-transition">
              {activeTab === 'overview' && (
                <OverviewView
                  user={user}
                  messConfig={messConfig}
                  seatStats={seatStats}
                  todayIST={todayIST}
                  currentTimeIST={currentTimeIST}
                  currentShiftIST={currentShiftIST}
                  todaySchedule={todaySchedule}
                  analytics={analytics}
                  attendance={attendance}
                  invoices={invoices}
                  payments={payments}
                  leaves={leaves}
                  inventory={inventory}
                  tickets={tickets}
                  expenses={expenses}
                  adminNotes={adminNotes}
                  dailyFoodSummary={dailyFoodSummary}
                  onRefresh={() => loadWorkspace(user)}
                  onNavigate={(tab) => setActiveTab(tab as NavTab)}
                />
              )}

              {activeTab === 'menu' && (
                <MenuView
                  user={user}
                  messConfig={messConfig}
                  seatStats={seatStats}
                  todayIST={todayIST}
                  upcomingMenus={upcomingMenus}
                  feedback={feedback}
                  dailyFoodSummary={dailyFoodSummary}
                  polls={polls}
                  analytics={analytics}
                  invoices={invoices}
                  geminiConfigured={integrations.gemini}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}

              {activeTab === 'attendance' && (
                <AttendanceView
                  user={user}
                  messConfig={messConfig}
                  todayIST={todayIST}
                  currentShiftIST={currentShiftIST}
                  selectedMonth={selectedMonth || integrations.currentMonthIST}
                  todaySchedule={todaySchedule}
                  members={members}
                  attendance={attendance}
                  leaves={leaves}
                  guestRequests={guestRequests}
                  rsvps={rsvps}
                  invoices={invoices}
                  extras={extras}
                  payments={payments}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}

              {activeTab === 'members' && (
                <MembersView
                  user={user}
                  messConfig={messConfig}
                  seatStats={seatStats}
                  members={members}
                  removedMembers={removedMembers}
                  onRefresh={() => loadWorkspace(user)}
                  onNavigateSubscription={() => setActiveTab('subscription')}
                />
              )}

              {activeTab === 'billing' && (
                <BillingView
                  user={user}
                  messConfig={messConfig}
                  currentMonthIST={integrations.currentMonthIST}
                  selectedMonth={selectedMonth || integrations.currentMonthIST}
                  onMonthChange={setSelectedMonth}
                  members={members}
                  attendance={attendance}
                  invoices={invoices}
                  extras={extras}
                  payments={payments}
                  razorpayConfigured={integrations.razorpay}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}

              {activeTab === 'expenses' && (
                <ExpensesNotesView
                  user={user}
                  messConfig={messConfig}
                  todayIST={todayIST}
                  selectedMonth={selectedMonth || integrations.currentMonthIST}
                  onMonthChange={setSelectedMonth}
                  expenses={expenses}
                  adminNotes={adminNotes}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}

              {activeTab === 'subscription' && user.role === 'ADMIN' && (
                <SubscriptionView
                  messConfig={messConfig}
                  seatStats={seatStats}
                  preselectedPlan={preselectedPlan}
                  preselectedCycle={preselectedCycle}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}

              {activeTab === 'insights' && (
                <InsightsView
                  user={user}
                  messConfig={messConfig}
                  todayIST={todayIST}
                  selectedMonth={selectedMonth || integrations.currentMonthIST}
                  onMonthChange={setSelectedMonth}
                  analytics={analytics}
                  expenses={expenses}
                  inventory={inventory}
                  notices={notices}
                  tickets={tickets}
                  polls={polls}
                  feedback={feedback}
                  dailyFoodSummary={dailyFoodSummary}
                  geminiConfigured={integrations.gemini}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  user={user}
                  messConfig={messConfig}
                  integrations={integrations}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  onRefresh={() => loadWorkspace(user)}
                />
              )}
            </div>
          ) : null}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe no-print"
      >
        <div
          className="grid h-14 items-center"
          style={{ gridTemplateColumns: `repeat(${mobileBottomTabs.length}, minmax(0, 1fr))` }}
        >
          {mobileBottomTabs.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const mobileLabel =
              item.id === 'overview'
                ? 'Home'
                : item.id === 'menu'
                  ? 'Menu'
                  : item.id === 'attendance'
                    ? 'Attendance'
                    : item.id === 'members'
                      ? 'Members'
                      : item.id === 'billing'
                        ? 'Billing'
                        : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[44px] px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium tracking-tight transition-colors cursor-pointer ${
                  active ? 'text-[#1B5E3A] dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-7 rounded-full bg-[#1B5E3A] dark:bg-emerald-400"
                  />
                )}
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="leading-none whitespace-nowrap">{mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Ctrl+K Interactive Command Palette Modal */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-16 sm:pt-24 backdrop-blur-sm"
          onClick={() => setCommandOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <Search className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
              <input
                ref={commandInputRef}
                type="text"
                value={commandQuery}
                onChange={(e) => {
                  setCommandQuery(e.target.value);
                  setCommandIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCommandIndex((i) => Math.min(Math.max(0, paletteActions.length - 1), i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCommandIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && paletteActions[commandIndex]) {
                    e.preventDefault();
                    void paletteActions[commandIndex].run();
                  }
                }}
                placeholder="Jump to module, toggle Lunch/Dinner, search member or ticket..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                ESC
              </button>
            </div>

            {commandStatus && (
              <div className="border-b border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-2 text-xs font-medium text-[#1B5E3A] dark:text-emerald-300 flex items-center gap-2">
                <Command className="h-3.5 w-3.5 shrink-0" />
                <span>{commandStatus}</span>
              </div>
            )}

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {paletteActions.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No matching commands, members, or tickets.
                </p>
              ) : (
                paletteActions.map((act, idx) => {
                  const selected = idx === commandIndex;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onMouseEnter={() => setCommandIndex(idx)}
                      onClick={() => void act.run()}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#1B5E3A] text-white'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{act.title}</p>
                        <p
                          className={`text-[11px] truncate ${
                            selected ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {act.subtitle}
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-mono shrink-0 ${
                          selected
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {act.category}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-2 flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3 w-3" /> ↑↓ to navigate · Enter to execute
              </span>
              <span className="font-mono">{currentTimeIST} IST</span>
            </div>
          </div>
        </div>
      )}

      {/* Admin & Staff Profile + Password Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5 my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Your Profile &amp; Security</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {user.email} · {user.role} · Pass ID {user.memberCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close profile modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {profMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  profMsg.type === 'ok'
                    ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                    : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
                }`}
              >
                {profMsg.text}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Profile Image Upload / Import */}
              <div className="flex items-center gap-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F6F1]/70 dark:bg-slate-800/70 p-3.5">
                {profAvatarBase64 || (!profClearAvatar && user.avatarUrl) ? (
                  <img
                    src={profAvatarBase64 || resolveApiUrl(user.avatarUrl || '')}
                    alt={user.name}
                    className="h-16 w-16 rounded-full object-cover border-2 border-[#1B5E3A] bg-white shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-full bg-[#1B5E3A] text-white font-display font-bold text-xl flex items-center justify-center shrink-0">
                    {user.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">Profile Photo</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3 py-1.5 font-semibold text-white hover:bg-[#14472B] cursor-pointer">
                      <Camera className="h-3.5 w-3.5" />
                      Import Photo
                      <input type="file" accept="image/*" onChange={handleProfilePhotoSelect} className="hidden" />
                    </label>
                    {(profAvatarBase64 || (!profClearAvatar && user.avatarUrl)) && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfAvatarBase64('');
                          setProfClearAvatar(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    PNG, JPEG, or WebP · Automatically cropped &amp; optimized
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Phone</label>
                  <input
                    type="text"
                    value={profPhone}
                    onChange={(e) => setProfPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Desk / Block</label>
                  <input
                    type="text"
                    value={profRoom}
                    onChange={(e) => setProfRoom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dietary Preference
                  </label>
                  <select
                    value={profDiet}
                    onChange={(e) => setProfDiet(e.target.value as DietaryPreference)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="VEG">Vegetarian</option>
                    <option value="NON_VEG">Non-Veg</option>
                    <option value="JAIN">Jain</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={profSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {profSaving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>

            <form onSubmit={handleChangePassword} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <KeyRound className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />
                Change Account Password
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  value={curPassword}
                  onChange={(e) => setCurPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={pwSaving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
              >
                {pwSaving ? 'Updating...' : 'Update Password'}
              </button>
            </form>

            <LoggedInDevicesPanel compact onCurrentDeviceRevoked={handleSignOut} />
          </div>
        </div>
      )}

      <DirectQrDownloadGate />
      <OfflineIndicator />
      <AppReloadSplash visible={showSplash} />
    </div>
  );
}

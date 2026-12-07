import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  MessageSquare,
  Moon,
  Plus,
  Star,
  Sun,
  ToggleRight,
  Trash2,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import thaliImg from '../assets/images/indian_mess_thali_1795883482412.jpg';
import { apiFetch, formatINR, formatShortDate } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import type {
  AnalyticsSummary,
  DailyFoodRatingSummary,
  FeedbackRecord,
  FoodQualityTag,
  InvoiceRecord,
  MealSchedule,
  MealStatus,
  MealType,
  MenuPollPublic,
  MessConfigPublic,
  PublicUser,
  SeatStats,
} from '../types.ts';

interface MenuViewProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  seatStats?: SeatStats;
  todayIST: string;
  upcomingMenus: MealSchedule[];
  feedback: FeedbackRecord[];
  dailyFoodSummary?: DailyFoodRatingSummary | null;
  polls?: MenuPollPublic[];
  analytics?: AnalyticsSummary | null;
  invoices?: InvoiceRecord[];
  geminiConfigured: boolean;
  onRefresh: () => Promise<void>;
}

const FOOD_QUALITY_TAGS: Array<{ id: FoodQualityTag; label: string }> = [
  { id: 'TASTE', label: 'Great Taste' },
  { id: 'HYGIENE', label: 'Clean & Hygienic' },
  { id: 'PORTION', label: 'Good Portion' },
  { id: 'TEMPERATURE', label: 'Served Hot' },
  { id: 'FRESHNESS', label: 'Fresh Prep' },
  { id: 'SPICE_BALANCE', label: 'Balanced Spice' },
];

interface AiMenuPlanDay {
  date: string;
  dayName: string;
  lunchItems: string[];
  dinnerItems: string[];
  jainAndVegNote: string;
  nutritionTag: string;
}

interface AiMenuPlanResponse {
  balanceSummary: string;
  dietaryGuidance: string;
  plan: AiMenuPlanDay[];
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

const AVATAR_TONES = [
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
];

export const MenuView: React.FC<MenuViewProps> = ({
  user,
  messConfig,
  seatStats,
  todayIST,
  upcomingMenus,
  feedback,
  dailyFoodSummary = null,
  polls = [],
  analytics = null,
  invoices = [],
  geminiConfigured,
  onRefresh,
}) => {
  const isAdminOrStaff = user.role === 'ADMIN' || user.role === 'STAFF';
  const [selectedDate, setSelectedDate] = useState(todayIST);
  const [schedule, setSchedule] = useState<MealSchedule | null>(null);
  const [lunchStatus, setLunchStatus] = useState<MealStatus>('ON');
  const [lunchItemsText, setLunchItemsText] = useState('');
  const [lunchNote, setLunchNote] = useState('');
  const [dinnerStatus, setDinnerStatus] = useState<MealStatus>('ON');
  const [dinnerItemsText, setDinnerItemsText] = useState('');
  const [dinnerNote, setDinnerNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [showAllFeedbackModal, setShowAllFeedbackModal] = useState(false);

  const [aiDays, setAiDays] = useState(3);
  const [aiFocus, setAiFocus] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPlan, setAiPlan] = useState<AiMenuPlanResponse | null>(null);
  const [aiError, setAiError] = useState('');

  const [fbMeal, setFbMeal] = useState<MealType>('LUNCH');
  const [fbRating, setFbRating] = useState(5);
  const [fbTaste, setFbTaste] = useState(0);
  const [fbHygiene, setFbHygiene] = useState(0);
  const [fbQuantity, setFbQuantity] = useState(0);
  const [fbTags, setFbTags] = useState<FoodQualityTag[]>([]);
  const [fbComment, setFbComment] = useState('');
  const [fbSubmitting, setFbSubmitting] = useState(false);

  const [dailyRatingSummary, setDailyRatingSummary] = useState<DailyFoodRatingSummary | null>(dailyFoodSummary);
  const [dailyRatingLoading, setDailyRatingLoading] = useState(false);
  const [dailyRatingError, setDailyRatingError] = useState('');

  // Special Menu Polls state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollMealType, setPollMealType] = useState<MealType>('DINNER');
  const [pollTargetDate, setPollTargetDate] = useState(() => shiftDateStr(todayIST, 1));
  const [pollOptions, setPollOptions] = useState<string[]>(['', '', '']);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [pollBusyId, setPollBusyId] = useState<string | null>(null);

  const editorRef = useRef<HTMLFormElement | null>(null);
  const lunchTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pollSectionRef = useRef<HTMLElement | null>(null);
  const pollQuestionRef = useRef<HTMLInputElement | null>(null);

  const loadDateSchedule = async (dateStr: string) => {
    try {
      const res = await apiFetch<{ schedule: MealSchedule }>(`/api/menus?date=${dateStr}`);
      setSchedule(res.schedule);
      setLunchStatus(res.schedule.lunch.status);
      setLunchItemsText(res.schedule.lunch.items.join(', '));
      setLunchNote(res.schedule.lunch.note);
      setDinnerStatus(res.schedule.dinner.status);
      setDinnerItemsText(res.schedule.dinner.items.join(', '));
      setDinnerNote(res.schedule.dinner.note);
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load menu.' });
    }
  };

  useEffect(() => {
    void loadDateSchedule(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    if (selectedDate === todayIST && dailyFoodSummary) {
      setDailyRatingSummary(dailyFoodSummary);
    }
  }, [dailyFoodSummary, selectedDate, todayIST]);

  useEffect(() => {
    let active = true;
    setDailyRatingLoading(true);
    setDailyRatingError('');
    void apiFetch<{ dailySummary: DailyFoodRatingSummary }>(`/api/feedback/daily?date=${selectedDate}`)
      .then((res) => {
        if (active) setDailyRatingSummary(res.dailySummary);
      })
      .catch((err) => {
        if (active) setDailyRatingError(err instanceof Error ? err.message : 'Unable to load daily ratings.');
      })
      .finally(() => {
        if (active) setDailyRatingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate, feedback.length]);

  const parseItems = (raw: string) =>
    raw
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const persistMenuState = async (
    nextLunchStatus: MealStatus,
    nextDinnerStatus: MealStatus,
    successNote?: string
  ) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/menus/${selectedDate}`, {
        method: 'PUT',
        body: JSON.stringify({
          lunch: { status: nextLunchStatus, items: parseItems(lunchItemsText), note: lunchNote },
          dinner: { status: nextDinnerStatus, items: parseItems(dinnerItemsText), note: dinnerNote },
        }),
      });
      await onRefresh();
      await loadDateSchedule(selectedDate);
      setStatusMsg({
        type: 'ok',
        text: successNote || `Menu and meal statuses saved for ${formatShortDate(selectedDate)}.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not save menu.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistMenuState(lunchStatus, dinnerStatus);
  };

  const handleQuickToggleStatus = async (meal: MealType, next: MealStatus) => {
    if (!isAdminOrStaff) return;
    if (meal === 'LUNCH') {
      setLunchStatus(next);
      await persistMenuState(next, dinnerStatus, `Lunch switched ${next} for ${formatShortDate(selectedDate)}.`);
    } else {
      setDinnerStatus(next);
      await persistMenuState(lunchStatus, next, `Dinner switched ${next} for ${formatShortDate(selectedDate)}.`);
    }
  };

  const handleGenerateAiMenu = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await apiFetch<AiMenuPlanResponse>('/api/ai/menu-planner', {
        method: 'POST',
        body: JSON.stringify({ days: aiDays, focusNote: aiFocus }),
      });
      setAiPlan(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI menu planner failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiDay = async (day: AiMenuPlanDay) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/menus/${day.date}`, {
        method: 'PUT',
        body: JSON.stringify({
          lunch: { status: 'ON', items: day.lunchItems, note: '' },
          dinner: { status: 'ON', items: day.dinnerItems, note: day.jainAndVegNote },
        }),
      });
      await onRefresh();
      if (day.date === selectedDate) {
        await loadDateSchedule(selectedDate);
      }
      setStatusMsg({ type: 'ok', text: `Applied AI menu for ${formatShortDate(day.date)}.` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to apply AI menu.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ updated?: boolean; dailySummary: DailyFoodRatingSummary }>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          date: selectedDate,
          mealType: fbMeal,
          rating: fbRating,
          tasteRating: fbTaste > 0 ? fbTaste : undefined,
          hygieneRating: fbHygiene > 0 ? fbHygiene : undefined,
          quantityRating: fbQuantity > 0 ? fbQuantity : undefined,
          tags: fbTags.length > 0 ? fbTags : undefined,
          comment: fbComment.trim().slice(0, 400),
        }),
      });
      setFbComment('');
      setFbTaste(0);
      setFbHygiene(0);
      setFbQuantity(0);
      setFbTags([]);
      setDailyRatingSummary(res.dailySummary);
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: res.updated ? 'Meal rating updated. Thank you!' : 'Meal rating submitted. Thank you!',
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit rating.' });
    } finally {
      setFbSubmitting(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleaned.length < 2) {
      setStatusMsg({ type: 'err', text: 'Enter a poll question and at least 2 dish options.' });
      return;
    }
    setCreatingPoll(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/polls', {
        method: 'POST',
        body: JSON.stringify({
          question: pollQuestion.trim(),
          mealType: pollMealType,
          targetDate: pollTargetDate,
          options: cleaned.slice(0, 5),
        }),
      });
      setPollQuestion('');
      setPollOptions(['', '']);
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Special Menu Poll published to all members!' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not create poll.' });
    } finally {
      setCreatingPoll(false);
    }
  };

  const handleVotePoll = async (pollId: string, optionId: string) => {
    setPollBusyId(pollId);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Vote failed.' });
    } finally {
      setPollBusyId(null);
    }
  };

  const handleTogglePollStatus = async (poll: MenuPollPublic) => {
    setPollBusyId(poll.id);
    setStatusMsg(null);
    try {
      const next = poll.status === 'OPEN' ? 'CLOSED' : 'OPEN';
      await apiFetch(`/api/polls/${poll.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: `Poll marked ${next}.` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update poll.' });
    } finally {
      setPollBusyId(null);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    setPollBusyId(pollId);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/polls/${pollId}`, { method: 'DELETE' });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Menu poll removed.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete poll.' });
    } finally {
      setPollBusyId(null);
    }
  };

  const handleDownloadMenuReport = async () => {
    if (messConfig.subscriptionPlanId === 'FREE') {
      setStatusMsg({
        type: 'err',
        text: 'Formatted Excel (.xlsx) menu & rating exports require Annix Pro (₹99/mo) or Campus Scale (₹299/mo).',
      });
      return;
    }
    await exportProfessionalExcel({
      filename: `annix_menu_report_${selectedDate}.xlsx`,
      messName: messConfig.name,
      sheets: [
        {
          name: 'Upcoming Menu Plan',
          title: '7-Day Menu & Service Status Schedule',
          subtitle: `Lunch & Dinner Dishes + ON/OFF Status (${selectedDate})`,
          columns: [
            { header: 'Date', key: 'date', width: 14 },
            { header: 'Lunch Status', key: 'lunchStatus', format: 'status', width: 14 },
            { header: 'Lunch Items', key: 'lunchItems', width: 38 },
            { header: 'Lunch Note', key: 'lunchNote', width: 22 },
            { header: 'Dinner Status', key: 'dinnerStatus', format: 'status', width: 14 },
            { header: 'Dinner Items', key: 'dinnerItems', width: 38 },
            { header: 'Dinner Note', key: 'dinnerNote', width: 22 },
          ],
          rows: upcomingMenus.map((m) => ({
            date: m.date,
            lunchStatus: m.lunch.status,
            lunchItems: m.lunch.items.join(', ') || '—',
            lunchNote: m.lunch.note || '—',
            dinnerStatus: m.dinner.status,
            dinnerItems: m.dinner.items.join(', ') || '—',
            dinnerNote: m.dinner.note || '—',
          })),
        },
        {
          name: 'Special Menu Polls',
          title: 'Member Special Menu Voting Results',
          subtitle: 'Live Poll Participation Summary',
          columns: [
            { header: 'Target Date', key: 'targetDate', width: 14 },
            { header: 'Shift', key: 'mealType', width: 10 },
            { header: 'Question', key: 'question', width: 34 },
            { header: 'Status', key: 'status', format: 'status', width: 12 },
            { header: 'Total Votes', key: 'totalVotes', format: 'number', sumTotal: true },
            { header: 'Leading Dish', key: 'leader', width: 28 },
          ],
          rows: polls.map((p) => {
            const top = [...p.options].sort((a, b) => b.voteCount - a.voteCount)[0];
            return {
              targetDate: p.targetDate,
              mealType: p.mealType,
              question: p.question,
              status: p.status,
              totalVotes: p.totalVotes,
              leader: top ? `${top.label} (${top.voteCount})` : '—',
            };
          }),
        },
        {
          name: 'Meal Feedback',
          title: 'Daily Lunch & Dinner Meal Ratings',
          subtitle: 'Recent Dining Feedback Log',
          columns: [
            { header: 'Date', key: 'date', width: 14 },
            { header: 'Meal', key: 'mealType', width: 10 },
            { header: 'Member', key: 'memberName', width: 22 },
            { header: 'Overall (/5)', key: 'rating', format: 'number' },
            { header: 'Taste', key: 'tasteRating', format: 'number' },
            { header: 'Hygiene', key: 'hygieneRating', format: 'number' },
            { header: 'Portion', key: 'quantityRating', format: 'number' },
            { header: 'Tags', key: 'tags', width: 24 },
            { header: 'Comment', key: 'comment', width: 42 },
          ],
          rows: feedback.map((f) => ({
            date: f.date,
            mealType: f.mealType,
            memberName: f.memberName || 'Member',
            rating: f.rating,
            tasteRating: f.tasteRating ?? '',
            hygieneRating: f.hygieneRating ?? '',
            quantityRating: f.quantityRating ?? '',
            tags: f.tags?.join(', ') || '—',
            comment: f.comment || '—',
          })),
        },
      ],
    });
  };

  // KPI computations
  const activeCount = seatStats?.activeCount ?? 0;
  const capacity = Math.max(1, analytics?.todayMealsCapacity || activeCount || 30);
  const lunchServed = analytics?.todayLunchServed ?? 0;
  const dinnerServed = analytics?.todayDinnerServed ?? 0;
  const lunchPct = Math.min(100, Math.round((lunchServed / capacity) * 100));
  const dinnerPct = Math.min(100, Math.round((dinnerServed / capacity) * 100));
  const monthlyCollected = useMemo(
    () => invoices.reduce((sum, inv) => sum + (inv.paidTotal || 0), 0),
    [invoices]
  );
  const monthlyOutstanding = useMemo(
    () => invoices.reduce((sum, inv) => sum + (inv.netPayable || 0), 0),
    [invoices]
  );

  // Feedback distribution 5★ -> 1★
  const ratingSummary = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
    let sum = 0;
    for (const f of feedback) {
      const r = Math.min(5, Math.max(1, Math.round(f.rating))) as 1 | 2 | 3 | 4 | 5;
      counts[r] += 1;
      sum += f.rating;
    }
    const avg = feedback.length > 0 ? (sum / feedback.length).toFixed(1) : '—';
    return { counts, avg, total: feedback.length };
  }, [feedback]);

  const lunchItemsPreview = parseItems(lunchItemsText);
  const dinnerItemsPreview = parseItems(dinnerItemsText);

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-11 w-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Utensils className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400">Meals &amp; Menu</p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Menu &amp; Service Status
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Manage daily menu, update meal ON/OFF status, run special dish polls, and review member feedback.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setSelectedDate(shiftDateStr(selectedDate, -1))}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 px-2">
              <Calendar className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="bg-transparent font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={() => setSelectedDate(shiftDateStr(selectedDate, 1))}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {isAdminOrStaff && (
            <button
              type="button"
              onClick={() => {
                editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setTimeout(() => lunchTextareaRef.current?.focus(), 250);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add / Edit Menu
            </button>
          )}
        </div>
      </div>

      {/* 4-Card Menu & Operations KPI Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">Lunch Served Today</span>
            <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Utensils className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-1">
            <p className="font-mono text-lg sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {lunchServed} <span className="text-xs sm:text-sm font-normal text-slate-400">/ {capacity}</span>
            </p>
            <span className="font-mono text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
              {lunchPct}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full bg-[#1B5E3A]" style={{ width: `${lunchPct}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">Dinner Served Today</span>
            <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-[#F96E2A] flex items-center justify-center shrink-0">
              <ChefHat className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-1">
            <p className="font-mono text-lg sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {dinnerServed} <span className="text-xs sm:text-sm font-normal text-slate-400">/ {capacity}</span>
            </p>
            <span className="font-mono text-xs font-semibold text-[#F96E2A] tabular-nums">{dinnerPct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full bg-[#F96E2A]" style={{ width: `${dinnerPct}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">Active Members</span>
            <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="font-mono text-lg sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{activeCount}</p>
          <p className="text-[10.5px] sm:text-[11px] font-mono text-slate-500 dark:text-slate-400 leading-snug">
            Veg {analytics?.dietBreakdown.VEG ?? 0} · Non-Veg {analytics?.dietBreakdown.NON_VEG ?? 0} · Jain{' '}
            {analytics?.dietBreakdown.JAIN ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">Monthly Collected</span>
            <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Wallet className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="font-mono text-lg sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums truncate">
            {formatINR(monthlyCollected)}
          </p>
          <p className="text-[10.5px] sm:text-[11px] font-mono text-amber-700 dark:text-amber-400 tabular-nums truncate">
            Outstanding: {formatINR(monthlyOutstanding)}
          </p>
        </div>
      </div>

      {/* 7-Day Quick Date Strip */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {upcomingMenus.map((m) => {
            const active = m.date === selectedDate;
            return (
              <button
                key={m.date}
                type="button"
                onClick={() => setSelectedDate(m.date)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1B5E3A] text-white shadow-xs'
                    : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {m.date === todayIST ? `Today (${m.date.slice(5)})` : m.date.slice(5)}
                {(m.lunch.status === 'OFF' || m.dinner.status === 'OFF') && (
                  <span className="ml-1.5 opacity-80">· OFF</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="flex-1 min-w-0 leading-relaxed">{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
            aria-label="Dismiss message"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Split 8 / 4 Top Row: Menu & Service Status + Quick Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          ref={editorRef}
          onSubmit={handleSaveMenu}
          className="xl:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Menu &amp; Service Status — {formatShortDate(selectedDate)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Lunch: {messConfig.mealCutoff.lunchServingWindow} · Dinner: {messConfig.mealCutoff.dinnerServingWindow}
              </p>
            </div>
            {isAdminOrStaff && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Menu'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Lunch Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-slate-900 dark:text-white">Lunch</span>
                {isAdminOrStaff ? (
                  <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5">
                    {(['ON', 'OFF'] as MealStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleQuickToggleStatus('LUNCH', st)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                          lunchStatus === st
                            ? st === 'ON'
                              ? 'bg-[#1B5E3A] text-white'
                              : 'bg-rose-600 text-white'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      lunchStatus === 'ON'
                        ? 'bg-emerald-100 text-[#1B5E3A] dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                    }`}
                  >
                    {lunchStatus}
                  </span>
                )}
              </div>

              <div className="flex items-start gap-3">
                {!thumbFailed ? (
                  <img
                    src={thaliImg}
                    alt="Lunch Thali"
                    onError={() => setThumbFailed(true)}
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Utensils className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {lunchItemsPreview[0] || 'Today’s Lunch Thali'}
                    </p>
                    <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-[#1B5E3A] dark:text-emerald-300 shrink-0">
                      Veg
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                    {lunchItemsPreview.length > 1
                      ? lunchItemsPreview.slice(1).join(' · ')
                      : lunchItemsPreview[0] || 'No dishes posted yet.'}
                  </p>
                </div>
              </div>

              {isAdminOrStaff ? (
                <div className="space-y-2 pt-1">
                  <textarea
                    ref={lunchTextareaRef}
                    rows={2}
                    value={lunchItemsText}
                    onChange={(e) => setLunchItemsText(e.target.value)}
                    placeholder="Rajma Masala, Steamed Rice, Phulka, Boondi Raita, Salad"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={lunchNote}
                    onChange={(e) => setLunchNote(e.target.value)}
                    placeholder="Optional note or reason if OFF"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              ) : (
                lunchNote && (
                  <p className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                    Note: {lunchNote}
                  </p>
                )
              )}
            </div>

            {/* Dinner Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-slate-900 dark:text-white">Dinner</span>
                {isAdminOrStaff ? (
                  <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5">
                    {(['ON', 'OFF'] as MealStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleQuickToggleStatus('DINNER', st)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                          dinnerStatus === st
                            ? st === 'ON'
                              ? 'bg-[#1B5E3A] text-white'
                              : 'bg-rose-600 text-white'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      dinnerStatus === 'ON'
                        ? 'bg-emerald-100 text-[#1B5E3A] dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                    }`}
                  >
                    {dinnerStatus}
                  </span>
                )}
              </div>

              <div className="flex items-start gap-3">
                {!thumbFailed ? (
                  <img
                    src={thaliImg}
                    alt="Dinner Thali"
                    onError={() => setThumbFailed(true)}
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-[#F96E2A] flex items-center justify-center shrink-0">
                    <ChefHat className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {dinnerItemsPreview[0] || 'Today’s Dinner Thali'}
                    </p>
                    <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-[#1B5E3A] dark:text-emerald-300 shrink-0">
                      Veg
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                    {dinnerItemsPreview.length > 1
                      ? dinnerItemsPreview.slice(1).join(' · ')
                      : dinnerItemsPreview[0] || 'No dishes posted yet.'}
                  </p>
                </div>
              </div>

              {isAdminOrStaff ? (
                <div className="space-y-2 pt-1">
                  <textarea
                    rows={2}
                    value={dinnerItemsText}
                    onChange={(e) => setDinnerItemsText(e.target.value)}
                    placeholder="Paneer Butter Masala, Dal Fry, Tandoori Roti, Gulab Jamun"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={dinnerNote}
                    onChange={(e) => setDinnerNote(e.target.value)}
                    placeholder="Optional note or reason if OFF"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              ) : (
                dinnerNote && (
                  <p className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                    Note: {dinnerNote}
                  </p>
                )
              )}
            </div>
          </div>
        </form>

        {/* Right 4 Cols: Quick Actions Card */}
        <aside className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-xs">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Quick Actions</h2>
          <div className="space-y-2.5">
            {isAdminOrStaff && (
              <button
                type="button"
                onClick={() => {
                  editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  setTimeout(() => lunchTextareaRef.current?.focus(), 250);
                }}
                className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-3 text-left hover:border-[#1B5E3A]/40 hover:bg-emerald-50/40 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Edit3 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Update Menu Plan</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Change dishes for {selectedDate.slice(5)}</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
              </button>
            )}

            {isAdminOrStaff && (
              <button
                type="button"
                onClick={() =>
                  void handleQuickToggleStatus(
                    dinnerStatus === 'ON' ? 'DINNER' : 'LUNCH',
                    dinnerStatus === 'ON' ? 'OFF' : 'ON'
                  )
                }
                className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-3 text-left hover:border-[#F96E2A]/40 hover:bg-orange-50/40 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-orange-100 dark:bg-orange-950/70 text-[#F96E2A] flex items-center justify-center shrink-0">
                    <ToggleRight className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Toggle Lunch / Dinner</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Lunch {lunchStatus} · Dinner {dinnerStatus}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleDownloadMenuReport()}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-3 text-left hover:border-violet-400/50 hover:bg-violet-50/40 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="h-9 w-9 rounded-xl bg-violet-100 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Download className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    Download Report (.xlsx)
                    {messConfig.subscriptionPlanId === 'FREE' && (
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">PRO ₹99</span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Menu, polls &amp; feedback workbook</p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                pollSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setTimeout(() => pollQuestionRef.current?.focus(), 250);
              }}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-3 text-left hover:border-sky-400/50 hover:bg-sky-50/40 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="h-9 w-9 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BarChart3 className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {isAdminOrStaff ? 'Create Special Poll' : 'Vote on Special Menu'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {polls.filter((p) => p.status === 'OPEN').length} open member dish poll(s)
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </aside>
      </div>

      {/* Gemini AI Smart Menu Planner */}
      {isAdminOrStaff && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ChefHat className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  Smart Menu Planner &amp; Balance Check
                  {messConfig.subscriptionPlanId === 'FREE' && (
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">PRO ₹99</span>
                  )}
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Uses your real member dietary preferences, past 14 days of menus, and meal feedback via Gemini AI.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={aiDays}
                onChange={(e) => setAiDays(Number(e.target.value))}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
              >
                <option value={1}>1 Day</option>
                <option value={3}>3 Days</option>
                <option value={7}>7 Days (Weekly)</option>
              </select>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleGenerateAiMenu()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ChefHat className="h-3.5 w-3.5" />
                {aiLoading ? 'Generating...' : 'Generate Plan'}
              </button>
            </div>
          </div>

          <input
            type="text"
            value={aiFocus}
            onChange={(e) => setAiFocus(e.target.value)}
            placeholder="Optional focus (e.g., high-protein vegetarian, Sunday special lunch, light summer menu)"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
          />

          {!geminiConfigured && (
            <p className="text-xs text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3.5 py-2.5">
              Built-in Smart Menu Engine active (zero external API keys required) — balances diets, pantry stock, and recent dish rotation.
            </p>
          )}

          {aiError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <span className="flex-1 min-w-0 leading-relaxed">{aiError}</span>
              <button
                type="button"
                onClick={() => setAiError('')}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                aria-label="Dismiss message"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {aiPlan && (
            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                  <p className="font-semibold text-slate-900 dark:text-white">Nutritional Balance Check</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">{aiPlan.balanceSummary}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                  <p className="font-semibold text-slate-900 dark:text-white">Veg / Non-Veg / Jain Guidance</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">{aiPlan.dietaryGuidance}</p>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                {aiPlan.plan.map((day) => (
                  <div key={day.date} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-white">{day.dayName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{day.date}</span>
                        <span aria-hidden="true">·</span>
                        <span>{day.nutritionTag}</span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200">
                        <strong>Lunch:</strong> {day.lunchItems.join(', ')}
                      </p>
                      <p className="text-slate-800 dark:text-slate-200">
                        <strong>Dinner:</strong> {day.dinnerItems.join(', ')}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">{day.jainAndVegNote}</p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleApplyAiDay(day)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Apply to {day.date.slice(5)}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* NEW FEATURE: Special Menu Polls & Live Member Voting */}
      <section
        ref={pollSectionRef}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Special Menu Polls &amp; Member Voting
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Let diners vote on upcoming weekend or festival specials to reduce kitchen guesswork and food waste.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
            {polls.filter((p) => p.status === 'OPEN').length} Open · {polls.length} Total
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {isAdminOrStaff && (
            <form
              onSubmit={handleCreatePoll}
              className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-3"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-white">Launch New Special Poll</p>
              <input
                ref={pollQuestionRef}
                type="text"
                required
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="e.g., Sunday Special Dinner Dish?"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={pollMealType}
                  onChange={(e) => setPollMealType(e.target.value as MealType)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
                >
                  <option value="LUNCH">Lunch</option>
                  <option value="DINNER">Dinner</option>
                </select>
                <input
                  type="date"
                  value={pollTargetDate}
                  onChange={(e) => e.target.value && setPollTargetDate(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Dish Options (2–5)
                  </span>
                  {pollOptions.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions([...pollOptions, ''])}
                      className="text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      + Add Option
                    </button>
                  )}
                </div>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      required={idx < 2}
                      value={opt}
                      onChange={(e) => {
                        const copy = [...pollOptions];
                        copy[idx] = e.target.value;
                        setPollOptions(copy);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Remove option"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={creatingPoll}
                className="w-full rounded-xl bg-[#1B5E3A] py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
              >
                {creatingPoll ? 'Publishing Poll...' : 'Publish Poll'}
              </button>
            </form>
          )}

          <div className={`${isAdminOrStaff ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {polls.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No special menu polls created yet.
              </div>
            ) : (
              polls.map((poll) => (
                <div
                  key={poll.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <span
                          className={`rounded-full px-2 py-0.5 font-sans font-bold ${
                            poll.status === 'OPEN'
                              ? 'bg-emerald-100 text-[#1B5E3A] dark:bg-emerald-950/70 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {poll.status}
                        </span>
                        <span>{poll.mealType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(poll.targetDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{poll.totalVotes} vote(s)</span>
                      </div>
                      <h4 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                        {poll.question}
                      </h4>
                    </div>

                    {isAdminOrStaff && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={pollBusyId === poll.id}
                          onClick={() => void handleTogglePollStatus(poll)}
                          className="rounded-lg border border-slate-200 dark:border-slate-600 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                        >
                          {poll.status === 'OPEN' ? 'Close Poll' : 'Reopen'}
                        </button>
                        {user.role === 'ADMIN' && (
                          <button
                            type="button"
                            disabled={pollBusyId === poll.id}
                            onClick={() => void handleDeletePoll(poll.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            aria-label="Delete poll"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    {poll.options.map((opt) => {
                      const pct = poll.totalVotes > 0 ? Math.round((opt.voteCount / poll.totalVotes) * 100) : 0;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={poll.status !== 'OPEN' || pollBusyId === poll.id}
                          onClick={() => void handleVotePoll(poll.id, opt.id)}
                          className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer disabled:cursor-default ${
                            opt.votedByMe
                              ? 'border-[#1B5E3A] dark:border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
                              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                              opt.votedByMe
                                ? 'bg-emerald-500/15 dark:bg-emerald-500/20'
                                : 'bg-slate-200/50 dark:bg-slate-700/40'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-3 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              {opt.votedByMe && <Check className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />}
                              {opt.label}
                            </span>
                            <span className="font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                              {opt.voteCount} ({pct}%)
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Daily Lunch & Dinner Ratings Panel */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Daily Lunch &amp; Dinner Food Ratings — {formatShortDate(selectedDate)}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Shift-level ratings, Taste / Hygiene / Portion scores, and 7-day Lunch vs Dinner quality trend.
            </p>
          </div>
          {dailyRatingLoading && <span className="font-mono text-xs text-slate-400">Refreshing...</span>}
        </div>

        {dailyRatingError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
          >
            <span className="flex-1 min-w-0 leading-relaxed">{dailyRatingError}</span>
            <button
              type="button"
              onClick={() => setDailyRatingError('')}
              className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
              aria-label="Dismiss message"
              title="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['LUNCH', 'DINNER'] as MealType[]).map((mealType) => {
            const stat = mealType === 'LUNCH' ? dailyRatingSummary?.lunch : dailyRatingSummary?.dinner;
            return (
              <div
                key={mealType}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                      {mealType === 'LUNCH' ? (
                        <Sun className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <Moon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      )}
                      <span>{mealType === 'LUNCH' ? 'Lunch Food Score' : 'Dinner Food Score'}</span>
                      <span
                        className={`text-[11px] font-semibold ${
                          stat?.mealStatus === 'OFF'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#1B5E3A] dark:text-emerald-400'
                        }`}
                      >
                        · {stat?.mealStatus || 'ON'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {stat?.menuItems && stat.menuItems.length > 0
                        ? stat.menuItems.join(' · ')
                        : 'No menu items posted for this shift.'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xl font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
                      {stat && stat.avgRating !== null ? `${stat.avgRating.toFixed(1)}★` : '—'}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {stat ? `${stat.totalRatings} rating(s)` : '0 ratings'}
                    </p>
                  </div>
                </div>

                {stat && stat.totalRatings > 0 ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {[
                        { label: 'Taste', val: stat.avgTaste },
                        { label: 'Hygiene', val: stat.avgHygiene },
                        { label: 'Portion', val: stat.avgQuantity },
                      ].map((metric) => (
                        <div
                          key={metric.label}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-2"
                        >
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{metric.label}</p>
                          <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                            {metric.val !== null ? `${metric.val.toFixed(1)}/5` : '—'}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {([5, 4, 3, 2, 1] as const).map((star) => {
                        const c = stat.distribution[star] || 0;
                        const pct = Math.round((c / stat.totalRatings) * 100);
                        return (
                          <div key={star} className="space-y-1 text-center">
                            <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                              {star}★ ({c})
                            </span>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {stat.topTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {stat.topTags.map((tg) => {
                          const label = FOOD_QUALITY_TAGS.find((item) => item.id === tg.tag)?.label || tg.tag;
                          return (
                            <span
                              key={tg.tag}
                              className="rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-slate-700 dark:text-slate-300"
                            >
                              {label} · {tg.count}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                    No {mealType.toLowerCase()} ratings recorded on {formatShortDate(selectedDate)}.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* 7-Day Daily Lunch vs Dinner Rating Trend */}
        {dailyRatingSummary && dailyRatingSummary.last7Days.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              7-Day Lunch vs Dinner Rating Trend
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {dailyRatingSummary.last7Days.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    day.date === selectedDate
                      ? 'border-[#1B5E3A] bg-emerald-50/60 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-300'
                  }`}
                >
                  <p className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200">
                    {day.date === todayIST ? 'Today' : day.date.slice(5)}
                  </p>
                  <div className="mt-1.5 space-y-1 font-mono text-[11px] tabular-nums">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span>Lunch</span>
                      <span className="font-bold text-amber-700 dark:text-amber-400">
                        {day.lunchAvg !== null ? `${day.lunchAvg.toFixed(1)}★ (${day.lunchCount})` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span>Dinner</span>
                      <span className="font-bold text-indigo-700 dark:text-indigo-400">
                        {day.dinnerAvg !== null ? `${day.dinnerAvg.toFixed(1)}★ (${day.dinnerCount})` : '—'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Split Feedback Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Rate {formatShortDate(selectedDate)} Meal
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Rate Lunch or Dinner quality for {formatShortDate(selectedDate)} (optional Taste, Hygiene &amp; Portion scores).
          </p>
          <form onSubmit={handleSubmitFeedback} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Meal</label>
                <select
                  value={fbMeal}
                  onChange={(e) => setFbMeal(e.target.value as MealType)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="LUNCH">Lunch</option>
                  <option value="DINNER">Dinner</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Overall Rating ({fbRating}/5)
                </label>
                <div className="flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5">
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setFbRating(starVal)}
                      className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                      aria-label={`Rate ${starVal} star`}
                    >
                      <Star
                        className={`h-4 w-4 ${
                          starVal <= fbRating
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Taste', val: fbTaste, setter: setFbTaste },
                { label: 'Hygiene', val: fbHygiene, setter: setFbHygiene },
                { label: 'Portion', val: fbQuantity, setter: setFbQuantity },
              ].map((sub) => (
                <div key={sub.label} className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {sub.label}
                  </span>
                  <div className="grid grid-cols-5 gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => sub.setter(sub.val === n ? 0 : n)}
                        className={`h-7 rounded text-[11px] font-mono font-bold cursor-pointer ${
                          sub.val >= n
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FOOD_QUALITY_TAGS.map((tg) => {
                const selected = fbTags.includes(tg.id);
                return (
                  <button
                    key={tg.id}
                    type="button"
                    onClick={() =>
                      setFbTags((prev) =>
                        prev.includes(tg.id) ? prev.filter((item) => item !== tg.id) : [...prev, tg.id]
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#1B5E3A] text-white'
                        : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tg.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <textarea
                rows={2}
                maxLength={400}
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
                placeholder="Optional: Taste, portion size, spice level, or suggestion..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
              />
              <span className="block text-right font-mono text-[11px] text-slate-400">
                {fbComment.length}/400
              </span>
            </div>
            <button
              type="submit"
              disabled={fbSubmitting}
              className="w-full rounded-xl bg-[#1B5E3A] py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
            >
              {fbSubmitting ? 'Submitting...' : 'Save Meal Rating'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Recent Meal Ratings</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  Avg {ratingSummary.avg}/5 across {ratingSummary.total} rating(s)
                </p>
              </div>
              {feedback.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllFeedbackModal(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  View All <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* 5★ -> 1★ Distribution Bars */}
            {feedback.length > 0 && (
              <div className="grid grid-cols-5 gap-2 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 p-3">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = ratingSummary.counts[star];
                  const pct = ratingSummary.total > 0 ? Math.round((count / ratingSummary.total) * 100) : 0;
                  return (
                    <div key={star} className="space-y-1 text-center">
                      <div className="flex items-center justify-center gap-0.5 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                        <span>{star}★</span>
                        <span className="text-slate-400 font-normal">({count})</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-5 flex-1">
            {feedback.length === 0 ? (
              <p className="py-4 text-sm text-slate-500 dark:text-slate-400">No ratings recorded yet.</p>
            ) : (
              <div className="annix-list-scroll mm-thin-scroll divide-y divide-slate-100 dark:divide-slate-800 pr-1">
                {feedback.slice(0, 12).map((fb, idx) => {
                  const name = fb.memberName || 'Member';
                  const tone = AVATAR_TONES[idx % AVATAR_TONES.length];
                  return (
                    <div key={fb.id} className="py-3 flex items-start gap-3">
                      <span
                        className={`h-8 w-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${tone}`}
                      >
                        {name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">
                            <strong className="text-slate-900 dark:text-white">{name}</strong> · {fb.mealType} ·{' '}
                            <span className="font-mono text-amber-700 dark:text-amber-400 font-semibold">
                              {fb.rating}/5
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">{fb.date}</span>
                        </div>
                        {(fb.tasteRating || fb.hygieneRating || fb.quantityRating) && (
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {[
                              fb.tasteRating ? `Taste ${fb.tasteRating}/5` : null,
                              fb.hygieneRating ? `Hygiene ${fb.hygieneRating}/5` : null,
                              fb.quantityRating ? `Portion ${fb.quantityRating}/5` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        {fb.tags && fb.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            {fb.tags.map((tg) => (
                              <span
                                key={tg}
                                className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-700 dark:text-slate-300 font-medium"
                              >
                                {FOOD_QUALITY_TAGS.find((item) => item.id === tg)?.label || tg}
                              </span>
                            ))}
                          </div>
                        )}
                        {fb.comment && <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">{fb.comment}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* View All Feedback Modal */}
      {showAllFeedbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  All Meal Ratings ({feedback.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Average rating {ratingSummary.avg}/5</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllFeedbackModal(false)}
                className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pr-1">
              {feedback.map((fb, idx) => {
                const name = fb.memberName || 'Member';
                const tone = AVATAR_TONES[idx % AVATAR_TONES.length];
                return (
                  <div key={fb.id} className="py-3 flex items-start gap-3">
                    <span
                      className={`h-8 w-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${tone}`}
                    >
                      {name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {name} · {fb.mealType}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700 dark:text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          {fb.rating}/5 · {fb.date}
                        </span>
                      </div>
                      {(fb.tasteRating || fb.hygieneRating || fb.quantityRating) && (
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {[
                            fb.tasteRating ? `Taste ${fb.tasteRating}/5` : null,
                            fb.hygieneRating ? `Hygiene ${fb.hygieneRating}/5` : null,
                            fb.quantityRating ? `Portion ${fb.quantityRating}/5` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {fb.comment && <p className="text-sm text-slate-700 dark:text-slate-300">{fb.comment}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

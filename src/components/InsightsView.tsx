import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Download,
  LifeBuoy,
  Megaphone,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import type {
  AnalyticsSummary,
  DailyFoodRatingSummary,
  ExpenseCategory,
  ExpenseRecord,
  FeedbackRecord,
  InventoryItem,
  MenuPollPublic,
  MessConfigPublic,
  MessNotice,
  PublicUser,
  SupportTicket,
  TicketStatus,
} from '../types.ts';

interface InsightsViewProps {
  user: PublicUser;
  messConfig?: MessConfigPublic;
  todayIST: string;
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  analytics: AnalyticsSummary | null;
  expenses: ExpenseRecord[];
  inventory: InventoryItem[];
  notices: MessNotice[];
  tickets: SupportTicket[];
  polls?: MenuPollPublic[];
  feedback?: FeedbackRecord[];
  dailyFoodSummary?: DailyFoodRatingSummary | null;
  geminiConfigured: boolean;
  onRefresh: () => Promise<void>;
}

interface DemandForecastResult {
  targetDate: string;
  estimatedLunchPlates: number;
  estimatedDinnerPlates: number;
  confidenceLevel: string;
  rationale: string;
  prepRecommendations: string[];
}

interface MonthlyDigestResult {
  metrics: {
    month: string;
    activeMembers: number;
    totalBaseFees: number;
    totalRebates: number;
    totalCollected: number;
    totalOutstanding: number;
    totalExpenses: number;
  };
  digest: {
    headline: string;
    marginSummary: string;
    rebateImpactAnalysis: string;
    topCostDrivers: string[];
    actionItems: string[];
  };
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  user,
  messConfig,
  todayIST,
  selectedMonth,
  onMonthChange,
  analytics,
  expenses,
  inventory,
  notices,
  tickets,
  polls = [],
  feedback = [],
  dailyFoodSummary = null,
  geminiConfigured,
  onRefresh,
}) => {
  const isAdmin = user.role === 'ADMIN';
  const planId = messConfig?.subscriptionPlanId ?? 'FREE';
  const [subTab, setSubTab] = useState<'analytics' | 'inventory' | 'desk'>('analytics');

  // Expenses state
  const [expDate, setExpDate] = useState(todayIST);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('GROCERIES');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // Demand Forecast & Monthly Digest
  const [forecastDate, setForecastDate] = useState(todayIST);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecast, setForecast] = useState<DemandForecastResult | null>(null);
  const [forecastErr, setForecastErr] = useState('');

  const [digestLoading, setDigestLoading] = useState(false);
  const [digest, setDigest] = useState<MonthlyDigestResult | null>(null);
  const [digestErr, setDigestErr] = useState('');

  // Autonomous AI Agents
  const [autoMenuLoading, setAutoMenuLoading] = useState(false);
  const [autoMenuResult, setAutoMenuResult] = useState<{
    targetDate: string;
    lunchItems: string[];
    dinnerItems: string[];
    dietaryNote: string;
    rationale: string;
  } | null>(null);
  const [autoMenuErr, setAutoMenuErr] = useState('');

  const [autoOpsLoading, setAutoOpsLoading] = useState(false);
  const [autoOpsResult, setAutoOpsResult] = useState<{
    date: string;
    predictedLunchPlates: number;
    predictedDinnerPlates: number;
    wasteSavingsNote: string;
    expenseWatchAlert: string;
    chefActionItems: string[];
    briefingSummary: string;
  } | null>(null);
  const [autoOpsErr, setAutoOpsErr] = useState('');

  // Inventory form
  const [invName, setInvName] = useState('');
  const [invCategory, setInvCategory] = useState<InventoryItem['category']>('STAPLES');
  const [invQty, setInvQty] = useState('10');
  const [invUnit, setInvUnit] = useState('kg');
  const [invThreshold, setInvThreshold] = useState('5');
  const [savingInv, setSavingInv] = useState(false);

  // Notices form
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticePriority, setNoticePriority] = useState<'NORMAL' | 'URGENT'>('NORMAL');
  const [savingNotice, setSavingNotice] = useState(false);

  // Ticket reply state
  const [ticketNotes, setTicketNotes] = useState<Record<string, string>>({});
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null);

  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const lowStockItems = inventory.filter((i) => i.quantity <= i.minThreshold);
  const openTicketCount = tickets.filter((t) => t.status !== 'RESOLVED').length;

  // Expense category breakdown
  const categoryTotals: Record<string, number> = {};
  for (const exp of expenses) {
    categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + exp.amount;
  }
  const categoryEntries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);

  const fbCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let lunchSum = 0;
  let lunchCount = 0;
  let dinnerSum = 0;
  let dinnerCount = 0;
  let totalSum = 0;
  for (const fb of feedback) {
    const r = Math.min(5, Math.max(1, Math.round(fb.rating))) as 1 | 2 | 3 | 4 | 5;
    fbCounts[r] += 1;
    totalSum += fb.rating;
    if (fb.mealType === 'LUNCH') {
      lunchSum += fb.rating;
      lunchCount += 1;
    } else if (fb.mealType === 'DINNER') {
      dinnerSum += fb.rating;
      dinnerCount += 1;
    }
  }
  const avgOverall = feedback.length > 0 ? (totalSum / feedback.length).toFixed(1) : '0.0';
  const avgLunch = lunchCount > 0 ? (lunchSum / lunchCount).toFixed(1) : '0.0';
  const avgDinner = dinnerCount > 0 ? (dinnerSum / dinnerCount).toFixed(1) : '0.0';
  const totalPollVotes = polls.reduce((sum, p) => sum + p.totalVotes, 0);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExp(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          date: expDate,
          category: expCategory,
          description: expDesc,
          amount: Number(expAmount),
        }),
      });
      setExpDesc('');
      setExpAmount('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Expense recorded.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to log expense.' });
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove expense.' });
    }
  };

  const handleRunForecast = async () => {
    setForecastLoading(true);
    setForecastErr('');
    try {
      const res = await apiFetch<DemandForecastResult>('/api/ai/demand-forecast', {
        method: 'POST',
        body: JSON.stringify({ date: forecastDate }),
      });
      setForecast(res);
    } catch (err) {
      setForecastErr(err instanceof Error ? err.message : 'Forecast failed.');
    } finally {
      setForecastLoading(false);
    }
  };

  const handleRunDigest = async () => {
    setDigestLoading(true);
    setDigestErr('');
    try {
      const res = await apiFetch<MonthlyDigestResult>('/api/ai/monthly-digest', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth }),
      });
      setDigest(res);
    } catch (err) {
      setDigestErr(err instanceof Error ? err.message : 'Digest failed.');
    } finally {
      setDigestLoading(false);
    }
  };

  const handleRunAutoAiMenu = async () => {
    setAutoMenuLoading(true);
    setAutoMenuErr('');
    try {
      const res = await apiFetch<{
        menuResult: {
          targetDate: string;
          lunchItems: string[];
          dinnerItems: string[];
          dietaryNote: string;
          rationale: string;
        } | null;
      }>('/api/mess/automation/run-ai', {
        method: 'POST',
        body: JSON.stringify({ mode: 'menu', force: true }),
      });
      if (res.menuResult) setAutoMenuResult(res.menuResult);
      await onRefresh();
    } catch (err) {
      setAutoMenuErr(err instanceof Error ? err.message : 'AI Menu Auto-Fill failed.');
    } finally {
      setAutoMenuLoading(false);
    }
  };

  const handleRunAutoAiOps = async () => {
    setAutoOpsLoading(true);
    setAutoOpsErr('');
    try {
      const res = await apiFetch<{
        opsResult: {
          date: string;
          predictedLunchPlates: number;
          predictedDinnerPlates: number;
          wasteSavingsNote: string;
          expenseWatchAlert: string;
          chefActionItems: string[];
          briefingSummary: string;
        } | null;
      }>('/api/mess/automation/run-ai', {
        method: 'POST',
        body: JSON.stringify({ mode: 'ops', force: true }),
      });
      if (res.opsResult) setAutoOpsResult(res.opsResult);
      await onRefresh();
    } catch (err) {
      setAutoOpsErr(err instanceof Error ? err.message : 'AI Ops Guard failed.');
    } finally {
      setAutoOpsLoading(false);
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInv(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          name: invName,
          category: invCategory,
          quantity: Number(invQty),
          unit: invUnit,
          minThreshold: Number(invThreshold),
        }),
      });
      setInvName('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Pantry stock item added.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not add stock item.' });
    } finally {
      setSavingInv(false);
    }
  };

  const handleAdjustInventory = async (item: InventoryItem, delta: number) => {
    const nextQty = Math.max(0, Math.round((item.quantity + delta) * 100) / 100);
    try {
      await apiFetch(`/api/inventory/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: nextQty }),
      });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to adjust stock.' });
    }
  };

  const handleDeleteInventory = async (id: string) => {
    try {
      await apiFetch(`/api/inventory/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove stock item.' });
    }
  };

  const handlePostNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotice(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/notices', {
        method: 'POST',
        body: JSON.stringify({ title: noticeTitle, body: noticeBody, priority: noticePriority }),
      });
      setNoticeTitle('');
      setNoticeBody('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Notice published to all members.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not publish notice.' });
    } finally {
      setSavingNotice(false);
    }
  };

  const handleDeleteNotice = async (id: string) => {
    try {
      await apiFetch(`/api/notices/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete notice.' });
    }
  };

  const handleUpdateTicket = async (t: SupportTicket, nextStatus: TicketStatus) => {
    setUpdatingTicketId(t.id);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/tickets/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          adminNote: ticketNotes[t.id] ?? t.adminNote ?? '',
        }),
      });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: `Ticket "${t.subject}" marked ${nextStatus}.` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update ticket.' });
    } finally {
      setUpdatingTicketId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-Navigation Segmented Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 sm:p-3">
        <div className="grid grid-cols-3 sm:inline-flex gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('analytics')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 sm:px-3.5 py-1.5 text-[11.5px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
              subTab === 'analytics'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">AI &amp; Forecast</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 sm:px-3.5 py-1.5 text-[11.5px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
              subTab === 'inventory'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Stock ({lowStockItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('desk')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 sm:px-3.5 py-1.5 text-[11.5px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
              subTab === 'desk'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LifeBuoy className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Desk ({openTicketCount})</span>
          </button>
        </div>

        <input
          type="month"
          value={selectedMonth}
          onChange={(e) => e.target.value && onMonthChange(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono text-xs text-slate-800 dark:text-slate-100 w-full sm:w-auto"
        />
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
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

      {/* TAB 1: ANALYTICS, AI FORECAST & EXPENSES */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          {!geminiConfigured && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
              Built-in Statistical Operations Engine active (zero external API keys required) — forecasts, digests, and automated menu/ops checks run directly on your Cloud SQL data.
            </div>
          )}

          {/* Real Data Visual Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  7-Day Meals Served Breakdown
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  Lunch: Teal · Dinner: Amber
                </span>
              </div>
              {analytics && analytics.last7Days.length > 0 ? (
                <div className="space-y-2.5 pt-1">
                  {analytics.last7Days.map((d) => {
                    const maxPlates = Math.max(1, analytics.todayMealsCapacity || 30);
                    const lunchW = Math.min(100, Math.round((d.lunchServed / maxPlates) * 100));
                    const dinnerW = Math.min(100, Math.round((d.dinnerServed / maxPlates) * 100));
                    return (
                      <div key={d.date} className="space-y-1 text-xs">
                        <div className="flex justify-between font-mono text-slate-600 dark:text-slate-300">
                          <span>{d.label}</span>
                          <span>
                            L {d.lunchServed} · D {d.dinnerServed} · Leave {d.onLeave}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                          <div className="bg-teal-600 h-full" style={{ width: `${lunchW}%` }} />
                          <div className="bg-orange-400 h-full" style={{ width: `${dinnerW}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                  No attendance activity recorded over the past 7 days.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Expense Mix ({selectedMonth})
                </h2>
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatINR(totalExpenses)}
                </span>
              </div>
              {categoryEntries.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                  Log kitchen groceries, dairy, LPG fuel, or staff expenses below to visualize monthly cost drivers.
                </p>
              ) : (
                <div className="space-y-3 pt-1">
                  {categoryEntries.map(([cat, amt]) => {
                    const pct = totalExpenses > 0 ? Math.round((amt / totalExpenses) * 100) : 0;
                    return (
                      <div key={cat} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{cat}</span>
                          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatINR(amt)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full bg-teal-600 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Dish Satisfaction & Poll Engagement */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Dish Satisfaction Breakdown
                  </h2>
                </div>
                <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                  {avgOverall} / 5 ({feedback.length} reviews)
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Overall Avg</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {avgOverall}★
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Lunch Avg</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
                    {avgLunch}★
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Dinner Avg</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-[#F96E2A] tabular-nums">{avgDinner}★</p>
                </div>
              </div>

              <div className="space-y-2">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = fbCounts[star];
                  const pct = feedback.length > 0 ? Math.round((count / feedback.length) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-3 text-xs">
                      <span className="w-8 font-mono font-semibold text-slate-700 dark:text-slate-300">{star}★</span>
                      <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-16 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {count} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>

              {dailyFoodSummary && (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Today&apos;s Lunch &amp; Dinner Quality ({dailyFoodSummary.date})
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      L: {dailyFoodSummary.lunch.avgRating !== null ? `${dailyFoodSummary.lunch.avgRating.toFixed(1)}★ (${dailyFoodSummary.lunch.totalRatings})` : 'No ratings'} · D:{' '}
                      {dailyFoodSummary.dinner.avgRating !== null ? `${dailyFoodSummary.dinner.avgRating.toFixed(1)}★ (${dailyFoodSummary.dinner.totalRatings})` : 'No ratings'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    {[
                      { label: 'Today Lunch', stat: dailyFoodSummary.lunch },
                      { label: 'Today Dinner', stat: dailyFoodSummary.dinner },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 p-2.5 space-y-1"
                      >
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{row.label}</p>
                        <p className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {row.stat.totalRatings > 0
                            ? `Taste ${row.stat.avgTaste ?? '—'} · Hygiene ${row.stat.avgHygiene ?? '—'} · Portion ${row.stat.avgQuantity ?? '—'}`
                            : 'No sub-ratings today'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Special Menu Poll Engagement
                  </h2>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {polls.length} poll(s) · {totalPollVotes} vote(s)
                </span>
              </div>

              {polls.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                  Create a Special Menu Poll in Meals &amp; Menu to track member dish preferences here.
                </p>
              ) : (
                <div className="space-y-3">
                  {polls.slice(0, 3).map((poll) => {
                    const topOption = [...poll.options].sort((a, b) => b.voteCount - a.voteCount)[0];
                    return (
                      <div
                        key={poll.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-white truncate">{poll.question}</span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                            {poll.status} · {poll.totalVotes}v
                          </span>
                        </div>
                        {poll.options.slice(0, 3).map((opt) => {
                          const pct = poll.totalVotes > 0 ? Math.round((opt.voteCount / poll.totalVotes) * 100) : 0;
                          const isTop = topOption?.id === opt.id && opt.voteCount > 0;
                          return (
                            <div key={opt.id} className="space-y-1 text-[11px]">
                              <div className="flex justify-between">
                                <span className={isTop ? 'font-bold text-[#1B5E3A] dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}>
                                  {opt.label}
                                </span>
                                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  {opt.voteCount} ({pct}%)
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${isTop ? 'bg-[#1B5E3A]' : 'bg-slate-400 dark:bg-slate-500'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Autonomous AI Agents */}
          <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-[#1B5E3A] dark:text-emerald-400" />
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    Autonomous AI Agents
                    {planId !== 'ENTERPRISE' && (
                      <span className="rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                        CAMPUS ₹299
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Self-running automation agents that populate tomorrow&apos;s menu and pin daily waste &amp; cost alerts to Kitchen Notes.
                  </p>
                </div>
              </div>
              {!geminiConfigured && (
                <span className="inline-flex items-center rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                  Built-In Engine Ready (Zero-API)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      1. Autonomous Tomorrow Menu Planner
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Uses active diet counts, pantry stock, 10-day dish history, and diner feedback to publish tomorrow&apos;s Lunch &amp; Dinner menu automatically.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={autoMenuLoading}
                  onClick={() => void handleRunAutoAiMenu()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] hover:bg-[#14472B] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${autoMenuLoading ? 'animate-spin' : ''}`} />
                  {autoMenuLoading ? 'Planning Tomorrow Menu...' : 'Run Tomorrow Menu Auto-Fill'}
                </button>
                {autoMenuErr && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">{autoMenuErr}</p>
                )}
                {autoMenuResult && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
                    <p className="font-mono font-semibold text-slate-900 dark:text-white">
                      Published for {autoMenuResult.targetDate}
                    </p>
                    <p>
                      <strong>Lunch:</strong> {autoMenuResult.lunchItems.join(', ')}
                    </p>
                    <p>
                      <strong>Dinner:</strong> {autoMenuResult.dinnerItems.join(', ')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{autoMenuResult.rationale}</p>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      2. Autonomous Ops, Waste &amp; Expense Guard
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Audits live attendance, approved leaves, Meal RSVPs, low stock, and spend to pin a real-time Kitchen briefing note.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={autoOpsLoading}
                  onClick={() => void handleRunAutoAiOps()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1B5E3A] hover:bg-slate-800 dark:hover:bg-[#14472B] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className={`h-3.5 w-3.5 ${autoOpsLoading ? 'animate-spin' : ''}`} />
                  {autoOpsLoading ? 'Auditing Kitchen Ops...' : 'Run Ops & Waste Guard'}
                </button>
                {autoOpsErr && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">{autoOpsErr}</p>
                )}
                {autoOpsResult && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
                    <p className="font-mono font-semibold text-slate-900 dark:text-white">
                      Pinned Note ({autoOpsResult.date}) · Est. L {autoOpsResult.predictedLunchPlates} / D{' '}
                      {autoOpsResult.predictedDinnerPlates} plates
                    </p>
                    <p>
                      <strong>Waste Guard:</strong> {autoOpsResult.wasteSavingsNote}
                    </p>
                    <p>
                      <strong>Cost Watch:</strong> {autoOpsResult.expenseWatchAlert}
                    </p>
                    {autoOpsResult.chefActionItems.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                        {autoOpsResult.chefActionItems.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Grounded Gemini AI Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    Meal Demand &amp; Kitchen Prep Forecast
                    {planId === 'FREE' && (
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        PRO ₹99
                      </span>
                    )}
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Grounded in active members, historical day-of-week attendance, approved leaves, and meal ON/OFF status.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={forecastDate}
                  onChange={(e) => e.target.value && setForecastDate(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={forecastLoading}
                  onClick={() => void handleRunForecast()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  {forecastLoading ? 'Forecasting...' : 'Forecast Headcount'}
                </button>
              </div>

              {forecastErr && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                  {forecastErr}
                </div>
              )}

              {forecast && (
                <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Estimated Lunch Plates</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {forecast.estimatedLunchPlates}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Estimated Dinner Plates</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {forecast.estimatedDinnerPlates}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Confidence:</strong> {forecast.confidenceLevel} — {forecast.rationale}
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {forecast.prepRecommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {isAdmin && (
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                      Monthly Expense, Rebate &amp; Margin Digest
                      {planId !== 'ENTERPRISE' && (
                        <span className="rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                          CAMPUS ₹299
                        </span>
                      )}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Plain-language summary of recorded kitchen expenses, continuous-absence rebates, and collections.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => e.target.value && onMonthChange(e.target.value)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={digestLoading}
                    onClick={() => void handleRunDigest()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    {digestLoading ? 'Analyzing...' : 'Generate Margin Digest'}
                  </button>
                </div>

                {digestErr && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                    {digestErr}
                  </div>
                )}

                {digest && (
                  <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs text-slate-700 dark:text-slate-300">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{digest.digest.headline}</p>
                    <p className="leading-relaxed">{digest.digest.marginSummary}</p>
                    <p className="leading-relaxed">
                      <strong>Rebate Impact:</strong> {digest.digest.rebateImpactAnalysis}
                    </p>
                    <div>
                      <strong>Top Cost Drivers:</strong>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5">
                        {digest.digest.topCostDrivers.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong>Recommended Actions:</strong>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5">
                        {digest.digest.actionItems.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Expenses Ledger */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Record Kitchen Expense</h3>
              <form onSubmit={handleAddExpense} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Date</label>
                    <input
                      type="date"
                      required
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="GROCERIES">Groceries &amp; Staples</option>
                      <option value="VEGETABLES">Vegetables &amp; Fruits</option>
                      <option value="DAIRY">Dairy &amp; Paneer</option>
                      <option value="FUEL_GAS">LPG / Cooking Fuel</option>
                      <option value="STAFF">Cook &amp; Helper Wages</option>
                      <option value="UTILITIES">Electricity / Water</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-1 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                    <input
                      type="text"
                      required
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder="e.g., 50kg Rice"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Amount (INR)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingExp}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B5E3A] py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {savingExp ? 'Saving...' : 'Add Expense'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Expenses ({selectedMonth}) —{' '}
                  <span className="font-mono tabular-nums">{formatINR(totalExpenses)}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (planId === 'FREE') {
                      setStatusMsg({
                        type: 'err',
                        text: 'Operations & Pantry Excel (.xlsx) exports require Annix Pro (₹99/mo) or Campus Scale (₹299/mo).',
                      });
                      return;
                    }
                    void exportProfessionalExcel({
                      filename: `annix_operations_${selectedMonth}.xlsx`,
                      messName: messConfig?.name || 'Annix Kitchen',
                      sheets: [
                        {
                          name: 'Kitchen Expenses',
                          title: `Kitchen & Mess Expenses (${selectedMonth})`,
                          subtitle: 'Categorized Monthly Expense Register',
                          columns: [
                            { header: 'Date', key: 'date', width: 14 },
                            { header: 'Category', key: 'category', width: 18 },
                            { header: 'Description', key: 'description', width: 34 },
                            { header: 'Amount', key: 'amount', format: 'currency', sumTotal: true },
                            { header: 'Logged By', key: 'createdBy', width: 20 },
                          ],
                          rows: expenses.map((e) => ({
                            date: e.date,
                            category: e.category,
                            description: e.description,
                            amount: e.amount,
                            createdBy: e.createdBy,
                          })),
                        },
                        {
                          name: 'Pantry Inventory',
                          title: 'Pantry Stock Snapshot',
                          subtitle: 'Current Ration Levels & Minimum Reorder Thresholds',
                          columns: [
                            { header: 'Item Name', key: 'name', width: 26 },
                            { header: 'Category', key: 'category', width: 16 },
                            { header: 'Quantity', key: 'quantity', format: 'number', sumTotal: true },
                            { header: 'Unit', key: 'unit', width: 10 },
                            { header: 'Min Alert', key: 'minThreshold', format: 'number' },
                            { header: 'Stock Status', key: 'status', format: 'status', width: 14 },
                            { header: 'Updated By', key: 'updatedBy', width: 18 },
                          ],
                          rows: inventory.map((i) => ({
                            name: i.name,
                            category: i.category,
                            quantity: i.quantity,
                            unit: i.unit,
                            minThreshold: i.minThreshold,
                            status: i.quantity <= i.minThreshold ? 'LOW STOCK' : 'OK',
                            updatedBy: i.updatedBy,
                          })),
                        },
                      ],
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Export Excel (.xlsx)
                  {planId === 'FREE' && (
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">PRO ₹99</span>
                  )}
                </button>
              </div>

              {expenses.length === 0 ? (
                <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">
                  No expenses logged for {selectedMonth} yet.
                </p>
              ) : (
                <>
                  <div className="annix-table-scroll">
                    <table className="annix-excel-table text-left text-xs">
                      <thead>
                        <tr className="text-slate-600 dark:text-slate-300">
                          <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[110px]">Date</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[200px]">Description</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[125px]">Category</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[130px]">Logged By</th>
                          <th className="py-2.5 px-4 font-semibold text-right min-w-[110px]">Amount</th>
                          {isAdmin && <th className="py-2.5 px-4 text-right font-semibold min-w-[60px]">Del</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {expenses.map((exp) => (
                          <tr key={exp.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap annix-sticky-col">{exp.date}</td>
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{exp.description}</td>
                            <td className="py-3 px-4">
                              <span className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                                {exp.category}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{exp.createdBy}</td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                              {formatINR(exp.amount)}
                            </td>
                            {isAdmin && (
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteExpense(exp.id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  aria-label="Delete expense"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                    <span>
                      Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{expenses.length}</strong> expense(s)
                    </span>
                    <span className="font-mono text-[11px]">Locked header &amp; date column</span>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: KITCHEN INVENTORY & PANTRY STOCK */}
      {subTab === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
              Add Pantry Ration Item
              {planId === 'FREE' && (
                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">PRO ₹99</span>
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Track rice, wheat, dal, oil, milk, and LPG cylinders with automatic low-stock alerts.
            </p>
            <form onSubmit={handleAddInventory} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="e.g., Basmati Rice / Commercial LPG"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
                <select
                  value={invCategory}
                  onChange={(e) => setInvCategory(e.target.value as InventoryItem['category'])}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="STAPLES">Staples &amp; Grains</option>
                  <option value="PRODUCE">Vegetables &amp; Produce</option>
                  <option value="DAIRY">Dairy &amp; Paneer</option>
                  <option value="FUEL">LPG &amp; Fuel</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Qty</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.5"
                    value={invQty}
                    onChange={(e) => setInvQty(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    value={invUnit}
                    onChange={(e) => setInvUnit(e.target.value)}
                    placeholder="kg/L/cyl"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Min Alert</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={invThreshold}
                    onChange={(e) => setInvThreshold(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingInv}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B5E3A] py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {savingInv ? 'Adding...' : 'Add Stock Item'}
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Current Kitchen Stock ({inventory.length})
              </h2>
              {lowStockItems.length > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {lowStockItems.length} item(s) need restock
                </span>
              )}
            </div>

            {inventory.length === 0 ? (
              <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">
                No pantry items tracked yet. Add staples, produce, dairy, or LPG cylinders on the left.
              </p>
            ) : (
              <>
                <div className="annix-table-scroll">
                  <table className="annix-excel-table text-left text-xs">
                    <thead>
                      <tr className="text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[200px]">Stock Item</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[115px]">Category</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[125px]">Alert Below</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[120px]">Updated By</th>
                        <th className="py-2.5 px-4 text-right font-semibold min-w-[180px]">Adjust Level</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventory.map((item) => {
                        const isLow = item.quantity <= item.minThreshold;
                        return (
                          <tr key={item.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="py-3 px-4 annix-sticky-col">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {item.name}
                                {isLow && <span className="ml-2 text-[11px] text-rose-700 dark:text-rose-400">· Low Stock</span>}
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <span className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                                {item.category}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                              {item.minThreshold} {item.unit}
                            </td>
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{item.updatedBy}</td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleAdjustInventory(item, -1)}
                                  className="h-7 w-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  aria-label="Decrease quantity"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span
                                  className={`min-w-[68px] text-center font-mono text-xs font-bold tabular-nums ${
                                    isLow ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {item.quantity} {item.unit}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleAdjustInventory(item, 1)}
                                  className="h-7 w-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  aria-label="Increase quantity"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteInventory(item.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    aria-label="Delete stock item"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                  <span>
                    Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{inventory.length}</strong> stock item(s)
                  </span>
                  <span className="font-mono text-[11px]">Locked header &amp; item column</span>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: NOTICES & SUPPORT TICKETS */}
      {subTab === 'desk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Mess Noticeboard Manager */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-orange-600" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Mess Noticeboard</h2>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{notices.length} notices</span>
            </div>

            <div className="p-5 space-y-4">
              <form onSubmit={handlePostNotice} className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={noticePriority}
                    onChange={(e) => setNoticePriority(e.target.value as 'NORMAL' | 'URGENT')}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={2}
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  placeholder="Write announcement for mess members..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="w-full rounded-xl bg-slate-900 dark:bg-[#1B5E3A] py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingNotice ? 'Publishing...' : 'Publish Notice'}
                </button>
              </form>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 annix-list-scroll pr-1 divide-y divide-slate-100 dark:divide-slate-800">
                {notices.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No announcements posted yet.</p>
                ) : (
                  notices.map((n) => (
                    <div key={n.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {n.priority === 'URGENT' ? 'Urgent: ' : ''}
                          {n.title}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                        <p className="text-slate-400 font-mono mt-0.5">
                          {n.createdBy} · {n.createdAt.slice(0, 10)}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteNotice(n.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Member Support Tickets Queue */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LifeBuoy className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Member Support Tickets</h2>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{openTicketCount} open</span>
            </div>

            {tickets.length === 0 ? (
              <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">No member support tickets submitted yet.</p>
            ) : (
              <div className="annix-list-scroll px-5 divide-y divide-slate-100 dark:divide-slate-800">
                {tickets.map((t) => (
                  <div key={t.id} className="py-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">{t.subject}</span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          · {t.memberName || 'Member'} · {t.category}
                        </span>
                      </div>
                      <span
                        className={`font-semibold ${
                          t.status === 'RESOLVED'
                            ? 'text-[#1B5E3A] dark:text-emerald-400'
                            : t.status === 'IN_PROGRESS'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 text-sm">{t.description}</p>
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={ticketNotes[t.id] ?? t.adminNote ?? ''}
                        onChange={(e) => setTicketNotes({ ...ticketNotes, [t.id]: e.target.value })}
                        placeholder="Reply note to member..."
                        className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={updatingTicketId === t.id}
                          onClick={() => void handleUpdateTicket(t, 'IN_PROGRESS')}
                          className="rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          In Progress
                        </button>
                        <button
                          type="button"
                          disabled={updatingTicketId === t.id}
                          onClick={() => void handleUpdateTicket(t, 'RESOLVED')}
                          className="rounded-xl bg-[#1B5E3A] px-2.5 py-1.5 font-semibold text-white hover:bg-[#14472B] cursor-pointer"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

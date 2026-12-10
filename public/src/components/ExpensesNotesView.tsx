import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  NotebookPen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, formatShortDate } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import type {
  AdminNoteCategory,
  AdminNoteRecord,
  ExpenseCategory,
  ExpensePaymentMode,
  ExpenseRecord,
  MessConfigPublic,
  PublicUser,
} from '../types.ts';

interface ExpensesNotesViewProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  todayIST: string;
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  expenses: ExpenseRecord[];
  adminNotes: AdminNoteRecord[];
  onRefresh: () => Promise<void>;
}

const EXPENSE_CATEGORIES: Array<{ value: ExpenseCategory; label: string }> = [
  { value: 'VEGETABLES', label: 'Vegetables & Fruits' },
  { value: 'GROCERIES', label: 'Groceries & Staples' },
  { value: 'DAIRY', label: 'Milk, Curd & Paneer' },
  { value: 'FUEL_GAS', label: 'LPG Cylinder & Fuel' },
  { value: 'STAFF', label: 'Cook & Staff Wages' },
  { value: 'UTILITIES', label: 'Water, Power & Rent' },
  { value: 'OTHER', label: 'Other Kitchen Spend' },
];

const NOTE_CATEGORIES: Array<{ value: AdminNoteCategory; label: string; tone: string }> = [
  {
    value: 'KITCHEN',
    label: 'Kitchen',
    tone: 'bg-emerald-50 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  {
    value: 'VENDOR',
    label: 'Vendor',
    tone: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  {
    value: 'MEMBER',
    label: 'Member',
    tone: 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  {
    value: 'FINANCE',
    label: 'Finance',
    tone: 'bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800',
  },
  {
    value: 'REMINDER',
    label: 'Reminder',
    tone: 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800',
  },
];

export const ExpensesNotesView: React.FC<ExpensesNotesViewProps> = ({
  user,
  messConfig,
  todayIST,
  selectedMonth,
  onMonthChange,
  expenses,
  adminNotes,
  onRefresh,
}) => {
  const isAdmin = user.role === 'ADMIN';
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Daily Expense Form State
  const [expDate, setExpDate] = useState(todayIST);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('VEGETABLES');
  const [expMode, setExpMode] = useState<ExpensePaymentMode>('CASH');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // Expense Filters
  const [expScope, setExpScope] = useState<'TODAY' | 'MONTH'>('MONTH');
  const [expCatFilter, setExpCatFilter] = useState<'ALL' | ExpenseCategory>('ALL');
  const [expSearch, setExpSearch] = useState('');

  // Admin Notes State
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCat, setNoteCat] = useState<AdminNoteCategory>('REMINDER');
  const [notePinned, setNotePinned] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const [noteFilter, setNoteFilter] = useState<'ALL' | AdminNoteCategory>('ALL');
  const [noteSearch, setNoteSearch] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCat, setEditCat] = useState<AdminNoteCategory>('REMINDER');

  const todayTotal = useMemo(
    () => expenses.filter((e) => e.date === todayIST).reduce((s, e) => s + e.amount, 0),
    [expenses, todayIST]
  );
  const monthTotal = useMemo(() => expenses.reduce((s, e) => s + e.amount, 0), [expenses]);
  const cashTotal = useMemo(
    () => expenses.filter((e) => (e.paymentMode || 'CASH') === 'CASH').reduce((s, e) => s + e.amount, 0),
    [expenses]
  );
  const digitalTotal = useMemo(
    () => expenses.filter((e) => e.paymentMode === 'UPI' || e.paymentMode === 'BANK').reduce((s, e) => s + e.amount, 0),
    [expenses]
  );

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return expenses.filter((e) => {
      if (expScope === 'TODAY' && e.date !== todayIST) return false;
      if (expCatFilter !== 'ALL' && e.category !== expCatFilter) return false;
      if (q && !e.description.toLowerCase().includes(q) && !e.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [expenses, expScope, expCatFilter, expSearch, todayIST]);

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return adminNotes.filter((n) => {
      if (noteFilter !== 'ALL' && n.category !== noteFilter) return false;
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !n.content.toLowerCase().includes(q) &&
        !n.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [adminNotes, noteFilter, noteSearch]);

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
          paymentMode: expMode,
          description: expDesc,
          amount: Number(expAmount),
        }),
      });
      setExpDesc('');
      setExpAmount('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Daily mess expense recorded.' });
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
      setStatusMsg({ type: 'ok', text: 'Expense entry removed.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete expense.' });
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNote(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/admin-notes', {
        method: 'POST',
        body: JSON.stringify({
          title: noteTitle,
          content: noteContent,
          category: noteCat,
          pinned: notePinned,
          date: todayIST,
        }),
      });
      setNoteTitle('');
      setNoteContent('');
      setNotePinned(false);
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Admin note saved to logbook.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save note.' });
    } finally {
      setSavingNote(false);
    }
  };

  const handleTogglePin = async (note: AdminNoteRecord) => {
    try {
      await apiFetch(`/api/admin-notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !note.pinned }),
      });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update note pin.' });
    }
  };

  const handleSaveEditNote = async (id: string) => {
    try {
      await apiFetch(`/api/admin-notes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          content: editContent,
          category: editCat,
        }),
      });
      setEditingNoteId(null);
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Note updated.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update note.' });
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await apiFetch(`/api/admin-notes/${id}`, { method: 'DELETE' });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Note deleted.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete note.' });
    }
  };

  const getNoteCatMeta = (cat: AdminNoteCategory) =>
    NOTE_CATEGORIES.find((c) => c.value === cat) ?? NOTE_CATEGORIES[4];

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              Daily Expenses &amp; Admin Notes
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track kitchen purchases, vendor payments, and operational notes.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => onMonthChange(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => {
                if (messConfig.subscriptionPlanId === 'FREE') {
                  setStatusMsg({
                    type: 'err',
                    text: 'Excel (.xlsx) daily expense exports require Annix Pro (₹99/mo) or Campus Scale (₹299/mo).',
                  });
                  return;
                }
                void exportProfessionalExcel({
                  filename: `annix_daily_expenses_${selectedMonth}.xlsx`,
                  messName: messConfig.name,
                  sheets: [
                    {
                      name: 'Daily Expenses',
                      title: `Daily Mess Expenses (${selectedMonth})`,
                      subtitle: `Today (${todayIST}): ${formatINR(todayTotal)} · Month Total: ${formatINR(monthTotal)}`,
                      columns: [
                        { header: 'Date', key: 'date', width: 14 },
                        { header: 'Category', key: 'category', width: 16 },
                        { header: 'Description', key: 'description', width: 32 },
                        { header: 'Payment Mode', key: 'paymentMode', width: 14 },
                        { header: 'Amount (INR)', key: 'amount', format: 'currency', sumTotal: true },
                        { header: 'Logged By', key: 'createdBy', width: 18 },
                      ],
                      rows: expenses.map((e) => ({
                        date: e.date,
                        category: e.category,
                        description: e.description,
                        paymentMode: e.paymentMode || 'CASH',
                        amount: e.amount,
                        createdBy: e.createdBy,
                      })),
                    },
                  ],
                });
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Export Excel</span>
              {messConfig.subscriptionPlanId === 'FREE' && (
                <span className="rounded bg-slate-900 px-1 py-0.5 text-[10px] font-bold text-white">PRO</span>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Today&apos;s Spend ({formatShortDate(todayIST)})
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-[#F96E2A] tabular-nums">
              {formatINR(todayTotal)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Month Total ({selectedMonth})
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {formatINR(monthTotal)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Cash vs UPI / Bank</p>
            <p className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              {formatINR(cashTotal)} Cash · {formatINR(digitalTotal)} Digital
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Admin Notes Saved</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
              {adminNotes.length}{' '}
              <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400">
                ({adminNotes.filter((n) => n.pinned).length} pinned)
              </span>
            </p>
          </div>
        </div>
      </section>

      {statusMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-teal-200 dark:border-emerald-900/50 bg-teal-50 dark:bg-emerald-950/50 text-teal-900 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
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

      {/* 2-Column Workspace: Daily Expenses (Left) & Admin Note-Down System (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Daily Mess Expenses Panel */}
        <section className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-[#F96E2A]" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Daily Kitchen &amp; Mess Expenses
              </h2>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setExpScope('TODAY')}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  expScope === 'TODAY'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setExpScope('MONTH')}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  expScope === 'MONTH'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Full Month
              </button>
            </div>
          </div>

          <form
            onSubmit={handleAddExpense}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-2.5 sm:space-y-3"
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Expense Date
                </label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Payment Mode
                </label>
                <select
                  value={expMode}
                  onChange={(e) => setExpMode(e.target.value as ExpensePaymentMode)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK">Bank Transfer</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex gap-2.5">
              <input
                type="text"
                required
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder="e.g., Vegetables, milk, LPG..."
                className="col-span-2 sm:flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="number"
                required
                min={1}
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="₹ Amount"
                className="w-full sm:w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={savingExp}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingExp ? 'Adding...' : 'Add Expense'}
              </button>
            </div>
          </form>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={expSearch}
                onChange={(e) => setExpSearch(e.target.value)}
                placeholder="Filter expenses by item or vendor..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={expCatFilter}
              onChange={(e) => setExpCatFilter(e.target.value as 'ALL' | ExpenseCategory)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {filteredExpenses.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No daily expenses recorded for this filter yet.
            </p>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              <div className="annix-table-scroll">
                <table className="annix-excel-table text-left text-xs">
                  <thead>
                    <tr className="text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3 font-semibold annix-sticky-col min-w-[105px]">Date</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[120px]">Category</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[200px]">Item / Note</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[90px]">Mode</th>
                      <th className="py-2.5 px-3 font-semibold text-right min-w-[105px]">Amount</th>
                      {isAdmin && <th className="py-2.5 px-3 text-right font-semibold min-w-[60px]">Del</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap annix-sticky-col">
                          {e.date}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                            {e.category}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{e.description}</td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {e.paymentMode || 'CASH'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatINR(e.amount)}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDeleteExpense(e.id)}
                              className="inline-flex items-center justify-center rounded-md p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              aria-label="Delete expense"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3.5 py-2 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{filteredExpenses.length}</strong> entries
                </span>
                <span className="font-mono">Locked header &amp; date</span>
              </div>
            </div>
          )}
        </section>

        {/* Admin Note-Down System / Logbook */}
        <section className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <NotebookPen className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                Admin Note-Down Logbook
                {messConfig.subscriptionPlanId === 'FREE' && (
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    PRO ₹99
                  </span>
                )}
              </h2>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {filteredNotes.length} notes
            </span>
          </div>
          <div className="p-5 space-y-4">

          <form
            onSubmit={handleCreateNote}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note heading..."
                className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
              />
              <select
                value={noteCat}
                onChange={(e) => setNoteCat(e.target.value as AdminNoteCategory)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write supplier reminders, member fee promises, kitchen stock notes, or shift instructions..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notePinned}
                  onChange={(e) => setNotePinned(e.target.checked)}
                  className="rounded border-slate-300 text-[#1B5E3A]"
                />
                Pin to top
              </label>
              <button
                type="submit"
                disabled={savingNote}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingNote ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </form>

          {/* Note Filter */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder="Search notes..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={noteFilter}
              onChange={(e) => setNoteFilter(e.target.value as 'ALL' | AdminNoteCategory)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Tags</option>
              {NOTE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No saved admin notes yet. Add daily operational notes above to keep your kitchen and billing organized.
            </div>
          ) : (
            <div className="annix-list-scroll space-y-2.5 pr-1">
              {filteredNotes.map((n) => {
                const catMeta = getNoteCatMeta(n.category);
                const isEditing = editingNoteId === n.id;
                return (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      n.pinned
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                          />
                          <select
                            value={editCat}
                            onChange={(e) => setEditCat(e.target.value as AdminNoteCategory)}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                          >
                            {NOTE_CATEGORIES.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={3}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <X className="h-3 w-3" /> Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEditNote(n.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1B5E3A] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            <Check className="h-3 w-3" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.tone}`}
                              >
                                {catMeta.label}
                              </span>
                              {n.pinned && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1B5E3A] dark:text-emerald-400">
                                  <Pin className="h-3 w-3" /> Pinned
                                </span>
                              )}
                              <span className="font-mono text-[10px] text-slate-400">{n.date}</span>
                            </div>
                            <h3 className="mt-1 text-xs font-bold text-slate-900 dark:text-white">{n.title}</h3>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleTogglePin(n)}
                              className="rounded-md p-1 text-slate-400 hover:text-[#1B5E3A] dark:hover:text-emerald-400 cursor-pointer"
                              title={n.pinned ? 'Unpin note' : 'Pin note'}
                            >
                              {n.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(n.id);
                                setEditTitle(n.title);
                                setEditContent(n.content);
                                setEditCat(n.category);
                              }}
                              className="rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              title="Edit note"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteNote(n.id)}
                              className="rounded-md p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {n.content}
                        </p>
                        <p className="text-[10px] text-slate-400">Logged by {n.createdBy}</p>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>
      </div>
    </div>
  );
};

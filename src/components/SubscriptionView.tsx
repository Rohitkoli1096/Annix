import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  CreditCard,
  FileText,
  Printer,
  QrCode,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatINR, formatShortDate } from '../lib/api.ts';
import { OfficialReceiptModal } from './OfficialReceiptModal.tsx';
import type {
  MessConfigPublic,
  SeatStats,
  SubscriptionBillingCycle,
  SubscriptionOrderRecord,
  SubscriptionPlanCatalogItem,
  SubscriptionPlanId,
} from '../types.ts';

interface SubscriptionResponse {
  messConfig: MessConfigPublic;
  seatStats: SeatStats;
  plans: SubscriptionPlanCatalogItem[];
  orders: SubscriptionOrderRecord[];
  razorpayConfigured: boolean;
  razorpayMode?: 'live' | 'unconfigured';
  billingUpiId: string;
}

interface UpiQrPayload {
  upiId: string;
  upiUri: string;
  qrDataUrl: string;
  pricing: {
    plan: SubscriptionPlanCatalogItem;
    billingCycle: SubscriptionBillingCycle;
    baseAmountInr: number;
    gstAmountInr: number;
    totalAmountInr: number;
    durationDays: number;
  };
}

interface SubscriptionViewProps {
  messConfig: MessConfigPublic;
  seatStats: SeatStats;
  preselectedPlan?: SubscriptionPlanId | null;
  preselectedCycle?: SubscriptionBillingCycle | null;
  onRefresh: () => Promise<void>;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

async function ensureRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export const SubscriptionView: React.FC<SubscriptionViewProps> = ({
  messConfig,
  seatStats,
  preselectedPlan,
  preselectedCycle,
  onRefresh,
}) => {
  const [data, setData] = useState<SubscriptionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [billingCycle, setBillingCycle] = useState<SubscriptionBillingCycle>(
    preselectedCycle || messConfig.subscriptionBillingCycle || 'MONTHLY'
  );
  const [checkoutPlan, setCheckoutPlan] = useState<'PRO' | 'ENTERPRISE' | null>(
    preselectedPlan === 'ENTERPRISE' ? 'ENTERPRISE' : preselectedPlan === 'PRO' ? 'PRO' : null
  );
  const [upiQr, setUpiQr] = useState<UpiQrPayload | null>(null);
  const [upiQrError, setUpiQrError] = useState('');
  const [utrOrRef, setUtrOrRef] = useState('');
  const [proofBase64, setProofBase64] = useState('');
  const [payingRazorpay, setPayingRazorpay] = useState(false);
  const [submittingUpi, setSubmittingUpi] = useState(false);
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [invoiceModal, setInvoiceModal] = useState<SubscriptionOrderRecord | null>(null);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SubscriptionResponse>('/api/subscription');
      setData(res);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load subscription catalog.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSubscription();
  }, [loadSubscription]);

  useEffect(() => {
    if (!checkoutPlan) {
      setUpiQr(null);
      setUpiQrError('');
      return;
    }
    let active = true;
    setUpiQrError('');
    void apiFetch<UpiQrPayload>(
      `/api/subscription/upi-qr?planId=${checkoutPlan}&billingCycle=${billingCycle}`
    )
      .then((res) => {
        if (active) setUpiQr(res);
      })
      .catch((err) => {
        if (active) {
          setUpiQr(null);
          setUpiQrError(err instanceof Error ? err.message : 'Unable to generate billing UPI QR.');
        }
      });
    return () => {
      active = false;
    };
  }, [checkoutPlan, billingCycle]);

  const activePlanId: SubscriptionPlanId = data?.messConfig.subscriptionPlanId || messConfig.subscriptionPlanId || 'FREE';

  const handleRazorpayCheckout = async (planId: 'PRO' | 'ENTERPRISE') => {
    setPayingRazorpay(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        order: { id: string; amount: number; currency: string; keyId: string };
        messName: string;
        pricing: { plan: SubscriptionPlanCatalogItem; totalAmountInr: number };
      }>('/api/subscription/create-order', {
        method: 'POST',
        body: JSON.stringify({ planId, billingCycle }),
      });

      const loaded = await ensureRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setStatusMsg({ type: 'err', text: 'Failed to load Razorpay Checkout SDK.' });
        return;
      }

      const rzp = new window.Razorpay({
        key: res.order.keyId,
        amount: res.order.amount,
        currency: res.order.currency,
        name: 'Annix Subscriptions',
        description: `${res.pricing.plan.name} (${billingCycle})`,
        order_id: res.order.id,
        prefill: {
          name: messConfig.name,
        },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiFetch('/api/subscription/verify', {
              method: 'POST',
              body: JSON.stringify({
                ...resp,
                planId,
                billingCycle,
              }),
            });
            setCheckoutPlan(null);
            await Promise.all([loadSubscription(), onRefresh()]);
            setStatusMsg({
              type: 'ok',
              text: `${res.pricing.plan.name} activated! Unlimited member seats unlocked and tax invoice issued.`,
            });
          } catch (err) {
            setStatusMsg({
              type: 'err',
              text: err instanceof Error ? err.message : 'Subscription verification failed.',
            });
          }
        },
        theme: { color: '#1B5E3A' },
      });
      rzp.open();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not initiate Razorpay checkout.',
      });
    } finally {
      setPayingRazorpay(false);
    }
  };

  const handleUpiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setSubmittingUpi(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ order: SubscriptionOrderRecord }>('/api/subscription/upi-order', {
        method: 'POST',
        body: JSON.stringify({
          planId: checkoutPlan,
          billingCycle,
          utrOrRef,
          proofImageBase64: proofBase64 || undefined,
        }),
      });
      setUtrOrRef('');
      setProofBase64('');
      setCheckoutPlan(null);
      await loadSubscription();
      setStatusMsg({
        type: 'ok',
        text: `UPI transfer proof submitted (${res.order.receiptNumber}). Your billing record is logged with status PENDING_VERIFICATION.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit UPI order.',
      });
    } finally {
      setSubmittingUpi(false);
    }
  };

  const handleVerifyUpiOrder = async (orderId: string, action: 'APPROVE' | 'REJECT') => {
    setVerifyingOrderId(orderId);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ order: SubscriptionOrderRecord }>(
        `/api/subscription/orders/${encodeURIComponent(orderId)}/verify`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action }),
        }
      );
      await loadSubscription();
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text:
          action === 'APPROVE'
            ? `Subscription ${res.order.receiptNumber} approved and activated.`
            : `Subscription order ${res.order.receiptNumber} rejected.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update subscription order.',
      });
    } finally {
      setVerifyingOrderId(null);
    }
  };

  const plans = data?.plans ?? [];
  const orders = data?.orders ?? [];

  const getPricingPreview = (plan: SubscriptionPlanCatalogItem) => {
    const base = billingCycle === 'ANNUAL' ? plan.annualPriceInr : plan.monthlyPriceInr;
    const gst = Math.round(base * 0.18);
    return { base, gst, total: base + gst };
  };

  return (
    <div className="space-y-6">
      {/* Current Subscription Summary Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-teal-700 dark:text-emerald-400">Annix Billing &amp; Plan</span>
              <span aria-hidden="true">·</span>
              <span>{messConfig.name}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {activePlanId === 'ENTERPRISE'
                  ? 'Campus Scale Plan'
                  : activePlanId === 'PRO'
                    ? 'Annix Pro Plan'
                    : 'Community Starter (Free Tier)'}
              </h1>
              <span className="font-mono text-xs font-semibold text-teal-700 dark:text-emerald-400">
                {activePlanId === 'FREE' ? 'Active · ₹0/mo' : `Active · ${data?.messConfig.subscriptionBillingCycle || 'MONTHLY'}`}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              Active member seats:{' '}
              <strong className="text-slate-900 dark:text-white font-mono">
                {seatStats.activeCount}
                {seatStats.subscriptionTier === 'FREE' ? ` / ${seatStats.freeSeatLimit}` : ' (Unlimited)'}
              </strong>
              {data?.messConfig.subscriptionExpiresAt && activePlanId !== 'FREE' && (
                <>
                  {' '}
                  · Valid until <span className="font-mono">{formatShortDate(data.messConfig.subscriptionExpiresAt.slice(0, 10))}</span>
                </>
              )}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <div className="w-56 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    seatStats.atLimit ? 'bg-rose-600' : seatStats.nearLimit ? 'bg-[#F96E2A]' : 'bg-[#1B5E3A]'
                  }`}
                  style={{
                    width: `${
                      seatStats.subscriptionTier === 'FREE'
                        ? Math.min(100, Math.round((seatStats.activeCount / Math.max(1, seatStats.freeSeatLimit)) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Gateway:{' '}
                {data?.razorpayConfigured ? 'RAZORPAY LIVE' : 'DIRECT UPI'}
              </span>
            </div>
          </div>

          {/* Monthly / Annual Billing Toggle */}
          <div className="grid grid-cols-2 sm:inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 w-full lg:w-auto lg:self-center">
            <button
              type="button"
              onClick={() => setBillingCycle('MONTHLY')}
              className={`rounded-lg px-3 sm:px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                billingCycle === 'MONTHLY'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('ANNUAL')}
              className={`rounded-lg px-3 sm:px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                billingCycle === 'ANNUAL'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Annual <span className="text-teal-700 dark:text-emerald-400 ml-1">Save 17%</span>
            </button>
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

      {/* 3-Tier Plan Comparison Grid */}
      {loading && plans.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {plans.map((plan) => {
            const isCurrent = activePlanId === plan.id;
            const pricing = getPricingPreview(plan);
            const isPaidPlan = plan.id === 'PRO' || plan.id === 'ENTERPRISE';
            const isSelected = checkoutPlan === plan.id;

            return (
              <div
                key={plan.id}
                className={`rounded-xl border bg-white dark:bg-slate-900 p-6 flex flex-col justify-between transition-colors ${
                  plan.highlighted || isSelected
                    ? 'border-teal-600 ring-1 ring-teal-600/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">{plan.name}</h2>
                    {isCurrent ? (
                      <span className="text-xs font-semibold text-teal-700 dark:text-emerald-400">Active Plan</span>
                    ) : plan.highlighted ? (
                      <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">Recommended</span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 min-h-[32px]">{plan.tagline}</p>

                  <div className="mt-5 pb-5 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {pricing.base === 0 ? '₹0' : formatINR(pricing.base)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {pricing.base === 0
                          ? 'forever'
                          : billingCycle === 'ANNUAL'
                            ? '/ year + 18% GST'
                            : '/ month + 18% GST'}
                      </span>
                    </div>
                    {pricing.base > 0 && (
                      <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        Total with 18% GST: {formatINR(pricing.total)}
                      </p>
                    )}
                    <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {plan.seatLimit ? `Up to ${plan.seatLimit} active members` : 'Unlimited active members'}
                    </p>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="h-4 w-4 text-teal-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                  {!isPaidPlan ? (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {isCurrent ? 'Included Free Workspace Tier' : 'Community Base Tier'}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCheckoutPlan(plan.id as 'PRO' | 'ENTERPRISE')}
                      className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 dark:bg-slate-800 text-white'
                          : plan.highlighted
                            ? 'bg-teal-700 text-white hover:bg-teal-800'
                            : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      {isCurrent ? `Extend / Renew ${plan.name}` : `Select ${plan.name}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Tier Capability Matrix */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Real Plan Capability Matrix
          </h2>
        </div>
        <div className="annix-table-scroll">
          <table className="annix-excel-table text-left text-xs">
            <thead>
              <tr className="text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-5 font-semibold annix-sticky-col min-w-[260px]">Enforced Platform Service</th>
                <th className="py-2.5 px-4 font-semibold min-w-[140px]">Starter Free (₹0)</th>
                <th className="py-2.5 px-4 font-semibold text-[#1B5E3A] dark:text-emerald-400 min-w-[150px]">Annix Pro (₹99/mo)</th>
                <th className="py-2.5 px-4 font-semibold text-orange-600 dark:text-orange-400 min-w-[170px]">Campus Scale (₹299/mo)</th>
              </tr>
            </thead>
            <tbody className="text-slate-700 dark:text-slate-300">
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">Active Member Seats</td>
                <td className="py-2.5 px-4 font-mono">Up to {seatStats.freeSeatLimit}</td>
                <td className="py-2.5 px-4 font-mono font-semibold">Unlimited</td>
                <td className="py-2.5 px-4 font-mono font-semibold">Unlimited</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">Counter &amp; Kitchen Staff Accounts</td>
                <td className="py-2.5 px-4 font-mono">Up to 2</td>
                <td className="py-2.5 px-4 font-mono font-semibold">Unlimited</td>
                <td className="py-2.5 px-4 font-mono font-semibold">Unlimited</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">Lunch/Dinner QR Attendance, Ratings &amp; UPI Receipts</td>
                <td className="py-2.5 px-4">Included</td>
                <td className="py-2.5 px-4">Included</td>
                <td className="py-2.5 px-4">Included</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">Pantry Inventory, Admin Notes &amp; Custom QR Rotate</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4 text-[#1B5E3A] dark:text-emerald-400 font-semibold">Unlocked</td>
                <td className="py-2.5 px-4 text-[#1B5E3A] dark:text-emerald-400 font-semibold">Unlocked</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">AI Menu Planner, Demand Forecast &amp; Excel (.xlsx) Export</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4 text-[#1B5E3A] dark:text-emerald-400 font-semibold">Unlocked</td>
                <td className="py-2.5 px-4 text-[#1B5E3A] dark:text-emerald-400 font-semibold">Unlocked</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">Real Email Dispatch (Welcome, Fee Dues &amp; Meal OFF)</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4 text-orange-600 dark:text-orange-400 font-semibold">Unlocked</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">WhatsApp Alerts, Auto IST AI Ops &amp; Margin Digest</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4 text-orange-600 dark:text-orange-400 font-semibold">Unlocked</td>
              </tr>
              <tr className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-2.5 px-5 font-medium annix-sticky-col">GST Tax Invoice (SAC 998314)</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4">CGST 9% + SGST 9%</td>
                <td className="py-2.5 px-4">CGST 9% + SGST 9%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Checkout Workspace Panel */}
      {checkoutPlan && (
        <section className="rounded-xl border border-teal-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <p className="text-xs font-semibold text-teal-700 dark:text-emerald-400">Secure Plan Activation</p>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Complete Checkout — {checkoutPlan === 'ENTERPRISE' ? 'Campus Scale' : 'Annix Pro'} ({billingCycle})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutPlan(null)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close checkout"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Order Summary + Razorpay Instant */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 p-4 space-y-2.5 text-sm">
                <p className="text-xs font-bold text-slate-900 dark:text-white">Order &amp; GST Summary</p>
                {(() => {
                  const selected = plans.find((p) => p.id === checkoutPlan);
                  const pricing = upiQr?.pricing || (selected ? getPricingPreview(selected) : null);
                  const base = upiQr?.pricing ? upiQr.pricing.baseAmountInr : pricing ? (pricing as { base: number }).base : 0;
                  const gst = upiQr?.pricing ? upiQr.pricing.gstAmountInr : pricing ? (pricing as { gst: number }).gst : 0;
                  const total = upiQr?.pricing ? upiQr.pricing.totalAmountInr : pricing ? (pricing as { total: number }).total : 0;
                  return (
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          {checkoutPlan === 'ENTERPRISE' ? 'Campus Scale' : 'Annix Pro'} ({billingCycle})
                        </span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(base)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">CGST (9% · SAC 998314)</span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(Math.floor(gst / 2))}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">SGST (9% · SAC 998314)</span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(gst - Math.floor(gst / 2))}</span>
                      </div>
                      <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between text-sm font-bold text-slate-900 dark:text-white">
                        <span>Total Payable</span>
                        <span className="font-mono tabular-nums">{formatINR(total)}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                        Coverage: {billingCycle === 'ANNUAL' ? '365 days' : '30 days'} · Instant seat cap lift upon verification
                      </p>
                    </div>
                  );
                })()}
              </div>

              <button
                type="button"
                disabled={payingRazorpay || !data?.razorpayConfigured}
                onClick={() => void handleRazorpayCheckout(checkoutPlan)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                <CreditCard className="h-4 w-4" />
                {data?.razorpayConfigured
                  ? payingRazorpay
                    ? 'Opening Razorpay Checkout...'
                    : 'Pay Instantly via Razorpay (Card / UPI / NetBanking)'
                  : 'Razorpay Keys Unset — Complete via UPI Transfer on Right'}
              </button>

              {!data?.razorpayConfigured && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Configure <span className="font-mono">RAZORPAY_KEY_ID</span> and{' '}
                  <span className="font-mono">RAZORPAY_KEY_SECRET</span> on the server to enable instant automated Razorpay card/UPI checkout, or submit a Direct UPI UTR transfer on the right.
                </p>
              )}
            </div>

            {/* Direct UPI / Bank Transfer Checkout */}
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">Direct UPI / Bank Transfer</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Scan the billing QR or pay via VPA and log your UTR reference for invoice activation.
                  </p>
                </div>
                <QrCode className="h-4 w-4 text-slate-400 shrink-0" />
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
                {upiQr?.qrDataUrl ? (
                  <img
                    src={upiQr.qrDataUrl}
                    alt="Subscription UPI Payment QR"
                    className="h-32 w-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
                  />
                ) : (
                  <div className="h-32 w-32 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-center text-[11px] text-rose-600 dark:text-rose-400 p-2 shrink-0">
                    {upiQrError || 'Configure MESSMATE_BILLING_UPI or Payment QR UPI ID in Settings'}
                  </div>
                )}

                <div className="text-xs space-y-1.5 min-w-0">
                  <p className="text-slate-700 dark:text-slate-200">
                    <strong>Billing UPI ID:</strong>{' '}
                    <span className="font-mono select-all">{upiQr?.upiId || data?.billingUpiId || 'Not configured'}</span>
                  </p>
                  {upiQr?.pricing && (
                    <p className="font-mono font-semibold text-teal-700 dark:text-emerald-400 tabular-nums">
                      Exact Amount: {formatINR(upiQr.pricing.totalAmountInr)}
                    </p>
                  )}
                  {upiQr?.upiUri && (
                    <a
                      href={upiQr.upiUri}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B]"
                    >
                      Open in UPI App
                    </a>
                  )}
                </div>
              </div>

              <form onSubmit={handleUpiSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={utrOrRef}
                    onChange={(e) => setUtrOrRef(e.target.value)}
                    placeholder="12-digit UTR / Bank Ref No."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{proofBase64 ? 'Receipt Screenshot Attached ✓' : 'Attach Payment Screenshot'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') setProofBase64(reader.result);
                        };
                        reader.readAsDataURL(file);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={submittingUpi || utrOrRef.trim().length < 6}
                  className="w-full min-h-[40px] rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-50 cursor-pointer"
                >
                  {submittingUpi ? 'Logging Subscription Order...' : 'Submit Subscription Payment Proof'}
                </button>
              </form>
            </div>
          </div>
        </section>
      )}

      {/* Subscription Orders & GST Tax Invoices */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Subscription Orders &amp; Tax Invoices
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Download or print official GST subscription receipts for your hostel or institution accounts.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />
            18% GST Compliant
          </span>
        </div>

        {orders.length === 0 ? (
          <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">
            No paid subscription orders yet. You are currently on the Community Starter free tier (up to 30 active members).
          </p>
        ) : (
          <>
            <div className="annix-table-scroll">
              <table className="annix-excel-table text-left text-xs">
                <thead>
                  <tr className="text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[160px]">Receipt No</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[190px]">Plan &amp; Cycle</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[180px]">Method / Ref</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[130px]">Total (incl. GST)</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[125px]">Status</th>
                    <th className="py-2.5 px-4 text-right font-semibold min-w-[155px]">Invoice</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-white annix-sticky-col">{ord.receiptNumber}</td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-semibold text-slate-900 dark:text-white">{ord.planName}</p>
                        <p className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                          {ord.billingCycle} · {ord.validFrom.slice(0, 10)} → {ord.validUntil.slice(0, 10)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300">
                        {ord.method} {ord.utrOrRef || ord.razorpayPaymentId ? `· ${ord.utrOrRef || ord.razorpayPaymentId}` : ''}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatINR(ord.totalAmountInr)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            ord.status === 'ACTIVE'
                              ? 'text-[#1B5E3A] dark:text-emerald-400'
                              : ord.status === 'REJECTED'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {ord.status === 'ACTIVE' && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {ord.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {ord.status === 'PENDING_VERIFICATION' && (
                            <>
                              <button
                                type="button"
                                disabled={verifyingOrderId === ord.id}
                                onClick={() => void handleVerifyUpiOrder(ord.id, 'APPROVE')}
                                className="inline-flex items-center gap-1 rounded-md bg-[#1B5E3A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-50 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={verifyingOrderId === ord.id}
                                onClick={() => void handleVerifyUpiOrder(ord.id, 'REJECT')}
                                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setInvoiceModal(ord)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Printer className="h-3.5 w-3.5" /> Tax Invoice
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
              <span>
                Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{orders.length}</strong> subscription order(s)
              </span>
              <span className="font-mono text-[11px]">Locked header &amp; receipt column</span>
            </div>
          </>
        )}
      </section>

      {/* Official Cryptographic GST Tax Invoice Modal */}
      {invoiceModal && (
        <OfficialReceiptModal
          mode="SUBSCRIPTION"
          order={invoiceModal}
          messName={messConfig.name}
          onClose={() => setInvoiceModal(null)}
        />
      )}
    </div>
  );
};

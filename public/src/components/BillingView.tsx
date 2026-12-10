import React, { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  Download,
  FileText,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, resolveApiUrl } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import { exportMonthlyLedgerPdf } from '../lib/pdf.ts';
import { OfficialReceiptModal } from './OfficialReceiptModal.tsx';
import { RealQrScanner } from './RealQrScanner.tsx';
import type {
  AttendanceRecord,
  ExtraCharge,
  InvoiceRecord,
  MessConfigPublic,
  PaymentQrConfig,
  PaymentRecord,
  PublicUser,
  QrScanEventResult,
} from '../types.ts';

interface BillingViewProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  currentMonthIST: string;
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  members: PublicUser[];
  attendance?: AttendanceRecord[];
  invoices: InvoiceRecord[];
  extras: ExtraCharge[];
  payments: PaymentRecord[];
  razorpayConfigured: boolean;
  onRefresh: () => Promise<void>;
}

interface PaymentQrResponse {
  paymentQr: PaymentQrConfig;
  upiUri: string;
  generatedUpiQrDataUrl: string;
  amountPrefill: number;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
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

export const BillingView: React.FC<BillingViewProps> = ({
  user,
  messConfig,
  selectedMonth,
  onMonthChange,
  members,
  attendance = [],
  invoices,
  extras,
  payments,
  razorpayConfigured,
  onRefresh,
}) => {
  const isAdmin = user.role === 'ADMIN';
  const [exportingPdf, setExportingPdf] = useState(false);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [paymentQrData, setPaymentQrData] = useState<PaymentQrResponse | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [verifyScannerOpen, setVerifyScannerOpen] = useState(false);
  const [verifyScannerBusy, setVerifyScannerBusy] = useState(false);
  const [verifiedReceiptBanner, setVerifiedReceiptBanner] = useState<QrScanEventResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [quickShareLinks, setQuickShareLinks] = useState<
    Array<{ memberName: string; memberCode: string; amountDue: number; href: string; label: string }>
  >([]);

  // Member proof submission state
  const [proofAmount, setProofAmount] = useState('');
  const [proofUtr, setProofUtr] = useState('');
  const [proofImageBase64, setProofImageBase64] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);
  const [payingRazorpay, setPayingRazorpay] = useState(false);

  // Admin Extra Charge Modal
  const [showExtraModal, setShowExtraModal] = useState(false);
  const [extraMemberId, setExtraMemberId] = useState('');
  const [extraDesc, setExtraDesc] = useState('');
  const [extraAmount, setExtraAmount] = useState('');

  // Admin Offline Payment Modal
  const [offlineModalMemberId, setOfflineModalMemberId] = useState<string | null>(null);
  const [offlineAmount, setOfflineAmount] = useState('');
  const [offlineMethod, setOfflineMethod] = useState<'CASH' | 'UPI_QR'>('CASH');
  const [offlineRef, setOfflineRef] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  const loadPaymentQr = async () => {
    try {
      const res = await apiFetch<PaymentQrResponse>(`/api/qr/payment?month=${selectedMonth}`);
      setPaymentQrData(res);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load Mess Payment QR configuration.',
      });
    }
  };

  useEffect(() => {
    void loadPaymentQr();
  }, [selectedMonth, invoices.length]);

  const activeMembers = members.filter((m) => m.role === 'MEMBER' && m.status === 'ACTIVE');
  const myInvoice = invoices.find((i) => i.memberId === user.id);

  useEffect(() => {
    if (myInvoice && myInvoice.netPayable > 0 && !proofAmount) {
      setProofAmount(String(myInvoice.netPayable));
    }
  }, [myInvoice?.netPayable]);

  const handleExportExcel = async () => {
    if (messConfig.subscriptionPlanId === 'FREE') {
      setStatusMsg({
        type: 'err',
        text: 'Excel (.xlsx) billing ledger exports require Annix Pro (₹99/mo) or Campus Scale (₹299/mo).',
      });
      return;
    }
    await exportProfessionalExcel({
      filename: `annix_billing_${selectedMonth}.xlsx`,
      messName: messConfig.name,
      sheets: [
        {
          name: 'Monthly Fee Ledger',
          title: `Monthly Fee & Rebate Ledger (${selectedMonth})`,
          subtitle: `Billing Model: ${messConfig.rebateRules.billingModel}`,
          columns: [
            { header: 'Member Name', key: 'memberName', width: 24 },
            { header: 'Month', key: 'month', width: 12 },
            { header: 'Base Fee', key: 'baseFee', format: 'currency', sumTotal: true },
            { header: 'Rebate Days', key: 'rebateDays', format: 'number', sumTotal: true },
            { header: 'Rebate Credit', key: 'rebateAmount', format: 'currency', sumTotal: true },
            { header: 'Extras', key: 'extrasTotal', format: 'currency', sumTotal: true },
            { header: 'Carry Forward', key: 'carryForwardApplied', format: 'currency', sumTotal: true },
            { header: 'Verified Paid', key: 'paidTotal', format: 'currency', sumTotal: true },
            { header: 'Net Payable', key: 'netPayable', format: 'currency', sumTotal: true },
            { header: 'Status', key: 'status', format: 'status', width: 14 },
            { header: 'Locked', key: 'locked', width: 10 },
          ],
          rows: invoices.map((inv) => ({
            memberName: inv.memberName || inv.memberId,
            month: inv.month,
            baseFee: inv.baseFee,
            rebateDays: inv.rebateDays,
            rebateAmount: inv.rebateAmount,
            extrasTotal: inv.extrasTotal,
            carryForwardApplied: inv.carryForwardApplied,
            paidTotal: inv.paidTotal,
            netPayable: inv.netPayable,
            status: inv.status,
            locked: inv.locked ? 'YES' : 'NO',
          })),
        },
        {
          name: 'Payments & Receipts',
          title: `Payments & Official Receipts (${selectedMonth})`,
          subtitle: 'Verified Razorpay, UPI QR, and Cash Collections',
          columns: [
            { header: 'Receipt No', key: 'receiptNumber', width: 20 },
            { header: 'Member Name', key: 'memberName', width: 24 },
            { header: 'Month', key: 'month', width: 12 },
            { header: 'Method', key: 'method', width: 14 },
            { header: 'Reference / UTR', key: 'ref', width: 22 },
            { header: 'Amount Paid', key: 'amount', format: 'currency', sumTotal: true },
            { header: 'Status', key: 'status', format: 'status', width: 20 },
            { header: 'Logged At', key: 'createdAt', width: 16 },
          ],
          rows: payments.map((p) => ({
            receiptNumber: p.receiptNumber,
            memberName: p.memberName || p.memberId,
            month: p.month,
            method: p.method,
            ref: p.utrOrRef || p.razorpayPaymentId || '—',
            amount: p.amount,
            status: p.status,
            createdAt: p.createdAt.slice(0, 10),
          })),
        },
      ],
    });
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setStatusMsg(null);
    try {
      await exportMonthlyLedgerPdf({
        messConfig,
        month: selectedMonth,
        members,
        attendance,
        invoices,
        extras,
        payments,
        generatedBy: user.name,
        memberOnlyId: user.role === 'MEMBER' ? user.id : undefined,
      });
      setStatusMsg({
        type: 'ok',
        text: `Monthly Attendance & Meal Billing Ledger PDF (${selectedMonth}) downloaded.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to generate PDF ledger.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleRazorpayPay = async (targetMemberId: string) => {
    setPayingRazorpay(true);
    setStatusMsg(null);
    try {
      const { order, invoice } = await apiFetch<{
        order: { id: string; amount: number; currency: string; keyId: string };
        invoice: InvoiceRecord;
      }>('/api/payments/razorpay/create-order', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth, memberId: targetMemberId }),
      });

      const ok = await loadRazorpayScript();
      if (!ok || !window.Razorpay) {
        setStatusMsg({ type: 'err', text: 'Failed to load Razorpay Checkout script.' });
        return;
      }

      const targetMember = members.find((m) => m.id === targetMemberId) || user;
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: messConfig.name,
        description: `Mess Fee (${selectedMonth})`,
        order_id: order.id,
        prefill: {
          name: targetMember.name,
          email: targetMember.email,
          contact: targetMember.phone || undefined,
        },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiFetch('/api/payments/razorpay/verify', {
              method: 'POST',
              body: JSON.stringify({
                ...resp,
                month: selectedMonth,
                amount: invoice.netPayable,
                memberId: targetMemberId,
              }),
            });
            await onRefresh();
            setStatusMsg({ type: 'ok', text: 'Payment verified via Razorpay and receipt generated.' });
          } catch (err) {
            setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Verification failed.' });
          }
        },
        theme: { color: '#1B5E3A' },
      });
      rzp.open();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to start Razorpay checkout.' });
    } finally {
      setPayingRazorpay(false);
    }
  };

  const handleProofFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofImageBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingProof(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/payments/submit-proof', {
        method: 'POST',
        body: JSON.stringify({
          month: selectedMonth,
          amount: Number(proofAmount),
          utrOrRef: proofUtr,
          proofImageBase64: proofImageBase64 || undefined,
        }),
      });
      setProofUtr('');
      setProofImageBase64('');
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: 'Payment proof submitted. Your invoice will update once the Mess Admin verifies the UTR.',
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit proof.' });
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleVerifyProof = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setSavingAction(true);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/payments/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          rejectionReason: action === 'REJECT' ? 'UTR could not be matched with bank statement.' : undefined,
        }),
      });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: `Payment proof ${action === 'APPROVE' ? 'approved' : 'rejected'}.` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setSavingAction(false);
    }
  };

  const handleAddExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/billing/extras', {
        method: 'POST',
        body: JSON.stringify({
          memberId: extraMemberId,
          description: extraDesc,
          amount: Number(extraAmount),
          date: `${selectedMonth}-01`,
        }),
      });
      setShowExtraModal(false);
      setExtraDesc('');
      setExtraAmount('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Extra charge added to member bill.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not add extra charge.' });
    } finally {
      setSavingAction(false);
    }
  };

  const handleRecordOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offlineModalMemberId) return;
    setSavingAction(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/payments/record-offline', {
        method: 'POST',
        body: JSON.stringify({
          memberId: offlineModalMemberId,
          month: selectedMonth,
          amount: Number(offlineAmount),
          method: offlineMethod,
          utrOrRef: offlineRef,
        }),
      });
      setOfflineModalMemberId(null);
      setOfflineAmount('');
      setOfflineRef('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Payment logged and receipt issued.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to log payment.' });
    } finally {
      setSavingAction(false);
    }
  };

  const handleSendWhatsAppReminders = async () => {
    setSavingAction(true);
    setStatusMsg(null);
    setQuickShareLinks([]);
    try {
      const res = await apiFetch<{
        configured: boolean;
        attempted: number;
        sent: number;
        message?: string;
        shareLinks?: Array<{ memberName: string; memberCode: string; amountDue: number; waUrl: string }>;
      }>('/api/whatsapp/send-due-reminders', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth }),
      });
      if (Array.isArray(res.shareLinks) && res.shareLinks.length > 0) {
        setQuickShareLinks(
          res.shareLinks.map((s) => ({
            memberName: s.memberName,
            memberCode: s.memberCode,
            amountDue: s.amountDue,
            href: s.waUrl,
            label: 'WhatsApp',
          }))
        );
      }
      setStatusMsg({
        type: 'ok',
        text: res.message
          ? res.message
          : `WhatsApp fee reminders: ${res.sent}/${res.attempted} sent.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Reminder dispatch failed.' });
    } finally {
      setSavingAction(false);
    }
  };

  const handleSendEmailReminders = async () => {
    setSavingAction(true);
    setStatusMsg(null);
    setQuickShareLinks([]);
    try {
      const res = await apiFetch<{
        configured: boolean;
        provider?: string;
        attempted: number;
        sent: number;
        failed?: number;
        message?: string;
        mailtoLinks?: Array<{ memberName: string; memberCode: string; amountDue: number; mailtoUrl: string }>;
      }>('/api/email/send-due-reminders', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth }),
      });
      if (Array.isArray(res.mailtoLinks) && res.mailtoLinks.length > 0) {
        setQuickShareLinks(
          res.mailtoLinks.map((m) => ({
            memberName: m.memberName,
            memberCode: m.memberCode,
            amountDue: m.amountDue,
            href: m.mailtoUrl,
            label: 'Email',
          }))
        );
      }
      setStatusMsg({
        type: 'ok',
        text: res.message
          ? res.message
          : `Email fee reminders (${res.provider || 'SMTP'}): ${res.sent}/${res.attempted} sent.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Email reminder dispatch failed.' });
    } finally {
      setSavingAction(false);
    }
  };

  const handleRecalculate = async () => {
    setSavingAction(true);
    try {
      await apiFetch('/api/billing/recalculate', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth }),
      });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: `Recalculated open invoices for ${selectedMonth} (paid locked invoices preserved).` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Recalculation failed.' });
    } finally {
      setSavingAction(false);
    }
  };

  const pendingProofs = payments.filter((p) => p.status === 'PENDING_VERIFICATION');

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center justify-between sm:justify-start gap-2.5 shrink-0">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
            Billing Month
          </label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => e.target.value && onMonthChange(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 shrink-0"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-nowrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setVerifiedReceiptBanner(null);
              setVerifyScannerOpen((prev) => !prev);
            }}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            <QrCode className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
            <span>{verifyScannerOpen ? 'Close QR' : 'Verify QR'}</span>
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-[#1B5E3A] hover:text-[#1B5E3A] dark:hover:border-emerald-500 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5 text-[#F96E2A] shrink-0" />
            <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>Export Excel</span>
            {messConfig.subscriptionPlanId === 'FREE' && (
              <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white">PRO</span>
            )}
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                disabled={savingAction}
                onClick={() => void handleRecalculate()}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                <span>Recalculate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExtraMemberId(activeMembers[0]?.id || '');
                  setShowExtraModal(true);
                }}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Extra Charge</span>
              </button>
              <button
                type="button"
                disabled={savingAction}
                onClick={() => void handleSendEmailReminders()}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Mail className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
                <span>Email Alerts</span>
              </button>
              <button
                type="button"
                disabled={savingAction}
                onClick={() => void handleSendWhatsAppReminders()}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span>WhatsApp</span>
              </button>
            </>
          )}
        </div>
      </div>

      {verifyScannerOpen && (
        <div className="max-w-lg space-y-3">
          <RealQrScanner
            compact
            paused={verifyScannerBusy}
            title="Verify Payment Receipt / Invoice QR"
            subtitle="Scan any Annix payment receipt QR or upload a receipt image."
            onClose={() => setVerifyScannerOpen(false)}
            onScan={async (decoded) => {
              if (verifyScannerBusy) return;
              setVerifyScannerBusy(true);
              setStatusMsg(null);
              try {
                const res = await apiFetch<QrScanEventResult>('/api/qr/scan-event', {
                  method: 'POST',
                  body: JSON.stringify({ qrPayload: decoded }),
                });
                setVerifiedReceiptBanner(res);
                if (res.payment) setReceiptPayment(res.payment);
              } catch (err) {
                setStatusMsg({
                  type: 'err',
                  text: err instanceof Error ? err.message : 'Receipt QR verification failed.',
                });
              } finally {
                setVerifyScannerBusy(false);
              }
            }}
          />
        </div>
      )}

      {verifiedReceiptBanner && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#1B5E3A] dark:text-emerald-400" />
            <div>
              <span className="font-bold">{verifiedReceiptBanner.title}</span>
              <span className="ml-2 text-xs opacity-90">{verifiedReceiptBanner.detail}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVerifiedReceiptBanner(null)}
            className="text-emerald-700 dark:text-emerald-300 p-1"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-teal-200 dark:border-emerald-900/50 bg-teal-50 dark:bg-emerald-950/50 text-teal-900 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex-1 min-w-0">
            <p className="leading-relaxed">{statusMsg.text}</p>
            {quickShareLinks.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {quickShareLinks.slice(0, 12).map((item, idx) => (
                  <a
                    key={`${item.memberCode}-${idx}`}
                    href={item.href}
                    target={item.label === 'WhatsApp' ? '_blank' : undefined}
                    rel={item.label === 'WhatsApp' ? 'noopener noreferrer' : undefined}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:text-emerald-300 hover:bg-teal-50 dark:hover:bg-slate-800"
                  >
                    {item.label}: {item.memberName} ({formatINR(item.amountDue)})
                  </a>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusMsg(null);
              setQuickShareLinks([]);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
            aria-label="Dismiss message"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Member Payment Checkout + Payment QR */}
      {user.role === 'MEMBER' && myInvoice && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Bill · {selectedMonth}</p>
                <h2 className="mt-0.5 font-display text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                  {formatINR(myInvoice.netPayable)}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                  myInvoice.status === 'PAID'
                    ? 'bg-teal-50 dark:bg-emerald-950/60 text-teal-800 dark:text-emerald-300 border border-teal-200 dark:border-emerald-800'
                    : myInvoice.status === 'PARTIAL'
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                {myInvoice.locked && <Lock className="h-3 w-3" />}
                {myInvoice.status}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Monthly Base Fee</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(myInvoice.baseFee)}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-teal-700 dark:text-emerald-400">Continuous-Absence Rebate ({myInvoice.rebateDays} days)</span>
                <span className="font-mono tabular-nums text-teal-700 dark:text-emerald-400">−{formatINR(myInvoice.rebateAmount)}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Extra Charges</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">+{formatINR(myInvoice.extrasTotal)}</span>
              </div>
              {myInvoice.carryForwardApplied > 0 && (
                <div className="py-2 flex justify-between">
                  <span className="text-teal-700 dark:text-emerald-400">Prepaid Carry-Forward Credit</span>
                  <span className="font-mono tabular-nums text-teal-700 dark:text-emerald-400">
                    −{formatINR(myInvoice.carryForwardApplied)}
                  </span>
                </div>
              )}
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Verified Payments</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">−{formatINR(myInvoice.paidTotal)}</span>
              </div>
            </div>

            {myInvoice.netPayable > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  disabled={payingRazorpay || !razorpayConfigured}
                  onClick={() => void handleRazorpayPay(user.id)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <CreditCard className="h-4 w-4" />
                  {razorpayConfigured
                    ? payingRazorpay
                      ? 'Opening Razorpay...'
                      : `Pay ${formatINR(myInvoice.netPayable)} via Razorpay`
                    : 'Razorpay Unavailable (Use UPI QR on the right)'}
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Pay via Mess Payment QR</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  QR v{paymentQrData?.paymentQr.version ?? messConfig.paymentQr.version} ·{' '}
                  {paymentQrData?.paymentQr.payeeName || messConfig.name}
                </p>
              </div>
              <QrCode className="h-5 w-5 text-slate-400" />
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 p-4">
              {paymentQrData?.paymentQr.imageUrl ? (
                <img
                  src={resolveApiUrl(paymentQrData.paymentQr.imageUrl)}
                  alt="Mess UPI Payment QR"
                  className="h-40 w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white object-contain p-1 shrink-0"
                />
              ) : paymentQrData?.generatedUpiQrDataUrl ? (
                <img
                  src={paymentQrData.generatedUpiQrDataUrl}
                  alt="Dynamic Mess UPI QR"
                  className="h-40 w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1.5 shrink-0"
                />
              ) : (
                <div className="h-36 w-36 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex items-center justify-center text-xs text-slate-400 text-center p-3 shrink-0">
                  Mess Admin has not uploaded a Payment QR yet
                </div>
              )}

              <div className="text-xs space-y-1.5 min-w-0">
                <p className="text-slate-700 dark:text-slate-200">
                  <strong>UPI ID:</strong>{' '}
                  <span className="font-mono select-all">
                    {paymentQrData?.paymentQr.upiId || 'Not configured yet'}
                  </span>
                </p>
                {paymentQrData && paymentQrData.amountPrefill > 0 && (
                  <p className="text-teal-800 dark:text-emerald-400 font-medium">
                    Prefilled Amount: <span className="font-mono">{formatINR(paymentQrData.amountPrefill)}</span>
                  </p>
                )}
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {paymentQrData?.paymentQr.instructions || messConfig.paymentQr.instructions}
                </p>
                {paymentQrData?.upiUri && (
                  <a
                    href={paymentQrData.upiUri}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] mt-1"
                  >
                    Open in UPI App
                  </a>
                )}
              </div>
            </div>

            {myInvoice.netPayable > 0 && (
              <form onSubmit={handleSubmitProof} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Submit UPI Payment Proof (UTR)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    required
                    min={1}
                    value={proofAmount}
                    onChange={(e) => setProofAmount(e.target.value)}
                    placeholder="Amount Paid (INR)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    required
                    value={proofUtr}
                    onChange={(e) => setProofUtr(e.target.value)}
                    placeholder="12-digit UTR / Transaction Ref"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{proofImageBase64 ? 'Screenshot attached ✓' : 'Attach screenshot (optional)'}</span>
                    <input type="file" accept="image/*" onChange={handleProofFileChange} className="hidden" />
                  </label>
                  <button
                    type="submit"
                    disabled={submittingProof}
                    className="rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                  >
                    {submittingProof ? 'Submitting...' : 'Submit UTR Proof'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      )}

      {/* Admin Pending Payment Proof Queue */}
      {isAdmin && pendingProofs.length > 0 && (
        <section className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/30 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-amber-200/80 dark:border-amber-900/50 bg-amber-100/60 dark:bg-amber-950/50">
            <h3 className="font-display text-base font-bold text-amber-950 dark:text-amber-200">
              Pending UTR Payment Proofs ({pendingProofs.length})
            </h3>
          </div>
          <div className="annix-list-scroll px-5 divide-y divide-amber-200/70 dark:divide-amber-900/40">
            {pendingProofs.map((p) => (
              <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {p.memberName} · <span className="font-mono">{formatINR(p.amount)}</span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                    UTR: {p.utrOrRef} · Month: {p.month}
                    {p.proofImageUrl && (
                      <>
                        {' · '}
                        <a href={resolveApiUrl(p.proofImageUrl)} target="_blank" rel="noreferrer" className="text-[#1B5E3A] dark:text-emerald-400 underline">
                          View Screenshot
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => void handleVerifyProof(p.id, 'APPROVE')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => void handleVerifyProof(p.id, 'REJECT')}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Invoices Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {isAdmin ? `Monthly Billing & Rebates (${selectedMonth})` : 'Invoice Breakdown & Streaks'}
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
              Tap a row to inspect absence streaks &amp; rebates.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
            {invoices.length} total
          </span>
        </div>

        {invoices.length === 0 ? (
          <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">No invoices generated for {selectedMonth} yet.</p>
        ) : (
          <>
            <div className="annix-table-scroll">
              <table className="annix-excel-table text-left text-xs">
                <thead>
                  <tr className="text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[210px]">Member</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[100px]">Base</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[105px]">Rebate</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[100px]">Extras</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[100px]">Paid</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[115px]">Net Payable</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[100px]">Status</th>
                    {isAdmin && <th className="py-2.5 px-4 text-right font-semibold min-w-[130px]">Record Pay</th>}
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => {
                    const isOpen = expandedInvoiceId === inv.id;
                    const memberExtras = extras.filter((e) => e.memberId === inv.memberId);
                    const memberDisplay = inv.memberName || 'Member';
                    return (
                      <React.Fragment key={inv.id}>
                        <tr
                          onClick={() => setExpandedInvoiceId(isOpen ? null : inv.id)}
                          className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-white annix-sticky-col">
                            <div className="flex items-center gap-2.5">
                              <span className="h-7 w-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 font-display text-[11px] font-extrabold flex items-center justify-center shrink-0">
                                {memberDisplay.slice(0, 1).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <span className="block font-semibold text-slate-900 dark:text-white">{memberDisplay}</span>
                                <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                  {inv.streaks.length} streak(s) · {inv.rebateDays} rebate day(s)
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(inv.baseFee)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1B5E3A] dark:text-emerald-400">
                            −{formatINR(inv.rebateAmount)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">+{formatINR(inv.extrasTotal)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(inv.paidTotal)}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatINR(inv.netPayable)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                inv.status === 'PAID'
                                  ? 'text-[#1B5E3A] dark:text-emerald-400'
                                  : inv.status === 'PARTIAL'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {inv.locked && <Lock className="h-3 w-3" />}
                              {inv.status}
                            </span>
                          </td>
                          {isAdmin && (
                            <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              {inv.netPayable > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOfflineModalMemberId(inv.memberId);
                                    setOfflineAmount(String(inv.netPayable));
                                  }}
                                  className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                                >
                                  Log Cash/UPI
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400 dark:text-slate-500">Settled</span>
                              )}
                            </td>
                          )}
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/70 dark:bg-slate-800/50">
                            <td colSpan={isAdmin ? 8 : 7} className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                              <div>
                                <strong>Qualifying Absence Streaks:</strong>{' '}
                                {inv.streaks.length === 0 ? (
                                  <span className="text-slate-500 dark:text-slate-400">None meeting threshold this month.</span>
                                ) : (
                                  <ul className="mt-1 space-y-1 list-disc pl-4 font-mono">
                                    {inv.streaks.map((s, idx) => (
                                      <li key={idx}>
                                        {s.startDate} to {s.endDate} ({s.totalAbsentDays} continuous absent days →{' '}
                                        {s.daysAllocatedToMonth} day(s) allocated to {inv.month} = −{formatINR(s.amountInMonth)})
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                              {memberExtras.length > 0 && (
                                <div>
                                  <strong>Extra Charges:</strong>{' '}
                                  {memberExtras.map((e) => `${e.description} (${formatINR(e.amount)})`).join(' · ')}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
              <span>
                Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{invoices.length}</strong> member ledgers ({selectedMonth})
              </span>
              <span className="font-mono text-[11px]">Locked header &amp; member column</span>
            </div>
          </>
        )}
      </section>

      {/* Payment Receipts History */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Payment Receipts &amp; History</h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{payments.length} receipts</span>
        </div>
        {payments.length === 0 ? (
          <p className="p-5 text-sm text-slate-500 dark:text-slate-400">No payments logged yet.</p>
        ) : (
          <div className="annix-list-scroll px-5 divide-y divide-slate-100 dark:divide-slate-800">
            {payments.map((p) => (
              <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">
                    {p.memberName} · <span className="font-mono">{formatINR(p.amount)}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {p.receiptNumber} · {p.method} · {p.month}
                    {p.utrOrRef ? ` · Ref: ${p.utrOrRef}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-xs font-semibold ${
                      p.status === 'VERIFIED'
                        ? 'text-[#1B5E3A] dark:text-emerald-400'
                        : p.status === 'REJECTED'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {p.status}
                  </span>
                  {p.status === 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() => setReceiptPayment(p)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" /> Receipt
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Extra Charge Modal */}
      {showExtraModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Add Extra Charge</h3>
            <form onSubmit={handleAddExtra} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Member</label>
                <select
                  required
                  value={extraMemberId}
                  onChange={(e) => setExtraMemberId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.roomOrHostel || m.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={extraDesc}
                  onChange={(e) => setExtraDesc(e.target.value)}
                  placeholder="e.g., 2 Guest Meals / Special Sweet Box"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Amount (INR)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={extraAmount}
                  onChange={(e) => setExtraAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExtraModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAction}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  Add Charge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offline Cash/UPI Payment Modal */}
      {offlineModalMemberId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Record Cash / Offline UPI Payment</h3>
            <form onSubmit={handleRecordOffline} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Method</label>
                <select
                  value={offlineMethod}
                  onChange={(e) => setOfflineMethod(e.target.value as 'CASH' | 'UPI_QR')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI_QR">Direct UPI Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Amount Received (INR)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={offlineAmount}
                  onChange={(e) => setOfflineAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Reference / Note (Optional)</label>
                <input
                  type="text"
                  value={offlineRef}
                  onChange={(e) => setOfflineRef(e.target.value)}
                  placeholder="Receipt book # or UTR"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOfflineModalMemberId(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAction}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  Save &amp; Issue Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Cryptographic Receipt Modal */}
      {receiptPayment && (
        <OfficialReceiptModal
          mode="PAYMENT"
          payment={receiptPayment}
          messName={messConfig.name}
          memberCode={members.find((m) => m.id === receiptPayment.memberId)?.memberCode}
          invoice={invoices.find((i) => i.memberId === receiptPayment.memberId && i.month === receiptPayment.month)}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </div>
  );
};

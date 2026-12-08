import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Image as ImageIcon,
  Printer,
  QrCode,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { InvoiceRecord, PaymentRecord, SubscriptionOrderRecord } from '../types';

type OfficialReceiptModalProps =
  | {
      mode: 'PAYMENT';
      payment: PaymentRecord;
      messName: string;
      memberName?: string;
      memberCode?: string;
      memberHostel?: string;
      invoice?: InvoiceRecord;
      onClose: () => void;
    }
  | {
      mode: 'SUBSCRIPTION';
      order: SubscriptionOrderRecord;
      messName: string;
      onClose: () => void;
    };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const OfficialReceiptModal: React.FC<OfficialReceiptModalProps> = (props) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [loadingQr, setLoadingQr] = useState(true);
  const [qrError, setQrError] = useState('');
  const [downloadingPng, setDownloadingPng] = useState(false);

  const isPayment = props.mode === 'PAYMENT';
  const docId = isPayment ? props.payment.id : props.order.id;
  const docNumber = isPayment ? props.payment.receiptNumber : props.order.receiptNumber;
  const isVerified = isPayment
    ? props.payment.status === 'VERIFIED'
    : props.order.status === 'ACTIVE';
  const isPending = isPayment
    ? props.payment.status === 'PENDING_VERIFICATION'
    : props.order.status === 'PENDING_VERIFICATION';

  useEffect(() => {
    let active = true;
    setLoadingQr(true);
    setQrError('');
    const endpoint = isPayment
      ? `/api/payments/${encodeURIComponent(docId)}/receipt-qr`
      : `/api/subscription/orders/${encodeURIComponent(docId)}/invoice-qr`;

    apiFetch<{ qrDataUrl: string }>(endpoint)
      .then((res) => {
        if (active) setQrDataUrl(res.qrDataUrl || '');
      })
      .catch((err) => {
        if (active) {
          setQrDataUrl('');
          setQrError(err instanceof Error ? err.message : 'Unable to load signed verification QR.');
        }
      })
      .finally(() => {
        if (active) setLoadingQr(false);
      });

    return () => {
      active = false;
    };
  }, [docId, isPayment]);

  const handleDownloadHtml = () => {
    const issuedDate = isPayment
      ? new Date(props.payment.verifiedAt || props.payment.createdAt).toLocaleString('en-IN')
      : new Date(props.order.verifiedAt || props.order.createdAt).toLocaleString('en-IN');

    const title = isPayment ? `Annix Receipt ${docNumber}` : `Annix Tax Invoice ${docNumber}`;

    const rowsHtml = isPayment
      ? `
        <tr><td>Member</td><td>${escapeHtml(props.memberName || props.payment.memberName || 'Mess Member')}${props.memberCode ? ` (${escapeHtml(props.memberCode)})` : ''}</td></tr>
        ${props.memberHostel ? `<tr><td>Room / Hostel</td><td>${escapeHtml(props.memberHostel)}</td></tr>` : ''}
        <tr><td>Billing Month</td><td>${escapeHtml(props.payment.month)}</td></tr>
        <tr><td>Payment Method</td><td>${escapeHtml(props.payment.method)}</td></tr>
        <tr><td>Reference / ID</td><td>${escapeHtml(props.payment.razorpayPaymentId || props.payment.utrOrRef || props.payment.id)}</td></tr>
        ${
          props.invoice
            ? `<tr><td>Base Plan Fee</td><td>INR ${props.invoice.baseFee.toLocaleString('en-IN')}</td></tr>
               <tr><td>Attendance Rebate (${props.invoice.rebateDays} rebate days)</td><td>-INR ${props.invoice.rebateAmount.toLocaleString('en-IN')}</td></tr>
               <tr><td>Extras & Guest Plates</td><td>INR ${props.invoice.extrasTotal.toLocaleString('en-IN')}</td></tr>`
            : ''
        }
        <tr class="total"><td>Amount Paid</td><td>INR ${props.payment.amount.toLocaleString('en-IN')}</td></tr>
      `
      : `
        <tr><td>Organization</td><td>${escapeHtml(props.messName)}</td></tr>
        <tr><td>Plan & Cycle</td><td>${escapeHtml(props.order.planName)} (${escapeHtml(props.order.billingCycle)})</td></tr>
        <tr><td>SAC Code</td><td>998314 (SaaS & Kitchen Management)</td></tr>
        <tr><td>Base Price</td><td>INR ${props.order.baseAmountInr.toLocaleString('en-IN')}</td></tr>
        <tr><td>CGST (9%)</td><td>INR ${Math.floor(props.order.gstAmountInr / 2).toLocaleString('en-IN')}</td></tr>
        <tr><td>SGST (9%)</td><td>INR ${Math.ceil(props.order.gstAmountInr / 2).toLocaleString('en-IN')}</td></tr>
        <tr><td>Validity Window</td><td>${escapeHtml(new Date(props.order.validFrom).toLocaleDateString('en-IN'))} – ${escapeHtml(new Date(props.order.validUntil).toLocaleDateString('en-IN'))}</td></tr>
        <tr><td>Payment Ref</td><td>${escapeHtml(props.order.razorpayPaymentId || props.order.utrOrRef || props.order.method)}</td></tr>
        <tr class="total"><td>Total Paid (incl. GST)</td><td>INR ${props.order.totalAmountInr.toLocaleString('en-IN')}</td></tr>
      `;

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;background:#f7f6f1;color:#0f172a;padding:32px;margin:0}
  .sheet{max-width:680px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:18px;padding:32px;box-shadow:0 12px 30px rgba(15,23,42,.08)}
  .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #e2e8f0;padding-bottom:18px;margin-bottom:20px}
  .brand{font-size:22px;font-weight:800;color:#1b5e3a}
  .sub{font-size:12px;color:#64748b;margin-top:4px}
  .badge{display:inline-block;padding:6px 12px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;background:${isVerified ? '#d1fae5' : '#fef3c7'};color:${isVerified ? '#065f46' : '#92400e'}}
  table{width:100%;border-collapse:collapse;margin-top:12px}
  td{padding:10px 6px;border-bottom:1px solid #f1f5f9;font-size:14px}
  td:last-child{text-align:right;font-weight:600}
  tr.total td{font-size:17px;font-weight:800;color:#1b5e3a;border-top:2px solid #cbd5e1;border-bottom:none;padding-top:14px}
  .verify-box{margin-top:24px;padding:16px;border-radius:14px;background:#f8fafc;border:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:16px}
  .qr{width:108px;height:108px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;padding:4px}
  .foot{margin-top:22px;font-size:11px;color:#64748b;text-align:center}
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="brand">${escapeHtml(props.messName)}</div>
        <div class="sub">${isPayment ? 'Official Mess Fee Payment Receipt' : 'Annix Commercial Tax Invoice'} · #${escapeHtml(docNumber)}</div>
        <div class="sub">Issued: ${escapeHtml(issuedDate)}</div>
      </div>
      <span class="badge">${isVerified ? 'Cryptographically Verified' : isPending ? 'Pending Verification' : 'Rejected'}</span>
    </div>
    <table>${rowsHtml}</table>
    <div class="verify-box">
      <div>
        <div style="font-size:13px;font-weight:700;color:#0f172a">Authenticity Verification QR</div>
        <div style="font-size:12px;color:#475569;margin-top:4px">Scan inside Annix Admin or Member scanner to confirm live ledger verification.</div>
      </div>
      ${qrDataUrl ? `<img class="qr" src="${qrDataUrl}" alt="Verification QR" />` : ''}
    </div>
    <div class="foot">Annix · Handcrafted by Rohit Koli (rohitkoli97p@gmail.com)</div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docNumber}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = async () => {
    if (downloadingPng) return;
    setDownloadingPng(true);
    try {
      const issuedDate = isPayment
        ? new Date(props.payment.verifiedAt || props.payment.createdAt).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })
        : new Date(props.order.verifiedAt || props.order.createdAt).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          });

      const rows: Array<{ label: string; value: string; accent?: 'green' }> = isPayment
        ? [
            {
              label: 'Member',
              value: `${props.memberName || props.payment.memberName || 'Mess Member'}${props.memberCode ? ` (${props.memberCode})` : ''}`,
            },
            ...(props.memberHostel ? [{ label: 'Room / Hostel', value: props.memberHostel }] : []),
            { label: 'Billing Cycle', value: props.payment.month },
            {
              label: 'Payment Method',
              value:
                props.payment.method === 'RAZORPAY'
                  ? 'Razorpay Online'
                  : props.payment.method === 'UPI_QR'
                    ? 'UPI QR Transfer'
                    : 'Cash Counter',
            },
            {
              label: 'Transaction Ref / UTR',
              value: props.payment.razorpayPaymentId || props.payment.utrOrRef || props.payment.id,
            },
            ...(props.invoice
              ? [
                  {
                    label: 'Monthly Base Plan Fee',
                    value: `INR ${props.invoice.baseFee.toLocaleString('en-IN')}`,
                  },
                  {
                    label: `Rebate Applied (${props.invoice.rebateDays} days)`,
                    value: `-INR ${props.invoice.rebateAmount.toLocaleString('en-IN')}`,
                    accent: 'green' as const,
                  },
                  {
                    label: 'Extras & Guest Plates',
                    value: `INR ${props.invoice.extrasTotal.toLocaleString('en-IN')}`,
                  },
                ]
              : []),
            ...(props.payment.verifiedBy
              ? [{ label: 'Verified By', value: props.payment.verifiedBy }]
              : []),
          ]
        : [
            { label: 'Organization', value: props.messName },
            {
              label: 'Plan & Cycle',
              value: `${props.order.planName} (${props.order.billingCycle})`,
            },
            { label: 'SAC Code', value: '998314 (SaaS & Mess Platform)' },
            {
              label: 'Validity Window',
              value: `${new Date(props.order.validFrom).toLocaleDateString('en-IN', { dateStyle: 'medium' })} - ${new Date(props.order.validUntil).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`,
            },
            {
              label: 'Base Subscription Fee',
              value: `INR ${props.order.baseAmountInr.toLocaleString('en-IN')}`,
            },
            {
              label: 'CGST (9%)',
              value: `INR ${Math.floor(props.order.gstAmountInr / 2).toLocaleString('en-IN')}`,
            },
            {
              label: 'SGST (9%)',
              value: `INR ${(props.order.gstAmountInr - Math.floor(props.order.gstAmountInr / 2)).toLocaleString('en-IN')}`,
            },
            {
              label: `Payment Ref (${props.order.method})`,
              value: props.order.razorpayPaymentId || props.order.utrOrRef || props.order.id,
            },
          ];

      const width = 1080;
      const rowHeight = 58;
      const headerHeight = 200;
      const statusHeight = 72;
      const totalBoxHeight = 90;
      const qrBoxHeight = 200;
      const footerHeight = 80;
      const height =
        headerHeight + statusHeight + rows.length * rowHeight + totalBoxHeight + qrBoxHeight + footerHeight + 90;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      // Page background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      // Brand header gradient
      const grad = ctx.createLinearGradient(0, 0, width, headerHeight);
      grad.addColorStop(0, '#13462B');
      grad.addColorStop(1, '#1B5E3A');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, headerHeight);

      ctx.fillStyle = '#A7F3D0';
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        isPayment ? 'OFFICIAL FEE PAYMENT RECEIPT' : 'GST TAX INVOICE · SAC 998314',
        56,
        58
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
      ctx.fillText(props.messName, 56, 114);

      ctx.fillStyle = '#D1FAE5';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(`#${docNumber}`, 56, 158);

      // Status strip
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, headerHeight, width, statusHeight);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, headerHeight + statusHeight);
      ctx.lineTo(width, headerHeight + statusHeight);
      ctx.stroke();

      const badgeLabel = isVerified
        ? 'CRYPTOGRAPHICALLY VERIFIED'
        : isPending
          ? 'PENDING VERIFICATION'
          : 'REJECTED';
      ctx.fillStyle = isVerified ? '#D1FAE5' : isPending ? '#FEF3C7' : '#FFE4E6';
      roundRect(56, headerHeight + 16, 360, 40, 20);
      ctx.fill();
      ctx.fillStyle = isVerified ? '#065F46' : isPending ? '#92400E' : '#9F1239';
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(badgeLabel, 78, headerHeight + 43);

      ctx.fillStyle = '#475569';
      ctx.font = '20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`Issued: ${issuedDate}`, width - 56, headerHeight + 43);
      ctx.textAlign = 'left';

      // Rows table
      let cursorY = headerHeight + statusHeight + 44;
      rows.forEach((row) => {
        ctx.fillStyle = '#64748B';
        ctx.font = '22px system-ui, -apple-system, sans-serif';
        ctx.fillText(row.label, 56, cursorY);

        ctx.fillStyle = row.accent === 'green' ? '#047857' : '#0F172A';
        ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(row.value.slice(0, 44), width - 56, cursorY);
        ctx.textAlign = 'left';

        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(56, cursorY + 18);
        ctx.lineTo(width - 56, cursorY + 18);
        ctx.stroke();
        cursorY += rowHeight;
      });

      // Total highlight box
      cursorY += 12;
      ctx.fillStyle = '#ECFDF5';
      roundRect(56, cursorY, width - 112, totalBoxHeight, 18);
      ctx.fill();
      ctx.strokeStyle = '#A7F3D0';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        isPayment ? 'Amount Paid' : 'Total Paid (incl. 18% GST)',
        86,
        cursorY + 54
      );
      ctx.fillStyle = '#1B5E3A';
      ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      const totalVal = isPayment ? props.payment.amount : props.order.totalAmountInr;
      ctx.fillText(`INR ${totalVal.toLocaleString('en-IN')}`, width - 86, cursorY + 57);
      ctx.textAlign = 'left';

      // Verification QR card
      cursorY += totalBoxHeight + 28;
      ctx.fillStyle = '#F8FAFC';
      roundRect(56, cursorY, width - 112, qrBoxHeight, 20);
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.stroke();

      ctx.fillStyle = '#1B5E3A';
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
      ctx.fillText('HMAC-Signed Authenticity Verification QR', 86, cursorY + 58);

      ctx.fillStyle = '#475569';
      ctx.font = '20px system-ui, -apple-system, sans-serif';
      ctx.fillText('Scan inside Annix Admin or Member scanner to confirm', 86, cursorY + 98);
      ctx.fillText('live ledger authenticity & zero-tamper payment record.', 86, cursorY + 128);

      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('Annix · Handcrafted by Rohit Koli', 86, cursorY + 168);

      if (qrDataUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            ctx.fillStyle = '#FFFFFF';
            roundRect(width - 240, cursorY + 20, 160, 160, 14);
            ctx.fill();
            ctx.drawImage(img, width - 232, cursorY + 28, 144, 144);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = qrDataUrl;
        });
      }

      // Footer
      ctx.fillStyle = '#94A3B8';
      ctx.font = '18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Annix Official Ledger Document · ${docNumber} · rohitkoli97p@gmail.com`,
        width / 2,
        height - 34
      );
      ctx.textAlign = 'left';

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) return;
      const pngUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${docNumber}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(pngUrl);
    } finally {
      setDownloadingPng(false);
    }
  };

  const cgst = !isPayment ? Math.floor(props.order.gstAmountInr / 2) : 0;
  const sgst = !isPayment ? props.order.gstAmountInr - cgst : 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0">
      <div className="w-full max-w-xl rounded-3xl bg-white text-slate-900 border border-slate-200 shadow-2xl overflow-hidden my-auto print:shadow-none print:border-slate-300">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#13462B] to-[#1B5E3A] text-white px-6 py-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              {isPayment ? <Receipt className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200">
                {isPayment ? 'Official Fee Payment Receipt' : 'GST Tax Invoice · SAC 998314'}
              </p>
              <h3 className="text-lg font-extrabold tracking-tight mt-0.5">{props.messName}</h3>
              <p className="text-xs font-mono text-emerald-100/90 mt-0.5">#{docNumber}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors print:hidden"
            aria-label="Close receipt modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Ribbon */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
              isVerified
                ? 'bg-emerald-100 text-emerald-800'
                : isPending
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800'
            }`}
          >
            {isVerified ? (
              <BadgeCheck className="w-3.5 h-3.5" />
            ) : isPending ? (
              <Clock className="w-3.5 h-3.5" />
            ) : (
              <X className="w-3.5 h-3.5" />
            )}
            {isPayment
              ? props.payment.status === 'VERIFIED'
                ? 'Verified & Settled'
                : props.payment.status === 'PENDING_VERIFICATION'
                  ? 'Pending Admin Verification'
                  : 'Rejected'
              : props.order.status === 'ACTIVE'
                ? 'Active & Paid Invoice'
                : props.order.status === 'PENDING_VERIFICATION'
                  ? 'Pending Admin Approval'
                  : 'Rejected'}
          </span>
          <span className="text-xs font-medium text-slate-500">
            {new Date(
              isPayment
                ? props.payment.verifiedAt || props.payment.createdAt
                : props.order.verifiedAt || props.order.createdAt
            ).toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </span>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {isPayment ? (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Member</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {props.memberName || props.payment.memberName || 'Mess Member'}
                  </p>
                  {(props.memberCode || props.memberHostel) && (
                    <p className="text-xs font-mono text-emerald-700 mt-0.5">
                      {[props.memberCode, props.memberHostel].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Method & Month</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {props.payment.method === 'RAZORPAY'
                      ? 'Razorpay Online'
                      : props.payment.method === 'UPI_QR'
                        ? 'UPI QR Transfer'
                        : 'Cash Counter'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">Cycle: {props.payment.month}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-sm">
                {props.invoice && (
                  <>
                    <div className="flex justify-between px-4 py-2.5 text-slate-600">
                      <span>Monthly Base Plan Fee</span>
                      <span className="font-semibold text-slate-900">
                        ₹{props.invoice.baseFee.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5 text-emerald-700">
                      <span>Rebate Applied ({props.invoice.rebateDays} rebate days)</span>
                      <span className="font-semibold">
                        −₹{props.invoice.rebateAmount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-2.5 text-slate-600">
                      <span>Extras & Guest Meals</span>
                      <span className="font-semibold text-slate-900">
                        ₹{props.invoice.extrasTotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </>
                )}
                {(props.payment.razorpayPaymentId || props.payment.utrOrRef) && (
                  <div className="flex justify-between px-4 py-2.5 text-xs text-slate-500">
                    <span>Transaction Ref / UTR</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {props.payment.razorpayPaymentId || props.payment.utrOrRef}
                    </span>
                  </div>
                )}
                {props.payment.verifiedBy && (
                  <div className="flex justify-between px-4 py-2.5 text-xs text-slate-500">
                    <span>Verified By</span>
                    <span className="font-semibold text-slate-800">{props.payment.verifiedBy}</span>
                  </div>
                )}
                <div className="flex justify-between items-center px-4 py-3.5 bg-emerald-50/70 rounded-b-2xl">
                  <span className="font-bold text-slate-900">Amount Recorded</span>
                  <span className="text-xl font-extrabold text-[#1B5E3A]">
                    ₹{props.payment.amount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Plan & Cycle</p>
                  <p className="font-bold text-slate-900 mt-0.5">{props.order.planName}</p>
                  <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                    {props.order.billingCycle} Subscription
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Validity Window</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {new Date(props.order.validFrom).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Until {new Date(props.order.validUntil).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-sm">
                <div className="flex justify-between px-4 py-2.5 text-slate-600">
                  <span>Subscription Base Amount (SAC 998314)</span>
                  <span className="font-semibold text-slate-900">
                    ₹{props.order.baseAmountInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5 text-slate-600">
                  <span>CGST (9%)</span>
                  <span className="font-semibold text-slate-900">₹{cgst.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5 text-slate-600">
                  <span>SGST (9%)</span>
                  <span className="font-semibold text-slate-900">₹{sgst.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5 text-xs text-slate-500">
                  <span>Payment Reference ({props.order.method})</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {props.order.razorpayPaymentId || props.order.utrOrRef || props.order.id}
                  </span>
                </div>
                <div className="flex justify-between items-center px-4 py-3.5 bg-emerald-50/70 rounded-b-2xl">
                  <span className="font-bold text-slate-900">Total Paid (incl. 18% GST)</span>
                  <span className="text-xl font-extrabold text-[#1B5E3A]">
                    ₹{props.order.totalAmountInr.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Signed Verification QR Block */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B5E3A]">
                <ShieldCheck className="w-4 h-4" />
                HMAC-Signed Verification QR
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Scan this QR using any Annix Counter or Member Scanner to verify ledger authenticity in real time.
              </p>
              <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Zero-tamper ledger proof · Handcrafted by Rohit Koli
              </p>
            </div>
            <div className="h-24 w-24 shrink-0 rounded-xl bg-white border border-emerald-200 p-1.5 flex items-center justify-center">
              {loadingQr ? (
                <QrCode className="w-8 h-8 text-slate-300" />
              ) : qrDataUrl ? (
                <img src={qrDataUrl} alt={`Verification QR ${docNumber}`} className="w-full h-full object-contain" />
              ) : (
                <span className="text-[10px] text-center font-medium text-rose-600 leading-tight px-1">
                  {qrError || 'QR unavailable'}
                </span>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1 print:hidden">
            <button
              type="button"
              disabled={downloadingPng}
              onClick={() => void handleDownloadPng()}
              className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] hover:bg-[#154b2e] disabled:opacity-60 text-white text-xs font-bold px-4 transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              {downloadingPng ? 'Rendering PNG...' : 'Download PNG Image'}
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 text-[#1B5E3A] text-xs font-bold px-4 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Receipt (.html)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold px-4 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print / PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { OAuth2Client } from 'google-auth-library';
import nodemailer from 'nodemailer';
import QRCode from 'qrcode';
import type { EmailLogRecord, WhatsAppLogRecord } from '../src/types.ts';
import { UPLOADS_DIR } from './db.ts';

export async function generateQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 360,
    margin: 2,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount?: number;
  note?: string;
}): string {
  const q = new URLSearchParams({
    pa: params.upiId,
    pn: params.payeeName || 'Annix Mess',
    cu: 'INR',
  });
  if (params.amount && params.amount > 0) {
    q.set('am', params.amount.toFixed(2));
  }
  if (params.note) {
    q.set('tn', params.note);
  }
  return `upi://pay?${q.toString()}`;
}

export function isRazorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
}

export function getRazorpayKeyMode(): 'live' | 'unconfigured' {
  if (!isRazorpayConfigured()) return 'unconfigured';
  return 'live';
}

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; keyId: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }

  const amountPaise = Math.max(100, Math.round(params.amountInr * 100));
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: params.receipt.slice(0, 40),
      payment_capture: 1,
      notes: params.notes ?? {},
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText}`);
  }

  const order = (await response.json()) as { id: string; amount: number; currency: string };
  return {
    id: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId,
  };
}

export interface RazorpayPaymentEntity {
  id: string;
  order_id?: string;
  amount: number; // paise
  currency: string;
  status: string;
  method?: string;
  notes?: Record<string, string>;
}

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPaymentEntity> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId.trim())}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Basic ${authHeader}`,
      },
    }
  );
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay payment lookup failed (${response.status}): ${errText}`);
  }
  return (await response.json()) as RazorpayPaymentEntity;
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(params.signature.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function verifyAndFetchRazorpayCapture(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  expectedPurpose?: 'MESS_FEE' | 'PRO_UPGRADE';
  expectedMemberId?: string;
  expectedPlanId?: string;
  expectedBillingCycle?: string;
}): Promise<{ amountInr: number; payment: RazorpayPaymentEntity }> {
  if (
    !verifyRazorpayPaymentSignature({
      orderId: params.orderId,
      paymentId: params.paymentId,
      signature: params.signature,
    })
  ) {
    throw new Error('Invalid Razorpay payment signature.');
  }

  let payment = await fetchRazorpayPayment(params.paymentId);
  if (payment.order_id && payment.order_id !== params.orderId) {
    throw new Error('Razorpay payment does not match the provided order ID.');
  }
  if (payment.currency && payment.currency.toUpperCase() !== 'INR') {
    throw new Error(`Unsupported payment currency "${payment.currency}".`);
  }
  if (payment.status === 'authorized') {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (keyId && keySecret) {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const capResp = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId.trim())}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ amount: payment.amount, currency: payment.currency || 'INR' }),
        }
      );
      if (!capResp.ok) {
        const capErr = await capResp.text();
        throw new Error(`Razorpay live payment capture failed (${capResp.status}): ${capErr}`);
      }
      payment = (await capResp.json()) as RazorpayPaymentEntity;
    }
  }
  if (payment.status !== 'captured') {
    throw new Error(`Razorpay payment status is "${payment.status}" and cannot be credited.`);
  }

  const notes = payment.notes ?? {};
  if (params.expectedPurpose && notes.purpose && notes.purpose !== params.expectedPurpose) {
    throw new Error('Payment order purpose mismatch.');
  }
  if (params.expectedMemberId && notes.memberId && notes.memberId !== params.expectedMemberId) {
    throw new Error('Payment order member mismatch.');
  }
  if (params.expectedPlanId && notes.planId && notes.planId !== params.expectedPlanId) {
    throw new Error('Subscription plan mismatch for Razorpay order.');
  }
  if (params.expectedBillingCycle && notes.billingCycle && notes.billingCycle !== params.expectedBillingCycle) {
    throw new Error('Subscription billing cycle mismatch for Razorpay order.');
  }

  const amountInr = Math.round((payment.amount || 0) / 100);
  if (amountInr <= 0) {
    throw new Error('Captured Razorpay payment amount must be positive.');
  }

  return { amountInr, payment };
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

export async function saveImageAsset(
  dataUrl: string,
  folderPrefix: string
): Promise<{ url: string; storage: 'cloudinary' | 'local' }> {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Invalid image format. Only PNG, JPEG, or WebP base64 images are accepted.');
  }
  const mime = match[1].toLowerCase();
  const base64Data = match[2];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.byteLength > 4 * 1024 * 1024) {
    throw new Error('Image exceeds maximum 4 MB upload limit.');
  }

  if (isCloudinaryConfigured()) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME!.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY!.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET!.trim();
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `messmate/${folderPrefix}`;
    const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(toSign).digest('hex');

    const form = new FormData();
    form.append('file', dataUrl);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('signature', signature);

    const resp = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Cloudinary upload failed (${resp.status}): ${text}`);
    }
    const json = (await resp.json()) as { secure_url: string };
    return { url: json.secure_url, storage: 'cloudinary' };
  }

  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const filename = `${folderPrefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(targetPath, buffer);
  return { url: `/api/uploads/${filename}`, storage: 'local' };
}

export async function verifyGoogleIdToken(idToken: string): Promise<{
  sub: string;
  email: string;
  name: string;
}> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error('GOOGLE_OAUTH_NOT_CONFIGURED');
  }
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.email || !payload.sub || payload.email_verified !== true) {
    throw new Error('Google account email is missing or not verified.');
  }
  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name || payload.email.split('@')[0],
  };
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_API_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
}

export async function sendWhatsAppMessage(params: {
  recipientPhone: string;
  memberName: string;
  event: string;
  message: string;
}): Promise<WhatsAppLogRecord> {
  const now = new Date().toISOString();
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const cleanPhone = params.recipientPhone.replace(/[^\d]/g, '');

  if (!token || !phoneNumberId) {
    return {
      id: `wa_${crypto.randomUUID()}`,
      recipientPhone: params.recipientPhone,
      memberName: params.memberName,
      event: params.event,
      message: params.message,
      status: 'SKIPPED_NOT_CONFIGURED',
      detail: 'WHATSAPP_API_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured.',
      createdAt: now,
    };
  }

  if (cleanPhone.length < 10) {
    return {
      id: `wa_${crypto.randomUUID()}`,
      recipientPhone: params.recipientPhone,
      memberName: params.memberName,
      event: params.event,
      message: params.message,
      status: 'FAILED',
      detail: 'Invalid recipient phone number.',
      createdAt: now,
    };
  }

  const normalizedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  try {
    const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedPhone,
        type: 'text',
        text: { body: params.message },
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      return {
        id: `wa_${crypto.randomUUID()}`,
        recipientPhone: normalizedPhone,
        memberName: params.memberName,
        event: params.event,
        message: params.message,
        status: 'FAILED',
        detail: `WhatsApp API error (${resp.status}): ${errBody.slice(0, 180)}`,
        createdAt: now,
      };
    }
    return {
      id: `wa_${crypto.randomUUID()}`,
      recipientPhone: normalizedPhone,
      memberName: params.memberName,
      event: params.event,
      message: params.message,
      status: 'SENT',
      detail: 'Delivered via WhatsApp Cloud API',
      createdAt: now,
    };
  } catch (err) {
    return {
      id: `wa_${crypto.randomUUID()}`,
      recipientPhone: normalizedPhone,
      memberName: params.memberName,
      event: params.event,
      message: params.message,
      status: 'FAILED',
      detail: err instanceof Error ? err.message : 'Network error calling WhatsApp API',
      createdAt: now,
    };
  }
}

export function buildWhatsAppShareUrl(recipientPhone: string, message: string): string {
  const digits = recipientPhone.replace(/[^\d]/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildMailtoUrl(recipientEmail: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function sendPhoneOtpViaGateway(params: {
  recipientPhone: string;
  otpCode: string;
  messName: string;
  fallbackAdminEmail?: string;
}): Promise<{ deliveredViaGateway: boolean; channel: 'WHATSAPP' | 'TWILIO_SMS' | 'EMAIL' | 'NONE'; detail: string }> {
  const digits = params.recipientPhone.replace(/[^\d]/g, '');
  const e164 = digits.startsWith('91') && digits.length === 12 ? `+${digits}` : digits.length === 10 ? `+91${digits}` : `+${digits}`;
  const msg = `[${params.messName}] Your Annix Admin messaging number verification OTP is ${params.otpCode}. Valid for 10 minutes.`;

  // 1. Try Twilio SMS if configured
  const twSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twFrom = process.env.TWILIO_FROM_NUMBER?.trim();
  if (twSid && twToken && twFrom) {
    try {
      const auth = Buffer.from(`${twSid}:${twToken}`).toString('base64');
      const body = new URLSearchParams({ To: e164, From: twFrom, Body: msg });
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twSid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      if (resp.ok) {
        return { deliveredViaGateway: true, channel: 'TWILIO_SMS', detail: `OTP sent via SMS to ${e164}` };
      }
      const errTxt = await resp.text();
      return {
        deliveredViaGateway: false,
        channel: 'TWILIO_SMS',
        detail: `SMS gateway returned ${resp.status}: ${errTxt.slice(0, 140)}`,
      };
    } catch (err) {
      return {
        deliveredViaGateway: false,
        channel: 'TWILIO_SMS',
        detail: err instanceof Error ? err.message : 'SMS gateway network error',
      };
    }
  }

  // 2. Try WhatsApp Cloud API if configured
  if (isWhatsAppConfigured()) {
    const waRes = await sendWhatsAppMessage({
      recipientPhone: e164,
      memberName: 'Mess Admin',
      event: 'ADMIN_SENDER_OTP',
      message: msg,
    });
    if (waRes.status === 'SENT') {
      return { deliveredViaGateway: true, channel: 'WHATSAPP', detail: `OTP sent via WhatsApp to ${e164}` };
    }
    return { deliveredViaGateway: false, channel: 'WHATSAPP', detail: waRes.detail };
  }

  // 3. Try verified Admin Email if Email transport is configured
  if (params.fallbackAdminEmail && isEmailConfigured()) {
    const emailRes = await sendEmailMessage({
      recipientEmail: params.fallbackAdminEmail,
      recipientName: params.messName,
      event: 'ADMIN_SENDER_OTP',
      subject: `[${params.messName}] Sender Phone Verification Code`,
      text: `${msg}\n\nTarget mobile number: ${e164}`,
    });
    if (emailRes.status === 'SENT') {
      return {
        deliveredViaGateway: true,
        channel: 'EMAIL',
        detail: `OTP delivered to your verified Admin email (${params.fallbackAdminEmail})`,
      };
    }
  }

  return {
    deliveredViaGateway: false,
    channel: 'NONE',
    detail: 'No external SMS or WhatsApp gateway configured; Admin password verification available.',
  };
}

export function getEmailProvider(): 'RESEND' | 'SMTP' | 'NONE' {
  if (process.env.RESEND_API_KEY?.trim()) return 'RESEND';
  if (
    process.env.SMTP_HOST?.trim() &&
    process.env.SMTP_USER?.trim() &&
    process.env.SMTP_PASS?.trim()
  ) {
    return 'SMTP';
  }
  return 'NONE';
}

export function isEmailConfigured(): boolean {
  return getEmailProvider() !== 'NONE';
}

export async function sendEmailMessage(params: {
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  text: string;
  html?: string;
  event: string;
  replyTo?: string;
}): Promise<EmailLogRecord> {
  const now = new Date().toISOString();
  const provider = getEmailProvider();
  const toEmail = params.recipientEmail.trim().toLowerCase();
  const toName = params.recipientName?.trim() || toEmail;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    return {
      id: `eml_${crypto.randomUUID()}`,
      recipientEmail: toEmail,
      recipientName: toName,
      subject: params.subject,
      event: params.event,
      provider,
      status: 'FAILED',
      detail: 'Invalid recipient email address.',
      createdAt: now,
    };
  }

  if (provider === 'NONE') {
    return {
      id: `eml_${crypto.randomUUID()}`,
      recipientEmail: toEmail,
      recipientName: toName,
      subject: params.subject,
      event: params.event,
      provider: 'NONE',
      status: 'SKIPPED_NOT_CONFIGURED',
      detail: 'Set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS in server environment to send real emails.',
      createdAt: now,
    };
  }

  const fromAddr =
    process.env.MAIL_FROM?.trim() ||
    (provider === 'SMTP' && process.env.SMTP_USER?.includes('@')
      ? `Annix <${process.env.SMTP_USER.trim()}>`
      : 'Annix <onboarding@resend.dev>');

  if (provider === 'RESEND') {
    const apiKey = process.env.RESEND_API_KEY!.trim();
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [toEmail],
          subject: params.subject,
          text: params.text,
          html: params.html || undefined,
          reply_to: params.replyTo?.trim() || undefined,
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text();
        return {
          id: `eml_${crypto.randomUUID()}`,
          recipientEmail: toEmail,
          recipientName: toName,
          subject: params.subject,
          event: params.event,
          provider: 'RESEND',
          status: 'FAILED',
          detail: `Resend API error (${resp.status}): ${errBody.slice(0, 180)}`,
          createdAt: now,
        };
      }
      const data = (await resp.json().catch(() => ({}))) as { id?: string };
      return {
        id: `eml_${crypto.randomUUID()}`,
        recipientEmail: toEmail,
        recipientName: toName,
        subject: params.subject,
        event: params.event,
        provider: 'RESEND',
        status: 'SENT',
        detail: data.id ? `Delivered via Resend (${data.id})` : 'Delivered via Resend API',
        createdAt: now,
      };
    } catch (err) {
      return {
        id: `eml_${crypto.randomUUID()}`,
        recipientEmail: toEmail,
        recipientName: toName,
        subject: params.subject,
        event: params.event,
        provider: 'RESEND',
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'Network error calling Resend API',
        createdAt: now,
      };
    }
  }

  // SMTP via nodemailer
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || '587') || 587;
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
    const info = await transporter.sendMail({
      from: fromAddr,
      to: toEmail,
      subject: params.subject,
      text: params.text,
      html: params.html || undefined,
      replyTo: params.replyTo?.trim() || undefined,
    });
    return {
      id: `eml_${crypto.randomUUID()}`,
      recipientEmail: toEmail,
      recipientName: toName,
      subject: params.subject,
      event: params.event,
      provider: 'SMTP',
      status: 'SENT',
      detail: info.messageId ? `Delivered via SMTP (${info.messageId})` : 'Delivered via SMTP',
      createdAt: now,
    };
  } catch (err) {
    return {
      id: `eml_${crypto.randomUUID()}`,
      recipientEmail: toEmail,
      recipientName: toName,
      subject: params.subject,
      event: params.event,
      provider: 'SMTP',
      status: 'FAILED',
      detail: err instanceof Error ? err.message : 'SMTP delivery failed',
      createdAt: now,
    };
  }
}

function escapeEmailHtml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEmailDateTimeIST(isoOrDate?: string): string {
  const date = isoOrDate ? new Date(isoOrDate) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(safeDate) + ' IST'
  );
}

interface EmailTableRow {
  icon: string;
  label: string;
  valueHtml: string;
}

function renderAnnixEmailCard(params: {
  topBadge: string;
  headerIcon: string;
  title: string;
  subtitle: string;
  statusPillText: string;
  calloutHtml: string;
  rows: EmailTableRow[];
  extraBodyHtml?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  ctaCaption?: string;
  footerTitle?: string;
  footerSubline?: string;
}): string {
  const rowsHtml = params.rows
    .map((row, index) => {
      const isLast = index === params.rows.length - 1;
      const borderBottom = isLast ? 'none' : '1px solid #E2E8F0';
      const bg = index % 2 === 1 ? '#FAFCFB' : '#FFFFFF';
      return `
        <tr style="background:${bg};">
          <td style="padding:12px 16px;font-size:12.5px;font-weight:600;color:#475569;width:39%;border-bottom:${borderBottom};vertical-align:middle;">
            <span style="display:inline-block;width:20px;text-align:center;margin-right:6px;color:#64748B;font-size:13px;">${row.icon}</span>${escapeEmailHtml(row.label)}
          </td>
          <td style="padding:12px 16px;font-size:13px;color:#0F172A;border-bottom:${borderBottom};vertical-align:middle;">
            ${row.valueHtml}
          </td>
        </tr>`;
    })
    .join('');

  const ctaSection =
    params.ctaUrl && params.ctaLabel
      ? `
              <div style="margin-top:24px;text-align:center;">
                <a href="${escapeEmailHtml(params.ctaUrl)}" style="display:inline-block;background:#166534;color:#FFFFFF;text-decoration:none;font-size:13.5px;font-weight:700;padding:12px 26px;border-radius:10px;box-shadow:0 4px 12px rgba(22,101,52,0.22);">
                  ${escapeEmailHtml(params.ctaLabel)} &rarr;
                </a>
                ${
                  params.ctaCaption
                    ? `<div style="margin-top:8px;font-size:11.5px;color:#64748B;">${escapeEmailHtml(params.ctaCaption)}</div>`
                    : ''
                }
              </div>`
      : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background:#F3F5F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F3F5F4;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E2E8F0;box-shadow:0 12px 32px rgba(15,23,42,0.08);">
          <!-- Dark Green Branded Header -->
          <tr>
            <td style="background:#14532D;background-image:linear-gradient(135deg,#114224 0%,#166534 55%,#1A743E 100%);padding:26px 28px 24px;color:#FFFFFF;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="width:36px;height:36px;background:#FFFFFF;border-radius:10px;text-align:center;vertical-align:middle;font-weight:900;font-size:15px;letter-spacing:-0.04em;box-shadow:0 2px 8px rgba(0,0,0,0.16);">
                          <span style="color:#10B981;">A</span><span style="color:#0284C7;">N</span>
                        </td>
                        <td style="padding-left:10px;vertical-align:middle;">
                          <span style="font-size:19px;font-weight:800;letter-spacing:-0.02em;"><span style="color:#6EE7B7;">Ann</span><span style="color:#7DD3FC;">ix</span></span>
                        </td>
                        <td style="padding-left:10px;vertical-align:middle;">
                          <span style="display:inline-block;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.24);background:rgba(255,255,255,0.10);font-size:10px;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;color:#DCFCE7;">
                            ${escapeEmailHtml(params.topBadge)}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div style="display:inline-block;width:36px;height:36px;line-height:36px;text-align:center;border-radius:10px;border:1px solid rgba(255,255,255,0.24);background:rgba(255,255,255,0.10);font-size:16px;color:#DCFCE7;">
                      ${params.headerIcon}
                    </div>
                  </td>
                </tr>
              </table>

              <h1 style="margin:20px 0 6px;font-size:24px;font-weight:800;line-height:1.22;letter-spacing:-0.02em;color:#FFFFFF;">
                ${escapeEmailHtml(params.title)}
              </h1>
              <p style="margin:0;font-size:13.5px;line-height:1.5;color:#D1FAE5;">
                ${escapeEmailHtml(params.subtitle)}
              </p>

              <div style="margin-top:15px;">
                <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:rgba(255,255,255,0.13);border:1px solid rgba(255,255,255,0.22);font-size:11.5px;font-weight:600;color:#ECFDF5;">
                  &#10003;&nbsp; ${escapeEmailHtml(params.statusPillText)}
                </span>
              </div>
            </td>
          </tr>

          <!-- Main White Body -->
          <tr>
            <td style="padding:24px 28px 26px;background:#FFFFFF;">
              <!-- Light Green Confirmation Alert Banner -->
              <div style="background:#ECFDF5;border:1px solid #86EFAC;border-radius:10px;padding:12px 15px;margin-bottom:20px;font-size:13px;line-height:1.45;color:#14532D;">
                <span style="display:inline-block;width:18px;height:18px;line-height:18px;text-align:center;border-radius:999px;background:#16A34A;color:#FFFFFF;font-size:11px;font-weight:800;margin-right:8px;vertical-align:middle;">&#10003;</span>
                <span style="vertical-align:middle;">${params.calloutHtml}</span>
              </div>

              ${params.extraBodyHtml || ''}

              <!-- Structured 2-Column Details Table -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
                ${rowsHtml}
              </table>

              ${ctaSection}
            </td>
          </tr>

          <!-- Muted Footer -->
          <tr>
            <td style="background:#F8FAFC;padding:18px 28px;border-top:1px solid #E2E8F0;text-align:center;">
              <div style="font-size:12px;font-weight:600;color:#1E293B;">
                ${escapeEmailHtml(params.footerTitle || 'Annix Platform Automated Dispatch · Strictly isolated multi-mess operations')}
              </div>
              <div style="margin-top:5px;font-size:11px;color:#64748B;">
                ${escapeEmailHtml(params.footerSubline || 'End-to-end ledger isolation & HMAC-signed data.')}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const OWNER_NOTIFICATION_EMAIL =
  process.env.PLATFORM_OWNER_ALERT_EMAIL?.trim() || 'rohitkoli97p@gmail.com';

export async function dispatchMessRegisteredOwnerEmail(params: {
  messId: string;
  messName: string;
  adminName: string;
  adminEmail: string;
  adminPhone?: string;
  adminCode: string;
  planLabel?: string;
  portalUrl: string;
  registeredAtIST?: string;
}): Promise<EmailLogRecord | null> {
  try {
    const registeredAt = params.registeredAtIST || formatEmailDateTimeIST();
    const planLabel = params.planLabel || 'Community Starter (Free · 30 Seats)';
    const phoneDisplay = params.adminPhone?.trim() || 'Not provided';

    const subject = `[Annix] New Mess Workspace Registered — ${params.messName}`;
    const text = [
      'Annix · Platform Notification',
      'New Mess Workspace Registered',
      '',
      `System / Platform: Annix`,
      `Mess Name: ${params.messName}`,
      `Workspace ID: ${params.messId}`,
      `Admin / Manager: ${params.adminName} (${params.adminCode})`,
      `Admin Email: ${params.adminEmail}`,
      `Mobile Number: ${phoneDisplay}`,
      `Plan Tier: ${planLabel}`,
      `Registered At: ${registeredAt}`,
      `Console URL: ${params.portalUrl}`,
      '',
      '— Annix Platform Automated Dispatch',
    ].join('\n');

    const html = renderAnnixEmailCard({
      topBadge: 'PLATFORM NOTIFICATION',
      headerIcon: '&#9635;',
      title: 'New Mess Workspace Registered',
      subtitle: 'A new mess portal has been successfully provisioned on Annix.',
      statusPillText: 'Provisioned Successfully',
      calloutHtml: `<strong>${escapeEmailHtml(params.messName)}</strong> is now live on Annix &middot; Workspace ID: <span style="font-family:monospace;font-weight:700;">${escapeEmailHtml(params.messId)}</span>`,
      rows: [
        {
          icon: '&#9881;',
          label: 'System / Platform',
          valueHtml:
            '<span style="font-weight:800;"><span style="color:#10B981;">Ann</span><span style="color:#0284C7;">ix</span></span>',
        },
        {
          icon: '&#127860;',
          label: 'Mess Name',
          valueHtml: `<strong style="color:#166534;">${escapeEmailHtml(params.messName)}</strong>`,
        },
        {
          icon: '&#128187;',
          label: 'Workspace ID',
          valueHtml: `<span style="font-family:monospace;font-size:12.5px;color:#0F172A;">${escapeEmailHtml(params.messId)}</span>`,
        },
        {
          icon: '&#128100;',
          label: 'Admin / Manager',
          valueHtml: `<strong>${escapeEmailHtml(params.adminName)}</strong> <span style="font-family:monospace;color:#64748B;">(${escapeEmailHtml(params.adminCode)})</span>`,
        },
        {
          icon: '&#9993;',
          label: 'Admin Email',
          valueHtml: `<span style="color:#0F172A;font-weight:500;">${escapeEmailHtml(params.adminEmail)}</span>`,
        },
        {
          icon: '&#9742;',
          label: 'Mobile Number',
          valueHtml: `<span style="font-family:monospace;color:#0F172A;">${escapeEmailHtml(phoneDisplay)}</span>`,
        },
        {
          icon: '&#9733;',
          label: 'Plan Tier',
          valueHtml: `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#FFFBEB;border:1px solid #FDE68A;color:#B45309;font-size:12px;font-weight:700;">${escapeEmailHtml(planLabel)}</span>`,
        },
        {
          icon: '&#128197;',
          label: 'Registered At',
          valueHtml: `<span style="color:#334155;font-weight:500;">${escapeEmailHtml(registeredAt)}</span>`,
        },
      ],
      ctaLabel: 'Open Annix Console',
      ctaUrl: params.portalUrl,
      ctaCaption: 'Direct link to workspace dashboard · Admin credentials required',
    });

    return await sendEmailMessage({
      recipientEmail: OWNER_NOTIFICATION_EMAIL,
      recipientName: 'Rohit Koli (Annix)',
      replyTo: params.adminEmail,
      event: 'MESS_REGISTERED_OWNER_ALERT',
      subject,
      text,
      html,
    });
  } catch {
    return null;
  }
}

export async function dispatchMemberWelcomeCredentialsEmail(params: {
  messName: string;
  userId: string;
  memberCode: string;
  name: string;
  email: string;
  phone?: string;
  initialPassword: string;
  role: 'MEMBER' | 'STAFF';
  mealPlanLabel: string;
  roomOrHostel?: string;
  portalUrl: string;
  replyTo?: string;
  registeredAtIso?: string;
}): Promise<EmailLogRecord | null> {
  try {
    const roleLabel =
      params.role === 'STAFF'
        ? 'Mess Staff / Counter'
        : 'Mess Member (Student / Diner)';
    const roomLabel = params.roomOrHostel?.trim() || 'Not specified';
    const phoneDisplay = params.phone?.trim() || 'Not provided';
    const registeredAt = formatEmailDateTimeIST(params.registeredAtIso);
    const subject = `[Annix] Member Registration Confirmed — ${params.messName} (${params.memberCode})`;

    const text = [
      'Annix · Member Registration Confirmation',
      `Hello ${params.name},`,
      '',
      `Your registration at ${params.messName} on Annix is confirmed.`,
      '',
      '--- Registration & Login Credentials ---',
      'System / Platform: Annix',
      `Mess Name: ${params.messName}`,
      `Member Name: ${params.name}`,
      `Member / Pass ID: ${params.memberCode}`,
      `Account ID: ${params.userId}`,
      `Username (Email): ${params.email}`,
      `Password: ${params.initialPassword}`,
      `Mobile Number: ${phoneDisplay}`,
      `Role: ${roleLabel}`,
      ...(params.role === 'MEMBER' ? [`Meal Plan: ${params.mealPlanLabel}`] : []),
      `Room / Hostel: ${roomLabel}`,
      `Registered At: ${registeredAt}`,
      `Portal URL: ${params.portalUrl}`,
      '',
      'Please keep these credentials safe and update your password from Profile after signing in.',
      '',
      `— ${params.messName} · Powered by Annix`,
    ].join('\n');

    const rows: EmailTableRow[] = [
      {
        icon: '&#9881;',
        label: 'System / Platform',
        valueHtml:
          '<span style="font-weight:800;"><span style="color:#10B981;">Ann</span><span style="color:#0284C7;">ix</span></span>',
      },
      {
        icon: '&#127860;',
        label: 'Mess Name',
        valueHtml: `<strong style="color:#166534;">${escapeEmailHtml(params.messName)}</strong>`,
      },
      {
        icon: '&#128100;',
        label: 'Member Name',
        valueHtml: `<strong>${escapeEmailHtml(params.name)}</strong>`,
      },
      {
        icon: '&#127380;',
        label: 'Member / Pass ID',
        valueHtml: `<span style="display:inline-block;padding:3px 9px;border-radius:6px;background:#ECFDF5;border:1px solid #A7F3D0;font-family:monospace;font-weight:700;color:#166534;">${escapeEmailHtml(params.memberCode)}</span>`,
      },
      {
        icon: '&#128187;',
        label: 'Account ID',
        valueHtml: `<span style="font-family:monospace;font-size:12px;color:#334155;">${escapeEmailHtml(params.userId)}</span>`,
      },
      {
        icon: '&#9993;',
        label: 'Username (Email)',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#0F172A;">${escapeEmailHtml(params.email)}</span>`,
      },
      {
        icon: '&#128273;',
        label: 'Password',
        valueHtml: `<span style="display:inline-block;padding:3px 9px;border-radius:6px;background:#FFF7ED;border:1px solid #FED7AA;font-family:monospace;font-weight:700;color:#C2410C;">${escapeEmailHtml(params.initialPassword)}</span>`,
      },
      {
        icon: '&#9742;',
        label: 'Mobile Number',
        valueHtml: `<span style="font-family:monospace;color:#0F172A;">${escapeEmailHtml(phoneDisplay)}</span>`,
      },
      {
        icon: '&#128737;',
        label: 'Role',
        valueHtml: `<span style="font-weight:600;color:#0F172A;">${escapeEmailHtml(roleLabel)}</span>`,
      },
      ...(params.role === 'MEMBER'
        ? [
            {
              icon: '&#9733;',
              label: 'Meal Plan',
              valueHtml: `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#FFFBEB;border:1px solid #FDE68A;color:#B45309;font-size:12px;font-weight:700;">${escapeEmailHtml(params.mealPlanLabel)}</span>`,
            },
          ]
        : []),
      {
        icon: '&#127968;',
        label: 'Room / Hostel',
        valueHtml: `<span style="color:#0F172A;">${escapeEmailHtml(roomLabel)}</span>`,
      },
      {
        icon: '&#128197;',
        label: 'Registered At',
        valueHtml: `<span style="color:#334155;font-weight:500;">${escapeEmailHtml(registeredAt)}</span>`,
      },
    ];

    const html = renderAnnixEmailCard({
      topBadge: 'MEMBER CONFIRMATION',
      headerIcon: '&#127860;',
      title: 'Member Registration Confirmed',
      subtitle: `Welcome to ${params.messName} — your Annix dining pass and sign-in credentials are ready.`,
      statusPillText: 'Registered Successfully',
      calloutHtml: `<strong>${escapeEmailHtml(params.name)}</strong> is now active at <strong>${escapeEmailHtml(params.messName)}</strong> &middot; Pass ID: <span style="font-family:monospace;font-weight:700;">${escapeEmailHtml(params.memberCode)}</span>`,
      rows,
      ctaLabel: 'Open Annix Member Pass',
      ctaUrl: params.portalUrl,
      ctaCaption: 'Sign in with your Username & Password above · Update your password in Profile anytime',
      footerTitle: `${params.messName} · Powered by Annix Platform`,
      footerSubline: 'Private dining ledger · Keep your Pass ID and login credentials secure.',
    });

    return await sendEmailMessage({
      recipientEmail: params.email,
      recipientName: params.name,
      replyTo: params.replyTo,
      event: 'MEMBER_WELCOME',
      subject,
      text,
      html,
    });
  } catch {
    return null;
  }
}

export async function dispatchMemberTransferOtpEmail(params: {
  email: string;
  memberName: string;
  otpCode: string;
  sourceMessName: string;
  targetMessName: string;
  replyTo?: string;
}): Promise<EmailLogRecord> {
  const subject = `[Annix] Verify OTP (${params.otpCode}) to Transfer Membership to ${params.targetMessName}`;
  const text = [
    `Hello ${params.memberName},`,
    '',
    `A Mess Admin at "${params.targetMessName}" requested to register your email (${params.email}) on Annix.`,
    `Your email is currently linked with "${params.sourceMessName}".`,
    '',
    `Your 6-digit Email Verification OTP is: ${params.otpCode}`,
    'This code expires in 10 minutes.',
    '',
    'What happens once you verify this OTP:',
    `1. Your previous account in "${params.sourceMessName}" will be marked RESIGNED (all your historical attendance, billing, rebate, and receipt data remains preserved, and no new activity can be performed on it).`,
    `2. Your new active pass will be created in "${params.targetMessName}".`,
    '',
    'If you did not request this mess transfer, please ignore this email and do not share this OTP.',
    '',
    '— Annix Automated Security',
  ].join('\n');

  const otpBannerHtml = `
    <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:12px;padding:16px;text-align:center;margin-bottom:18px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#166534;">6-Digit Verification OTP</div>
      <div style="margin-top:8px;font-size:30px;font-weight:800;font-family:monospace;letter-spacing:0.22em;color:#14532D;">${escapeEmailHtml(params.otpCode)}</div>
      <div style="margin-top:6px;font-size:11.5px;color:#64748B;">Valid for 10 minutes · Do not share if you did not request this transfer</div>
    </div>`;

  const html = renderAnnixEmailCard({
    topBadge: 'SECURITY VERIFICATION',
    headerIcon: '&#128274;',
    title: 'Verify Your Mess Transfer',
    subtitle: `Confirm moving your active Annix membership from ${params.sourceMessName} to ${params.targetMessName}.`,
    statusPillText: 'OTP Verification Required',
    calloutHtml: `Authorizing transfer for <strong>${escapeEmailHtml(params.memberName)}</strong> (${escapeEmailHtml(params.email)})`,
    extraBodyHtml: otpBannerHtml,
    rows: [
      {
        icon: '&#9881;',
        label: 'System / Platform',
        valueHtml:
          '<span style="font-weight:800;"><span style="color:#10B981;">Ann</span><span style="color:#0284C7;">ix</span></span>',
      },
      {
        icon: '&#128228;',
        label: 'Previous Mess',
        valueHtml: `<strong>${escapeEmailHtml(params.sourceMessName)}</strong> &rarr; marked <span style="font-weight:700;color:#B45309;">RESIGNED</span> (past data kept, read-only)`,
      },
      {
        icon: '&#127860;',
        label: 'New Mess',
        valueHtml: `<strong style="color:#166534;">${escapeEmailHtml(params.targetMessName)}</strong> &rarr; <span style="font-weight:700;color:#16A34A;">ACTIVE</span> pass created`,
      },
      {
        icon: '&#128197;',
        label: 'Requested At',
        valueHtml: `<span style="color:#334155;">${escapeEmailHtml(formatEmailDateTimeIST())}</span>`,
      },
    ],
    footerTitle: 'Annix Platform Security · Automated OTP Dispatch',
    footerSubline: 'If you did not request this transfer, ignore this email — your current account stays active.',
  });

  return await sendEmailMessage({
    recipientEmail: params.email,
    recipientName: params.memberName,
    replyTo: params.replyTo,
    event: 'MEMBER_TRANSFER_OTP',
    subject,
    text,
    html,
  });
}

export async function dispatchPasswordRecoveryOtpEmail(params: {
  email: string;
  userName: string;
  messName: string;
  otpCode: string;
}): Promise<EmailLogRecord> {
  const subject = `[Annix] Verify Email (${params.otpCode}) — Password Recovery`;
  const text = [
    `Hello ${params.userName},`,
    '',
    `We received a password recovery request for your Annix account (${params.email}) in ${params.messName}.`,
    '',
    `Your 6-digit Email Verification Code is: ${params.otpCode}`,
    'This verification code is valid for 15 minutes.',
    '',
    'Enter this code on the Annix Sign-In screen to verify your registered email and receive your active sign-in password.',
    '',
    'If you did not request this, you can safely ignore this email — your existing password stays unchanged.',
    '',
    '— Annix Security Desk',
  ].join('\n');

  const otpBannerHtml = `
    <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:12px;padding:18px;text-align:center;margin-bottom:18px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#0E7A55;">Registered Email Verification Code</div>
      <div style="margin-top:8px;font-size:32px;font-weight:800;font-family:monospace;letter-spacing:0.24em;color:#0F172A;">${escapeEmailHtml(params.otpCode)}</div>
      <div style="margin-top:6px;font-size:11.5px;color:#64748B;">Valid for 15 minutes · Enter on the Forgot Password screen</div>
    </div>`;

  const html = renderAnnixEmailCard({
    topBadge: 'ACCOUNT VERIFICATION',
    headerIcon: '&#128272;',
    title: 'Verify Your Registered Email',
    subtitle: 'Confirm ownership of your Annix email address before login credentials are dispatched.',
    statusPillText: '6-Digit OTP Verification',
    calloutHtml: `Password recovery requested for <strong>${escapeEmailHtml(params.userName)}</strong> (${escapeEmailHtml(params.email)})`,
    extraBodyHtml: otpBannerHtml,
    rows: [
      {
        icon: '&#9881;',
        label: 'Platform',
        valueHtml:
          '<span style="font-weight:800;"><span style="color:#10B981;">Ann</span><span style="color:#0284C7;">ix</span></span>',
      },
      {
        icon: '&#127860;',
        label: 'Workspace',
        valueHtml: `<strong>${escapeEmailHtml(params.messName)}</strong>`,
      },
      {
        icon: '&#128197;',
        label: 'Requested At',
        valueHtml: `<span style="color:#334155;">${escapeEmailHtml(formatEmailDateTimeIST())}</span>`,
      },
    ],
    footerTitle: 'Annix Security Desk · One-Time Verification',
    footerSubline: 'If you did not request password recovery, ignore this email — your current password remains unchanged.',
  });

  return await sendEmailMessage({
    recipientEmail: params.email,
    recipientName: params.userName,
    event: 'PASSWORD_RECOVERY_OTP',
    subject,
    text,
    html,
  });
}

export async function dispatchPasswordRecoveryCredentialsEmail(params: {
  email: string;
  userName: string;
  messName: string;
  roleLabel: string;
  activePassword: string;
  portalUrl: string;
}): Promise<EmailLogRecord> {
  const subject = `[Annix] Your Active Sign-In Password — ${params.messName}`;
  const text = [
    `Hello ${params.userName},`,
    '',
    'Your registered email has been verified successfully on Annix.',
    '',
    '--- Verified Account Sign-In Details ---',
    `Workspace: ${params.messName}`,
    `Role: ${params.roleLabel}`,
    `Registered Email: ${params.email}`,
    `Active Sign-In Password: ${params.activePassword}`,
    `Portal Link: ${params.portalUrl}`,
    '',
    'Use the password above to sign in right away. You can update your password anytime inside your Profile settings.',
    '',
    '— Annix Security Desk',
  ].join('\n');

  const html = renderAnnixEmailCard({
    topBadge: 'EMAIL VERIFIED · PASSWORD SENT',
    headerIcon: '&#128273;',
    title: 'Your Active Sign-In Password',
    subtitle: 'Your registered email is verified. Use the active password below to sign in to Annix.',
    statusPillText: 'Verified & Active',
    calloutHtml: `Credentials verified for <strong>${escapeEmailHtml(params.userName)}</strong> in <strong>${escapeEmailHtml(params.messName)}</strong>`,
    rows: [
      {
        icon: '&#9881;',
        label: 'Platform',
        valueHtml:
          '<span style="font-weight:800;"><span style="color:#10B981;">Ann</span><span style="color:#0284C7;">ix</span></span>',
      },
      {
        icon: '&#127860;',
        label: 'Workspace',
        valueHtml: `<strong style="color:#166534;">${escapeEmailHtml(params.messName)}</strong>`,
      },
      {
        icon: '&#9993;',
        label: 'Registered Email',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#0F172A;">${escapeEmailHtml(params.email)}</span>`,
      },
      {
        icon: '&#128273;',
        label: 'Active Password',
        valueHtml: `<span style="display:inline-block;padding:4px 10px;border-radius:6px;background:#FFF7ED;border:1px solid #FED7AA;font-family:monospace;font-size:14px;font-weight:800;color:#C2410C;">${escapeEmailHtml(params.activePassword)}</span>`,
      },
      {
        icon: '&#128737;',
        label: 'Role',
        valueHtml: `<span style="font-weight:600;color:#0F172A;">${escapeEmailHtml(params.roleLabel)}</span>`,
      },
      {
        icon: '&#128197;',
        label: 'Issued At',
        valueHtml: `<span style="color:#334155;">${escapeEmailHtml(formatEmailDateTimeIST())}</span>`,
      },
    ],
    ctaLabel: 'Sign In to Annix',
    ctaUrl: params.portalUrl,
    ctaCaption: 'Sign in with your Registered Email and Active Password above · Change password anytime from Profile',
    footerTitle: 'Annix Security Desk · Verified Recovery Dispatch',
    footerSubline: 'Keep your active sign-in password private and update it from your Profile after logging in.',
  });

  return await sendEmailMessage({
    recipientEmail: params.email,
    recipientName: params.userName,
    event: 'PASSWORD_RECOVERY_SENT',
    subject,
    text,
    html,
  });
}



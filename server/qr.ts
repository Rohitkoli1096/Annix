import crypto from 'crypto';
import type { MealType } from '../src/types.ts';
import { getJwtSecret } from './auth.ts';

function canonicalJson(obj: Record<string, unknown>): string {
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const ordered: Record<string, unknown> = {};
  for (const k of sortedKeys) {
    ordered[k] = obj[k];
  }
  return JSON.stringify(ordered);
}

function getQrSigningKey(): Buffer {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update('messmate-qr-signing-key-v1')
    .digest();
}

function computeQrHmac(dataWithoutSig: Record<string, unknown>): string {
  return crypto
    .createHmac('sha256', getQrSigningKey())
    .update(canonicalJson(dataWithoutSig))
    .digest('base64url')
    .slice(0, 16);
}

export function signQrPayload(payload: Record<string, unknown>): string {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k !== 'sig' && v !== undefined) clean[k] = v;
  }
  const sig = computeQrHmac(clean);
  return JSON.stringify({ ...clean, sig });
}

export function verifySignedQrObject(parsed: Record<string, unknown>): {
  signed: boolean;
  valid: boolean;
} {
  if (typeof parsed.sig !== 'string' || !parsed.sig.trim()) {
    return { signed: false, valid: false };
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (k !== 'sig' && v !== undefined) clean[k] = v;
  }
  const expected = computeQrHmac(clean);
  const actualBuf = Buffer.from(parsed.sig.trim(), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return { signed: true, valid: false };
  }
  return {
    signed: true,
    valid: crypto.timingSafeEqual(actualBuf, expectedBuf),
  };
}

export function createDailyShiftQrPayload(params: {
  shift: MealType;
  token: string;
  version: number;
  dateIST: string;
}): string {
  return signQrPayload({
    type: 'MESSMATE_ATTENDANCE',
    shift: params.shift,
    token: params.token,
    v: params.version,
    d: params.dateIST,
  });
}

export function createMemberPassQrPayload(user: {
  id: string;
  memberCode: string;
  name: string;
}): string {
  return signQrPayload({
    type: 'MESSMATE_PASS',
    memberId: user.id,
    memberCode: user.memberCode,
    name: user.name,
  });
}

export function createParcelQrPayload(parcel: {
  id: string;
  parcelCode: string;
  date: string;
  mealType: MealType;
  memberCode: string;
}): string {
  return signQrPayload({
    type: 'MESSMATE_PARCEL',
    rsvpId: parcel.id,
    parcelCode: parcel.parcelCode,
    date: parcel.date,
    shift: parcel.mealType,
    memberCode: parcel.memberCode,
  });
}

export function createPaymentReceiptQrPayload(payment: {
  id: string;
  receiptNumber: string;
  memberId: string;
  month: string;
  amount: number;
  status: string;
}): string {
  return signQrPayload({
    type: 'MESSMATE_RECEIPT',
    paymentId: payment.id,
    receiptNumber: payment.receiptNumber,
    memberId: payment.memberId,
    month: payment.month,
    amount: payment.amount,
    status: payment.status,
  });
}

export function createSubscriptionInvoiceQrPayload(order: {
  id: string;
  receiptNumber: string;
  planId: string;
  billingCycle: string;
  totalAmountInr: number;
  status: string;
}): string {
  return signQrPayload({
    type: 'MESSMATE_SUB_INVOICE',
    orderId: order.id,
    receiptNumber: order.receiptNumber,
    planId: order.planId,
    cycle: order.billingCycle,
    total: order.totalAmountInr,
    status: order.status,
  });
}

export type ParsedQrEvent =
  | {
      kind: 'ATTENDANCE';
      token: string;
      shift?: MealType;
      version?: number;
      signed: boolean;
      signatureValid: boolean;
    }
  | {
      kind: 'MEMBER_PASS';
      memberCode: string;
      memberId?: string;
      signed: boolean;
      signatureValid: boolean;
    }
  | {
      kind: 'PARCEL';
      parcelCode?: string;
      rsvpId?: string;
      signed: boolean;
      signatureValid: boolean;
    }
  | {
      kind: 'PAYMENT_RECEIPT';
      paymentId?: string;
      receiptNumber?: string;
      signed: boolean;
      signatureValid: boolean;
    }
  | {
      kind: 'SUBSCRIPTION_INVOICE';
      orderId?: string;
      receiptNumber?: string;
      signed: boolean;
      signatureValid: boolean;
    }
  | { kind: 'UNKNOWN'; raw: string };

export function parseMessMateQr(rawPayload: string): ParsedQrEvent {
  const trimmed = rawPayload.trim();
  if (!trimmed) return { kind: 'UNKNOWN', raw: rawPayload };

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const sigCheck = verifySignedQrObject(parsed);
      const t = typeof parsed.type === 'string' ? parsed.type.toUpperCase() : '';

      if (t === 'MESSMATE_ATTENDANCE' || t === 'MANDAIRY_ATTENDANCE') {
        const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
        const shift = parsed.shift === 'LUNCH' || parsed.shift === 'DINNER' ? parsed.shift : undefined;
        const version = typeof parsed.v === 'number' ? parsed.v : undefined;
        if (!token) return { kind: 'UNKNOWN', raw: rawPayload };
        return {
          kind: 'ATTENDANCE',
          token,
          shift,
          version,
          signed: sigCheck.signed,
          signatureValid: sigCheck.valid,
        };
      }

      if (t === 'MESSMATE_PASS' || (!t && typeof parsed.memberCode === 'string')) {
        const memberCode = typeof parsed.memberCode === 'string' ? parsed.memberCode.trim() : '';
        const memberId = typeof parsed.memberId === 'string' ? parsed.memberId.trim() : undefined;
        if (!memberCode) return { kind: 'UNKNOWN', raw: rawPayload };
        return {
          kind: 'MEMBER_PASS',
          memberCode,
          memberId,
          signed: sigCheck.signed,
          signatureValid: sigCheck.valid,
        };
      }

      if (t === 'MESSMATE_PARCEL') {
        const parcelCode = typeof parsed.parcelCode === 'string' ? parsed.parcelCode.trim() : undefined;
        const rsvpId = typeof parsed.rsvpId === 'string' ? parsed.rsvpId.trim() : undefined;
        if (!parcelCode && !rsvpId) return { kind: 'UNKNOWN', raw: rawPayload };
        return {
          kind: 'PARCEL',
          parcelCode,
          rsvpId,
          signed: sigCheck.signed,
          signatureValid: sigCheck.valid,
        };
      }

      if (t === 'MESSMATE_RECEIPT') {
        const paymentId = typeof parsed.paymentId === 'string' ? parsed.paymentId.trim() : undefined;
        const receiptNumber =
          typeof parsed.receiptNumber === 'string' ? parsed.receiptNumber.trim() : undefined;
        if (!paymentId && !receiptNumber) return { kind: 'UNKNOWN', raw: rawPayload };
        return {
          kind: 'PAYMENT_RECEIPT',
          paymentId,
          receiptNumber,
          signed: sigCheck.signed,
          signatureValid: sigCheck.valid,
        };
      }

      if (t === 'MESSMATE_SUB_INVOICE') {
        const orderId = typeof parsed.orderId === 'string' ? parsed.orderId.trim() : undefined;
        const receiptNumber =
          typeof parsed.receiptNumber === 'string' ? parsed.receiptNumber.trim() : undefined;
        if (!orderId && !receiptNumber) return { kind: 'UNKNOWN', raw: rawPayload };
        return {
          kind: 'SUBSCRIPTION_INVOICE',
          orderId,
          receiptNumber,
          signed: sigCheck.signed,
          signatureValid: sigCheck.valid,
        };
      }

      return { kind: 'UNKNOWN', raw: rawPayload };
    } catch {
      return { kind: 'UNKNOWN', raw: rawPayload };
    }
  }

  // Raw token / ID fallbacks (typed counter tokens, Pass IDs, parcel codes, receipt numbers)
  const upper = trimmed.toUpperCase();
  if (trimmed.startsWith('LCH_') || trimmed.startsWith('DNR_') || trimmed.startsWith('GEN_')) {
    return { kind: 'ATTENDANCE', token: trimmed, signed: false, signatureValid: false };
  }
  if (/^MM-(20\d{6})-[A-Z0-9]+$/.test(upper) || /^MND-(20\d{6})-[A-Z0-9]+$/.test(upper)) {
    return { kind: 'PAYMENT_RECEIPT', receiptNumber: upper, signed: false, signatureValid: false };
  }
  if (/^SUB-(20\d{6})-[A-Z0-9]+$/.test(upper)) {
    return { kind: 'SUBSCRIPTION_INVOICE', receiptNumber: upper, signed: false, signatureValid: false };
  }
  if (/^TIF-[LD]-\d{3,}$/.test(upper)) {
    return { kind: 'PARCEL', parcelCode: upper, signed: false, signatureValid: false };
  }
  if (/^MM-(STF-)?\d+$/.test(upper) || upper === 'MM-ADM') {
    return { kind: 'MEMBER_PASS', memberCode: upper, signed: false, signatureValid: false };
  }

  return { kind: 'UNKNOWN', raw: rawPayload };
}

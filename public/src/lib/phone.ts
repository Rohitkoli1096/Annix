export interface MobileValidationResult {
  valid: boolean;
  formatted: string;
  e164: string;
  error?: string;
}

/**
 * Formats user input progressively into clean mobile notation (e.g. "+91 98765 43210")
 * while keeping international "+<country>..." numbers editable up to 15 digits.
 */
export function formatMobileNumberInput(raw: string): string {
  const trimmed = String(raw ?? '').trimStart();
  if (!trimmed) return '';

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^\d]/g, '').slice(0, 15);
  if (!digits) return hasPlus ? '+' : '';

  // Explicit +91 prefix
  if (hasPlus && digits.startsWith('91')) {
    const nat = digits.slice(2, 12);
    if (!nat) return '+91';
    if (nat.length <= 5) return `+91 ${nat}`;
    return `+91 ${nat.slice(0, 5)} ${nat.slice(5)}`;
  }

  // Other explicit international +<country> prefix
  if (hasPlus) {
    if (digits.length <= 3) return `+${digits}`;
    if (digits.length <= 7) return `+${digits.slice(0, 3)} ${digits.slice(3)}`;
    return `+${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`.trim();
  }

  // 12-digit pasted 91XXXXXXXXXX
  if (digits.startsWith('91') && digits.length >= 11 && /^[6-9]/.test(digits[2] || '')) {
    const nat = digits.slice(2, 12);
    return `+91 ${nat.slice(0, 5)} ${nat.slice(5)}`;
  }

  // 11-digit pasted 0XXXXXXXXXX
  if (digits.startsWith('0') && digits.length === 11 && /^[6-9]/.test(digits[1] || '')) {
    const nat = digits.slice(1, 11);
    return `+91 ${nat.slice(0, 5)} ${nat.slice(5)}`;
  }

  // Standard 10-digit Indian mobile entry
  const nat = digits.slice(0, 10);
  if (nat.length === 10 && /^[6-9]/.test(nat)) {
    return `+91 ${nat.slice(0, 5)} ${nat.slice(5)}`;
  }
  if (nat.length > 5) {
    return `${nat.slice(0, 5)} ${nat.slice(5)}`;
  }
  return nat;
}

/**
 * Validates and canonicalizes Indian (+91 XXXXX XXXXX) and E.164 international mobile numbers.
 */
export function normalizeAndValidateMobile(
  raw: string | undefined | null,
  required = false
): MobileValidationResult {
  const input = typeof raw === 'string' ? raw.trim() : '';
  if (!input) {
    if (required) {
      return {
        valid: false,
        formatted: '',
        e164: '',
        error: 'Mobile number is required.',
      };
    }
    return { valid: true, formatted: '', e164: '' };
  }

  // Reject alphabetic characters cleanly
  if (/[a-zA-Z]/.test(input)) {
    return {
      valid: false,
      formatted: input,
      e164: '',
      error: 'Mobile number cannot contain letters.',
    };
  }

  const hasPlus = input.startsWith('+');
  const digits = input.replace(/[^\d]/g, '');

  if (digits.length < 10 || digits.length > 15) {
    return {
      valid: false,
      formatted: input,
      e164: '',
      error: 'Enter a valid 10-digit Indian mobile number (e.g. +91 98765 43210) or 10–15 digit international number.',
    };
  }

  // 10-digit local Indian number
  if (!hasPlus && digits.length === 10) {
    if (!/^[6-9]\d{9}$/.test(digits)) {
      return {
        valid: false,
        formatted: input,
        e164: '',
        error: 'Indian 10-digit mobile numbers must start with 6, 7, 8, or 9 (or prefix +country code).',
      };
    }
    return {
      valid: true,
      formatted: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`,
      e164: `+91${digits}`,
    };
  }

  // 11-digit 0XXXXXXXXXX Indian number
  if (!hasPlus && digits.length === 11 && digits.startsWith('0')) {
    const nat = digits.slice(1);
    if (!/^[6-9]\d{9}$/.test(nat)) {
      return {
        valid: false,
        formatted: input,
        e164: '',
        error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.',
      };
    }
    return {
      valid: true,
      formatted: `+91 ${nat.slice(0, 5)} ${nat.slice(5)}`,
      e164: `+91${nat}`,
    };
  }

  // +91 / 91XXXXXXXXXX Indian number
  if (digits.startsWith('91')) {
    const nat = digits.slice(2);
    if (nat.length !== 10 || !/^[6-9]\d{9}$/.test(nat)) {
      return {
        valid: false,
        formatted: input,
        e164: '',
        error: 'Indian +91 mobile numbers must have 10 digits starting with 6, 7, 8, or 9.',
      };
    }
    return {
      valid: true,
      formatted: `+91 ${nat.slice(0, 5)} ${nat.slice(5)}`,
      e164: `+91${nat}`,
    };
  }

  // International E.164 (+<country>...)
  if (!hasPlus) {
    return {
      valid: false,
      formatted: input,
      e164: '',
      error: 'Include "+" before international country codes (e.g. +1 415 555 2671) or enter a 10-digit Indian mobile number.',
    };
  }

  return {
    valid: true,
    formatted: formatMobileNumberInput(`+${digits}`),
    e164: `+${digits}`,
  };
}

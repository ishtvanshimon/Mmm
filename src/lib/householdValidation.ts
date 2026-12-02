import type { InvitationToken, ValidationResult } from '../types/household';

const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function randomIndices(length: number, radix: number): number[] {
  const values = new Uint32Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(values);
    return Array.from(values, (v) => v % radix);
  }
  throw new Error('Cryptographically secure random number generator is unavailable.');
}

export function generateHouseholdId(): string {
  const indices = randomIndices(18, ID_ALPHABET.length);
  const suffix = indices.map((idx) => ID_ALPHABET[idx]).join('');
  return `hh_${suffix}`;
}

export function generateSecureTokenId(): string {
  const indices = randomIndices(12, TOKEN_ALPHABET.length);
  const chars = indices.map((idx) => TOKEN_ALPHABET[idx]).join('');
  return `MMM-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function validateHouseholdName(raw: string): ValidationResult {
  const normalized = raw.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { valid: false, error: 'Please enter a household name.', normalized };
  }
  if (normalized.length > 80) {
    return { valid: false, error: 'Household name must be 80 characters or fewer.', normalized };
  }
  return { valid: true, normalized };
}

export function validateDeviceLabel(raw: string): ValidationResult {
  const normalized = raw.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { valid: false, error: 'Please enter a device name.', normalized };
  }
  if (normalized.length > 60) {
    return { valid: false, error: 'Device name must be 60 characters or fewer.', normalized };
  }
  return { valid: true, normalized };
}

export function normalizeInvitationCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Support pasting an entire URL containing ?invite=...
  if (trimmed.includes('invite=')) {
    try {
      const url = new URL(trimmed);
      const param = url.searchParams.get('invite');
      if (param) {
        return param.trim().toUpperCase();
      }
    } catch {
      const match = trimmed.match(/invite=([a-zA-Z0-9_-]+)/);
      if (match?.[1]) {
        return match[1].toUpperCase();
      }
    }
  }
  return trimmed.toUpperCase().replace(/\s+/g, '');
}

export function validateInvitationCodeFormat(raw: string): ValidationResult {
  const normalized = normalizeInvitationCode(raw);
  if (!normalized) {
    return { valid: false, error: 'Please enter an invitation code.', normalized };
  }
  if (normalized.length < 12 || normalized.length > 64) {
    return {
      valid: false,
      error: 'Invitation code must be between 12 and 64 characters.',
      normalized,
    };
  }
  if (!SAFE_ID_REGEX.test(normalized)) {
    return {
      valid: false,
      error: 'Invitation code contains invalid characters.',
      normalized,
    };
  }
  return { valid: true, normalized };
}

export function isTokenRedeemable(
  token: Pick<InvitationToken, 'status' | 'expiresAtMillis'>,
  nowMillis: number = Date.now()
): { redeemable: boolean; reason?: string } {
  if (token.status === 'used') {
    return { redeemable: false, reason: 'This invitation code has already been used.' };
  }
  if (token.status === 'revoked') {
    return { redeemable: false, reason: 'This invitation code has been revoked.' };
  }
  if (token.expiresAtMillis <= nowMillis) {
    return { redeemable: false, reason: 'This invitation code has expired.' };
  }
  return { redeemable: true };
}

export function buildInvitationLink(tokenId: string, origin?: string): string {
  const base =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://mmm.kitchen');
  return `${base}/?invite=${encodeURIComponent(tokenId)}`;
}

export function extractInvitationTokenFromSearch(search: string): string | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const raw = params.get('invite');
  if (!raw) return null;
  const check = validateInvitationCodeFormat(raw);
  return check.valid ? check.normalized : null;
}

export function getDefaultDeviceLabel(userAgent?: string): string {
  const ua = (
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  if (ua.includes('poco')) return 'Poco Smartphone';
  if (ua.includes('xiaomi') || ua.includes('redmi') || ua.includes('mi ')) return 'Xiaomi Smartphone';
  if (ua.includes('samsung') || ua.includes('sm-')) return 'Samsung Galaxy';
  if (ua.includes('android')) return 'Android Phone';
  if (ua.includes('iphone')) return 'iPhone';
  if (ua.includes('ipad')) return 'iPad';
  return 'Kitchen Browser';
}

export function getTimeAwareGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatDashboardDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

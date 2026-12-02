import { describe, expect, it } from 'vitest';
import {
  buildInvitationLink,
  extractInvitationTokenFromSearch,
  formatDashboardDate,
  generateHouseholdId,
  generateSecureTokenId,
  getDefaultDeviceLabel,
  getTimeAwareGreeting,
  isTokenRedeemable,
  normalizeInvitationCode,
  validateDeviceLabel,
  validateHouseholdName,
  validateInvitationCodeFormat,
} from '../lib/householdValidation';

describe('Phase 1 — Household & Invitation Validation', () => {
  it('generates unique, rule-compliant household IDs and high-entropy invitation tokens', () => {
    const id1 = generateHouseholdId();
    const id2 = generateHouseholdId();
    expect(id1).not.toBe(id2);
    expect(id1).toMatch(/^hh_[a-zA-Z0-9]{18}$/);

    const tok1 = generateSecureTokenId();
    const tok2 = generateSecureTokenId();
    expect(tok1).not.toBe(tok2);
    expect(tok1).toMatch(/^MMM-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(validateInvitationCodeFormat(tok1).valid).toBe(true);
  });

  it('validates household names and rejects empty or oversized values', () => {
    expect(validateHouseholdName('   ').valid).toBe(false);
    expect(validateHouseholdName('a'.repeat(81)).valid).toBe(false);
    const ok = validateHouseholdName('  Our   Kitchen  ');
    expect(ok.valid).toBe(true);
    expect(ok.normalized).toBe('Our Kitchen');
  });

  it('validates device labels and rejects empty or oversized values', () => {
    expect(validateDeviceLabel('').valid).toBe(false);
    expect(validateDeviceLabel('x'.repeat(61)).valid).toBe(false);
    const ok = validateDeviceLabel('  Poco F5  ');
    expect(ok.valid).toBe(true);
    expect(ok.normalized).toBe('Poco F5');
  });

  it('normalizes and extracts invitation codes from full invite links', () => {
    const token = 'MMM-AB34-CD56-EF78';
    const link = buildInvitationLink(token, 'https://mmm.example.com');
    expect(link).toBe('https://mmm.example.com/?invite=MMM-AB34-CD56-EF78');

    expect(normalizeInvitationCode(`  ${link}  `)).toBe(token);
    expect(extractInvitationTokenFromSearch(`?invite=${token}`)).toBe(token);
    expect(extractInvitationTokenFromSearch('?invite=short')).toBeNull();
  });

  it('rejects invalid invitation code formats and unsafe characters', () => {
    expect(validateInvitationCodeFormat('').valid).toBe(false);
    expect(validateInvitationCodeFormat('TOO-SHORT').valid).toBe(false);
    expect(validateInvitationCodeFormat('MMM-1234-5678-$BAD').valid).toBe(false);
    expect(validateInvitationCodeFormat('x'.repeat(65)).valid).toBe(false);
  });

  it('enforces single-use and expiration checks on invitation tokens', () => {
    const now = 1_700_000_000_000;
    expect(
      isTokenRedeemable({ status: 'active', expiresAtMillis: now + 60_000 }, now).redeemable
    ).toBe(true);
    expect(
      isTokenRedeemable({ status: 'used', expiresAtMillis: now + 60_000 }, now).redeemable
    ).toBe(false);
    expect(
      isTokenRedeemable({ status: 'revoked', expiresAtMillis: now + 60_000 }, now).redeemable
    ).toBe(false);
    expect(
      isTokenRedeemable({ status: 'active', expiresAtMillis: now - 1 }, now).redeemable
    ).toBe(false);
    expect(
      isTokenRedeemable({ status: 'active', expiresAtMillis: now }, now).redeemable
    ).toBe(false);
  });

  it('detects sensible default device labels for Poco, Xiaomi, and Samsung phones', () => {
    expect(
      getDefaultDeviceLabel('Mozilla/5.0 (Linux; Android 14; 23049PCD8G POCO F5)')
    ).toBe('Poco Smartphone');
    expect(
      getDefaultDeviceLabel('Mozilla/5.0 (Linux; Android 14; Xiaomi 13)')
    ).toBe('Xiaomi Smartphone');
    expect(
      getDefaultDeviceLabel('Mozilla/5.0 (Linux; Android 14; SM-S918B)')
    ).toBe('Samsung Galaxy');
  });

  it('produces time-aware greetings and formatted English dates', () => {
    expect(getTimeAwareGreeting(new Date(2026, 11, 1, 9, 0))).toBe('Good morning');
    expect(getTimeAwareGreeting(new Date(2026, 11, 1, 14, 0))).toBe('Good afternoon');
    expect(getTimeAwareGreeting(new Date(2026, 11, 1, 20, 0))).toBe('Good evening');
    expect(formatDashboardDate(new Date(2026, 11, 1, 12, 0))).toContain('December 1');
  });
});

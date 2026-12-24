import { describe, expect, it } from 'vitest';
import {
  extractFirestoreErrorMessage,
  formatUserFacingFirestoreError,
  isFirestoreOfflineError,
} from '../lib/firestoreErrorHelpers';

describe('firestoreErrorHelpers', () => {
  it('detects direct Firebase client-is-offline and unavailable errors', () => {
    expect(
      isFirestoreOfflineError(new Error('Failed to get document because the client is offline.'))
    ).toBe(true);
    expect(isFirestoreOfflineError({ code: 'unavailable', message: 'Backend unavailable' })).toBe(
      true
    );
    expect(
      isFirestoreOfflineError(
        new Error(
          'Could not reach Cloud Firestore backend. Backend did not respond within 10 seconds.'
        )
      )
    ).toBe(true);
  });

  it('detects offline errors wrapped inside structured handleFirestoreError JSON', () => {
    const wrapped = new Error(
      JSON.stringify({
        error: 'Failed to get document because the client is offline.',
        operationType: 'get',
        path: 'invitationTokens/MMM-1234-5678-90AB',
        authInfo: { userId: 'uid-1' },
      })
    );
    expect(extractFirestoreErrorMessage(wrapped)).toBe(
      'Failed to get document because the client is offline.'
    );
    expect(isFirestoreOfflineError(wrapped)).toBe(true);
    expect(formatUserFacingFirestoreError(wrapped, 'Fallback')).toContain(
      'Unable to reach the kitchen sync server right now'
    );
  });

  it('formats permission-denied structured errors cleanly without exposing raw JSON', () => {
    const wrapped = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'write',
        path: 'households/hh-1',
      })
    );
    const formatted = formatUserFacingFirestoreError(wrapped, 'Fallback');
    expect(formatted).not.toContain('{');
    expect(formatted).toContain('Sync permission was denied');
  });

  it('preserves plain domain validation messages verbatim', () => {
    const err = new Error('Invitation code not found. Please check the code and try again.');
    expect(isFirestoreOfflineError(err)).toBe(false);
    expect(formatUserFacingFirestoreError(err, 'Fallback')).toBe(
      'Invitation code not found. Please check the code and try again.'
    );
  });
});

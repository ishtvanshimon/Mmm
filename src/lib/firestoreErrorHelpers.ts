export interface FirestoreErrorInfoShape {
  error?: string;
  operationType?: string;
  path?: string | null;
}

export function extractFirestoreErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfoShape;
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw;
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  if (code === 'unavailable' || code === 'auth/network-request-failed') {
    return true;
  }

  const message = extractFirestoreErrorMessage(error).toLowerCase();
  return (
    message.includes('client is offline') ||
    message.includes('clientoffline') ||
    message.includes('could not reach cloud firestore') ||
    message.includes('network-request-failed') ||
    message.includes('failed to get document because the client is offline')
  );
}

export function formatUserFacingFirestoreError(error: unknown, fallback: string): string {
  if (isFirestoreOfflineError(error)) {
    return 'Unable to reach the kitchen sync server right now. Check your internet connection (or temporarily disable VPN / Private DNS blocking Google services) and try again.';
  }

  const extracted = extractFirestoreErrorMessage(error).trim();
  if (!extracted) {
    return fallback;
  }

  const lower = extracted.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Sync permission was denied for this action. Please reload the app or re-pair this device in Settings.';
  }

  return extracted;
}

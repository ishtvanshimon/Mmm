import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isFirestoreOfflineError } from './firestoreErrorHelpers';

const app = initializeApp(firebaseConfig);

function createMobileResilientFirestore(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      {
        // Auto-detects mobile carrier proxies / firewalls / WebViews that stall WebChannel streams
        // and falls back to HTTP long polling instead of failing with "client is offline".
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
          localCache: memoryLocalCache(),
        },
        databaseId
      );
    } catch {
      return getFirestore(app, databaseId);
    }
  }
}

export const db = createMobileResilientFirestore();
export const auth = getAuth(app);

let connectionTested = false;

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionTested = true;
    return { ok: true, offline: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isOffline = isFirestoreOfflineError(error);
    if (isOffline) {
      console.error('Firestore connection check: client is offline. Please verify your Firebase configuration or network.');
    }
    connectionTested = true;
    return { ok: !isOffline, offline: isOffline, error: message };
  }
}

export async function reconnectFirestore(): Promise<{ ok: boolean; offline: boolean; error?: string }> {
  try {
    await enableNetwork(db);
  } catch {
    // Ignore if already enabled or browser is currently offline
  }
  return testFirestoreConnection();
}

export async function runWithOfflineRetry<T>(
  operation: () => Promise<T>,
  retries: number = 1
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= retries || !isFirestoreOfflineError(error)) {
        throw error;
      }
      attempt += 1;
      try {
        await enableNetwork(db);
      } catch {
        // Ignore network enable errors and retry once after a short mobile wake-up delay
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }
}

export function hasTestedConnection(): boolean {
  return connectionTested;
}

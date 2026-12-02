import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

let connectionTested = false;

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionTested = true;
    return { ok: true, offline: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isOffline = message.includes('the client is offline') || message.includes('offline');
    if (isOffline) {
      console.error('Firestore connection check: client is offline. Please verify your Firebase configuration.');
    }
    connectionTested = true;
    return { ok: false, offline: isOffline, error: message };
  }
}

export function hasTestedConnection(): boolean {
  return connectionTested;
}

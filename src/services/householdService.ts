import { signInAnonymously, type User } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, runWithOfflineRetry } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  generateHouseholdId,
  generateSecureTokenId,
  isTokenRedeemable,
  validateDeviceLabel,
  validateHouseholdName,
  validateInvitationCodeFormat,
} from '../lib/householdValidation';
import type {
  Household,
  HouseholdMember,
  InvitationToken,
  UserProfile,
} from '../types/household';

export class HouseholdServiceError extends Error {
  code:
    | 'ANONYMOUS_AUTH_DISABLED'
    | 'AUTH_SERVICE_BLOCKED'
    | 'NETWORK_OFFLINE'
    | 'VALIDATION_ERROR'
    | 'INVITE_NOT_FOUND'
    | 'INVITE_INVALID'
    | 'HOUSEHOLD_FULL'
    | 'ALREADY_MEMBER'
    | 'UNKNOWN';

  constructor(
    code: HouseholdServiceError['code'],
    message: string
  ) {
    super(message);
    this.name = 'HouseholdServiceError';
    this.code = code;
  }
}

function toMillis(value: unknown, fallback: number = Date.now()): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapUserProfile(data: DocumentData): UserProfile {
  return {
    uid: String(data.uid),
    householdId: String(data.householdId),
    role: data.role === 'owner' ? 'owner' : 'member',
    deviceLabel: String(data.deviceLabel),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

function mapHousehold(data: DocumentData): Household {
  return {
    id: String(data.id),
    name: String(data.name),
    ownerUid: String(data.ownerUid),
    memberUids: Array.isArray(data.memberUids) ? data.memberUids.map(String) : [],
    memberCount: Number(data.memberCount ?? 0),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

function mapMember(data: DocumentData): HouseholdMember {
  return {
    uid: String(data.uid),
    householdId: String(data.householdId),
    role: data.role === 'owner' ? 'owner' : 'member',
    deviceLabel: String(data.deviceLabel),
    inviteTokenId: data.inviteTokenId ? String(data.inviteTokenId) : undefined,
    joinedAtMillis: toMillis(data.joinedAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

function mapInvitationToken(data: DocumentData): InvitationToken {
  return {
    tokenId: String(data.tokenId),
    householdId: String(data.householdId),
    householdName: String(data.householdName),
    createdByUid: String(data.createdByUid),
    status: data.status === 'used' || data.status === 'revoked' ? data.status : 'active',
    expiresAtMillis: toMillis(data.expiresAt),
    createdAtMillis: toMillis(data.createdAt),
    usedByUid: data.usedByUid ? String(data.usedByUid) : undefined,
    usedAtMillis: data.usedAt ? toMillis(data.usedAt) : undefined,
  };
}

export async function ensureAnonymousSession(): Promise<User> {
  if (auth.currentUser) {
    return auth.currentUser;
  }
  try {
    const credential = await signInAnonymously(auth);
    return credential.user;
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    const message = error instanceof Error ? error.message : String(error ?? '');
    const lower = message.toLowerCase();
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/admin-restricted-operation'
    ) {
      throw new HouseholdServiceError(
        'ANONYMOUS_AUTH_DISABLED',
        'Anonymous sign-in is not yet enabled in Firebase Authentication for this project.'
      );
    }
    if (
      lower.includes('permission denied on the service') ||
      lower.includes('requests-from-referer') ||
      lower.includes('referer') ||
      code === 'auth/unauthorized-domain'
    ) {
      throw new HouseholdServiceError(
        'AUTH_SERVICE_BLOCKED',
        'Firebase sign-in was blocked by API key website/referrer restrictions or a browser privacy setting that hides the site origin.'
      );
    }
    if (code === 'auth/network-request-failed') {
      throw new HouseholdServiceError(
        'NETWORK_OFFLINE',
        'A network connection is required to authenticate this device.'
      );
    }
    throw new HouseholdServiceError(
      'UNKNOWN',
      message || 'Unable to authenticate this device.'
    );
  }
}

export async function createHousehold(params: {
  uid: string;
  householdName: string;
  deviceLabel: string;
}): Promise<string> {
  const nameCheck = validateHouseholdName(params.householdName);
  if (!nameCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', nameCheck.error ?? 'Invalid household name.');
  }
  const labelCheck = validateDeviceLabel(params.deviceLabel);
  if (!labelCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', labelCheck.error ?? 'Invalid device label.');
  }

  const householdId = generateHouseholdId();
  const householdRef = doc(db, 'households', householdId);
  const memberRef = doc(db, 'households', householdId, 'members', params.uid);
  const userRef = doc(db, 'users', params.uid);

  try {
    await runWithOfflineRetry(() =>
      runTransaction(db, async (tx) => {
        const existingUser = await tx.get(userRef);

      tx.set(householdRef, {
        id: householdId,
        name: nameCheck.normalized,
        ownerUid: params.uid,
        memberUids: [params.uid],
        memberCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(memberRef, {
        uid: params.uid,
        householdId,
        role: 'owner',
        deviceLabel: labelCheck.normalized,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (existingUser.exists()) {
        tx.update(userRef, {
          householdId,
          role: 'owner',
          deviceLabel: labelCheck.normalized,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(userRef, {
          uid: params.uid,
          householdId,
          role: 'owner',
          deviceLabel: labelCheck.normalized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      })
    );
    return householdId;
  } catch (error) {
    if (error instanceof HouseholdServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, `households/${householdId}`);
  }
}

export async function createInvitationToken(params: {
  householdId: string;
  householdName: string;
  createdByUid: string;
  ttlHours?: number;
}): Promise<InvitationToken> {
  const ttlHours = params.ttlHours ?? 48;
  const tokenId = generateSecureTokenId();
  const expiresAtMillis = Date.now() + ttlHours * 60 * 60 * 1000;
  const tokenRef = doc(db, 'invitationTokens', tokenId);

  try {
    await runWithOfflineRetry(() =>
      runTransaction(db, async (tx) => {
        tx.set(tokenRef, {
          tokenId,
          householdId: params.householdId,
          householdName: params.householdName,
          createdByUid: params.createdByUid,
          status: 'active',
          expiresAt: Timestamp.fromMillis(expiresAtMillis),
          createdAt: serverTimestamp(),
        });
      })
    );

    return {
      tokenId,
      householdId: params.householdId,
      householdName: params.householdName,
      createdByUid: params.createdByUid,
      status: 'active',
      expiresAtMillis,
      createdAtMillis: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invitationTokens/${tokenId}`);
  }
}

export async function previewInvitationToken(rawCode: string): Promise<InvitationToken> {
  const formatCheck = validateInvitationCodeFormat(rawCode);
  if (!formatCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', formatCheck.error ?? 'Invalid invitation code.');
  }

  const tokenRef = doc(db, 'invitationTokens', formatCheck.normalized);
  try {
    const snap = await runWithOfflineRetry(() => getDoc(tokenRef));
    if (!snap.exists()) {
      throw new HouseholdServiceError(
        'INVITE_NOT_FOUND',
        'Invitation code not found. Please check the code and try again.'
      );
    }
    const token = mapInvitationToken(snap.data());
    const statusCheck = isTokenRedeemable(token);
    if (!statusCheck.redeemable) {
      throw new HouseholdServiceError('INVITE_INVALID', statusCheck.reason ?? 'Invitation code cannot be used.');
    }
    return token;
  } catch (error) {
    if (error instanceof HouseholdServiceError) throw error;
    handleFirestoreError(error, OperationType.GET, `invitationTokens/${formatCheck.normalized}`);
  }
}

export async function redeemInvitationToken(params: {
  uid: string;
  rawCode: string;
  deviceLabel: string;
}): Promise<string> {
  const codeCheck = validateInvitationCodeFormat(params.rawCode);
  if (!codeCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', codeCheck.error ?? 'Invalid invitation code.');
  }
  const labelCheck = validateDeviceLabel(params.deviceLabel);
  if (!labelCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', labelCheck.error ?? 'Invalid device label.');
  }

  const tokenId = codeCheck.normalized;
  const tokenRef = doc(db, 'invitationTokens', tokenId);
  const userRef = doc(db, 'users', params.uid);

  try {
    const joinedHouseholdId = await runWithOfflineRetry(() =>
      runTransaction(db, async (tx) => {
        const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists()) {
        throw new HouseholdServiceError(
          'INVITE_NOT_FOUND',
          'Invitation code not found. Please verify the code with your household.'
        );
      }

      const token = mapInvitationToken(tokenSnap.data());
      const statusCheck = isTokenRedeemable(token);
      if (!statusCheck.redeemable) {
        throw new HouseholdServiceError('INVITE_INVALID', statusCheck.reason ?? 'Invitation code is invalid.');
      }

      const householdRef = doc(db, 'households', token.householdId);
      const userSnap = await tx.get(userRef);
      if (userSnap.exists() && userSnap.data()?.householdId === token.householdId) {
        throw new HouseholdServiceError(
          'ALREADY_MEMBER',
          'This device is already a member of this household.'
        );
      }

      const memberRef = doc(db, 'households', token.householdId, 'members', params.uid);

      tx.update(tokenRef, {
        status: 'used',
        usedByUid: params.uid,
        usedAt: serverTimestamp(),
      });

      tx.set(memberRef, {
        uid: params.uid,
        householdId: token.householdId,
        role: 'member',
        deviceLabel: labelCheck.normalized,
        inviteTokenId: tokenId,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(householdRef, {
        memberUids: arrayUnion(params.uid),
        memberCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      if (userSnap.exists()) {
        tx.update(userRef, {
          householdId: token.householdId,
          role: 'member',
          deviceLabel: labelCheck.normalized,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(userRef, {
          uid: params.uid,
          householdId: token.householdId,
          role: 'member',
          deviceLabel: labelCheck.normalized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return token.householdId;
      })
    );

    return joinedHouseholdId;
  } catch (error) {
    if (error instanceof HouseholdServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, `invitationTokens/${tokenId}`);
  }
}

export async function revokeInvitationToken(tokenId: string): Promise<void> {
  const tokenRef = doc(db, 'invitationTokens', tokenId);
  try {
    await updateDoc(tokenRef, {
      status: 'revoked',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invitationTokens/${tokenId}`);
  }
}

export async function renameHousehold(householdId: string, rawName: string): Promise<void> {
  const check = validateHouseholdName(rawName);
  if (!check.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', check.error ?? 'Invalid household name.');
  }
  const householdRef = doc(db, 'households', householdId);
  try {
    await updateDoc(householdRef, {
      name: check.normalized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `households/${householdId}`);
  }
}

export async function updateDeviceLabel(params: {
  householdId: string;
  uid: string;
  rawLabel: string;
}): Promise<void> {
  const check = validateDeviceLabel(params.rawLabel);
  if (!check.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', check.error ?? 'Invalid device label.');
  }
  const memberRef = doc(db, 'households', params.householdId, 'members', params.uid);
  const userRef = doc(db, 'users', params.uid);
  try {
    await runTransaction(db, async (tx) => {
      tx.update(memberRef, {
        deviceLabel: check.normalized,
        updatedAt: serverTimestamp(),
      });
      tx.update(userRef, {
        deviceLabel: check.normalized,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `households/${params.householdId}/members/${params.uid}`);
  }
}

export async function leaveHousehold(householdId: string, uid: string): Promise<void> {
  const householdRef = doc(db, 'households', householdId);
  const memberRef = doc(db, 'households', householdId, 'members', uid);
  const userRef = doc(db, 'users', uid);

  try {
    await runTransaction(db, async (tx) => {
      const hhSnap = await tx.get(householdRef);
      if (hhSnap.exists()) {
        const hh = mapHousehold(hhSnap.data());
        const remaining = hh.memberUids.filter((id) => id !== uid);

        if (hh.ownerUid === uid) {
          if (remaining.length === 0) {
            tx.delete(memberRef);
            tx.delete(householdRef);
          } else {
            const nextOwnerUid = remaining[0];
            const nextOwnerMemberRef = doc(db, 'households', householdId, 'members', nextOwnerUid);
            const nextOwnerMemberSnap = await tx.get(nextOwnerMemberRef);
            if (nextOwnerMemberSnap.exists()) {
              tx.update(nextOwnerMemberRef, {
                role: 'owner',
                updatedAt: serverTimestamp(),
              });
            }
            tx.update(householdRef, {
              ownerUid: nextOwnerUid,
              memberUids: remaining,
              memberCount: remaining.length,
              updatedAt: serverTimestamp(),
            });
            tx.delete(memberRef);
          }
        } else {
          tx.update(householdRef, {
            memberUids: remaining,
            memberCount: remaining.length,
            updatedAt: serverTimestamp(),
          });
          tx.delete(memberRef);
        }
      } else {
        tx.delete(memberRef);
      }
      tx.delete(userRef);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `households/${householdId}/members/${uid}`);
  }
}

export async function switchHousehold(params: {
  currentHouseholdId: string;
  uid: string;
  rawCode: string;
  deviceLabel: string;
}): Promise<{ householdId: string; householdName: string }> {
  const codeCheck = validateInvitationCodeFormat(params.rawCode);
  if (!codeCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', codeCheck.error ?? 'Invalid invitation code.');
  }
  const labelCheck = validateDeviceLabel(params.deviceLabel);
  if (!labelCheck.valid) {
    throw new HouseholdServiceError('VALIDATION_ERROR', labelCheck.error ?? 'Invalid device label.');
  }

  const tokenId = codeCheck.normalized;
  const tokenRef = doc(db, 'invitationTokens', tokenId);
  const currentHouseholdRef = doc(db, 'households', params.currentHouseholdId);
  const currentMemberRef = doc(db, 'households', params.currentHouseholdId, 'members', params.uid);
  const userRef = doc(db, 'users', params.uid);

  try {
    const result = await runWithOfflineRetry(() =>
      runTransaction(db, async (tx) => {
        const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists()) {
        throw new HouseholdServiceError(
          'INVITE_NOT_FOUND',
          'Invitation code not found. Please verify the code with your household.'
        );
      }

      const token = mapInvitationToken(tokenSnap.data());
      const statusCheck = isTokenRedeemable(token);
      if (!statusCheck.redeemable) {
        throw new HouseholdServiceError(
          'INVITE_INVALID',
          statusCheck.reason ?? 'Invitation code is invalid.'
        );
      }

      if (token.householdId === params.currentHouseholdId) {
        throw new HouseholdServiceError(
          'ALREADY_MEMBER',
          'This device is already connected to that household.'
        );
      }

      const targetHouseholdRef = doc(db, 'households', token.householdId);
      const currentHhSnap = await tx.get(currentHouseholdRef);
      const userSnap = await tx.get(userRef);

      let currentHh: Household | null = null;
      let remaining: string[] = [];
      let nextOwnerUid: string | null = null;
      let nextOwnerExists = false;

      if (currentHhSnap.exists()) {
        currentHh = mapHousehold(currentHhSnap.data());
        remaining = currentHh.memberUids.filter((id) => id !== params.uid);
        if (currentHh.ownerUid === params.uid && remaining.length > 0) {
          nextOwnerUid = remaining[0];
          const nextOwnerMemberRef = doc(
            db,
            'households',
            params.currentHouseholdId,
            'members',
            nextOwnerUid
          );
          const nextOwnerSnap = await tx.get(nextOwnerMemberRef);
          nextOwnerExists = nextOwnerSnap.exists();
        }
      }

      const targetMemberRef = doc(db, 'households', token.householdId, 'members', params.uid);

      tx.update(tokenRef, {
        status: 'used',
        usedByUid: params.uid,
        usedAt: serverTimestamp(),
      });

      tx.set(targetMemberRef, {
        uid: params.uid,
        householdId: token.householdId,
        role: 'member',
        deviceLabel: labelCheck.normalized,
        inviteTokenId: tokenId,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(targetHouseholdRef, {
        memberUids: arrayUnion(params.uid),
        memberCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      if (userSnap.exists()) {
        tx.update(userRef, {
          householdId: token.householdId,
          role: 'member',
          deviceLabel: labelCheck.normalized,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(userRef, {
          uid: params.uid,
          householdId: token.householdId,
          role: 'member',
          deviceLabel: labelCheck.normalized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (currentHh) {
        if (currentHh.ownerUid === params.uid) {
          if (remaining.length === 0) {
            tx.delete(currentMemberRef);
            tx.delete(currentHouseholdRef);
          } else if (nextOwnerUid) {
            if (nextOwnerExists) {
              const nextOwnerMemberRef = doc(
                db,
                'households',
                params.currentHouseholdId,
                'members',
                nextOwnerUid
              );
              tx.update(nextOwnerMemberRef, {
                role: 'owner',
                updatedAt: serverTimestamp(),
              });
            }
            tx.update(currentHouseholdRef, {
              ownerUid: nextOwnerUid,
              memberUids: remaining,
              memberCount: remaining.length,
              updatedAt: serverTimestamp(),
            });
            tx.delete(currentMemberRef);
          }
        } else {
          tx.update(currentHouseholdRef, {
            memberUids: remaining,
            memberCount: remaining.length,
            updatedAt: serverTimestamp(),
          });
          tx.delete(currentMemberRef);
        }
      }

      return {
        householdId: token.householdId,
        householdName: token.householdName,
      };
      })
    );

    return result;
  } catch (error) {
    if (error instanceof HouseholdServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, `invitationTokens/${tokenId}`);
  }
}

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onServerSync?: () => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (!snapshot.metadata.fromCache) {
        onServerSync?.();
      }
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(mapUserProfile(snapshot.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToHousehold(
  householdId: string,
  onData: (household: Household | null) => void,
  onServerSync?: () => void
): Unsubscribe {
  const path = `households/${householdId}`;
  return onSnapshot(
    doc(db, 'households', householdId),
    (snapshot) => {
      if (!snapshot.metadata.fromCache) {
        onServerSync?.();
      }
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(mapHousehold(snapshot.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToHouseholdMember(
  householdId: string,
  memberUid: string,
  onData: (member: HouseholdMember | null) => void
): Unsubscribe {
  const path = `households/${householdId}/members/${memberUid}`;
  return onSnapshot(
    doc(db, 'households', householdId, 'members', memberUid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(mapMember(snapshot.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToCreatedInvitations(
  uid: string,
  onData: (tokens: InvitationToken[]) => void
): Unsubscribe {
  const path = 'invitationTokens';
  const q = query(collection(db, 'invitationTokens'), where('createdByUid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapInvitationToken(d.data()))
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

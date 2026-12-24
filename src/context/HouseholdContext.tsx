import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { auth, reconnectFirestore, testFirestoreConnection } from '../lib/firebase';
import { extractInvitationTokenFromSearch } from '../lib/householdValidation';
import {
  createHousehold as createHouseholdService,
  createInvitationToken as createInvitationTokenService,
  ensureAnonymousSession,
  HouseholdServiceError,
  leaveHousehold as leaveHouseholdService,
  previewInvitationToken as previewInvitationTokenService,
  redeemInvitationToken as redeemInvitationTokenService,
  renameHousehold as renameHouseholdService,
  revokeInvitationToken as revokeInvitationTokenService,
  subscribeToCreatedInvitations,
  subscribeToHousehold,
  subscribeToHouseholdMember,
  subscribeToUserProfile,
  switchHousehold as switchHouseholdService,
  updateDeviceLabel as updateDeviceLabelService,
} from '../services/householdService';
import type {
  Household,
  HouseholdMember,
  InvitationToken,
  SyncStatus,
  UserProfile,
} from '../types/household';

interface HouseholdContextValue {
  user: User | null;
  authReady: boolean;
  authError: HouseholdServiceError | null;
  profileReady: boolean;
  userProfile: UserProfile | null;
  household: Household | null;
  members: HouseholdMember[];
  invitations: InvitationToken[];
  syncStatus: SyncStatus;
  isOnline: boolean;
  connectionOk: boolean;
  isTransitioningHousehold: boolean;
  pendingInviteCode: string | null;
  clearPendingInviteCode: () => void;
  retryAuthentication: () => Promise<void>;
  retryConnection: () => Promise<boolean>;
  createHousehold: (householdName: string, deviceLabel: string) => Promise<void>;
  previewInvitation: (code: string) => Promise<InvitationToken>;
  joinHousehold: (code: string, deviceLabel: string) => Promise<void>;
  switchHousehold: (code: string, deviceLabel: string) => Promise<{ householdId: string; householdName: string }>;
  generateInvitation: () => Promise<InvitationToken>;
  revokeInvitation: (tokenId: string) => Promise<void>;
  renameHousehold: (name: string) => Promise<void>;
  updateDeviceLabel: (label: string) => Promise<void>;
  leaveHousehold: () => Promise<void>;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

export const HouseholdProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<HouseholdServiceError | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [membersById, setMembersById] = useState<Record<string, HouseholdMember>>({});
  const [rawInvitations, setRawInvitations] = useState<InvitationToken[]>([]);
  const [syncingCount, setSyncingCount] = useState(0);
  const [isTransitioningHousehold, setIsTransitioningHousehold] = useState(false);
  const [connectionOk, setConnectionOk] = useState(true);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    typeof window !== 'undefined' ? extractInvitationTokenFromSearch(window.location.search) : null
  );

  const clearPendingInviteCode = useCallback(() => {
    setPendingInviteCode(null);
    if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }, []);

  const authenticate = useCallback(async () => {
    setAuthError(null);
    try {
      await ensureAnonymousSession();
    } catch (error) {
      if (error instanceof HouseholdServiceError) {
        setAuthError(error);
      } else {
        setAuthError(
          new HouseholdServiceError(
            'UNKNOWN',
            error instanceof Error ? error.message : 'Authentication failed.'
          )
        );
      }
      setAuthReady(true);
    }
  }, []);

  const retryConnection = useCallback(async () => {
    const res = await reconnectFirestore();
    setConnectionOk(!res.offline);
    return !res.offline;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    testFirestoreConnection().then((res) => {
      if (cancelled) return;
      setConnectionOk(!res.offline);
      if (res.offline && typeof navigator !== 'undefined' && navigator.onLine) {
        retryTimer = setTimeout(() => {
          if (cancelled) return;
          void reconnectFirestore().then((retryRes) => {
            if (!cancelled) {
              setConnectionOk(!retryRes.offline);
            }
          });
        }, 2500);
      }
    });

    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setAuthError(null);
        setAuthReady(true);
      } else {
        void authenticate();
      }
    });

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      unsubAuth();
    };
  }, [authenticate]);

  useEffect(() => {
    if (!isOnline) {
      return;
    }
    if (!connectionOk) {
      void retryConnection();
    }
  }, [isOnline, connectionOk, retryConnection]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    const handleResume = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && !connectionOk) {
        void retryConnection();
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [connectionOk, retryConnection]);

  useEffect(() => {
    if (!user) {
      setUserProfile(null);
      setProfileReady(false);
      return;
    }

    setProfileReady(false);
    const unsubProfile = subscribeToUserProfile(
      user.uid,
      (profile) => {
        setUserProfile(profile);
        setProfileReady(true);
      },
      () => setConnectionOk(true)
    );

    const unsubInvites = subscribeToCreatedInvitations(user.uid, (tokens) => {
      setRawInvitations(tokens);
    });

    return () => {
      unsubProfile();
      unsubInvites();
    };
  }, [user]);

  useEffect(() => {
    const householdId = userProfile?.householdId;
    if (!user || !householdId) {
      setHousehold(null);
      setMembersById({});
      return;
    }

    if (isTransitioningHousehold) {
      return;
    }

    const unsubHousehold = subscribeToHousehold(
      householdId,
      (hh) => {
        setHousehold(hh);
      },
      () => setConnectionOk(true)
    );

    return () => unsubHousehold();
  }, [user, userProfile?.householdId, isTransitioningHousehold]);

  const memberUidsKey = household?.memberUids.join(',') ?? '';

  useEffect(() => {
    if (!household || isTransitioningHousehold) {
      if (!household) {
        setMembersById({});
      }
      return;
    }

    const uids = household.memberUids;
    const unsubs = uids.map((memberUid) =>
      subscribeToHouseholdMember(household.id, memberUid, (member) => {
        setMembersById((prev) => {
          const next = { ...prev };
          if (member) {
            next[memberUid] = member;
          } else {
            delete next[memberUid];
          }
          return next;
        });
      })
    );

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [household?.id, memberUidsKey, isTransitioningHousehold]);

  const members = useMemo(() => {
    if (!household) return [];
    return household.memberUids
      .map((uid) => membersById[uid])
      .filter((m): m is HouseholdMember => Boolean(m));
  }, [household, membersById]);

  const invitations = useMemo(() => {
    if (!household) return [];
    return rawInvitations.filter((invite) => invite.householdId === household.id);
  }, [household, rawInvitations]);

  const syncStatus: SyncStatus = useMemo(() => {
    if (!isOnline || !connectionOk) return 'offline';
    if (authError) return 'error';
    if (!authReady || (user && !profileReady)) return 'connecting';
    if (syncingCount > 0) return 'syncing';
    return 'synced';
  }, [isOnline, connectionOk, authError, authReady, user, profileReady, syncingCount]);

  const withSync = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setSyncingCount((c) => c + 1);
    try {
      const result = await task();
      setConnectionOk(true);
      return result;
    } finally {
      setSyncingCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const createHousehold = useCallback(
    async (householdName: string, deviceLabel: string) => {
      const activeUser = user ?? (await ensureAnonymousSession());
      await withSync(() =>
        createHouseholdService({
          uid: activeUser.uid,
          householdName,
          deviceLabel,
        })
      );
    },
    [user, withSync]
  );

  const previewInvitation = useCallback(async (code: string) => {
    await ensureAnonymousSession();
    return previewInvitationTokenService(code);
  }, []);

  const joinHousehold = useCallback(
    async (code: string, deviceLabel: string) => {
      const activeUser = user ?? (await ensureAnonymousSession());
      await withSync(() =>
        redeemInvitationTokenService({
          uid: activeUser.uid,
          rawCode: code,
          deviceLabel,
        })
      );
      clearPendingInviteCode();
    },
    [user, withSync, clearPendingInviteCode]
  );

  const generateInvitation = useCallback(async () => {
    if (!user || !household) {
      throw new HouseholdServiceError('VALIDATION_ERROR', 'No active household found.');
    }
    return withSync(() =>
      createInvitationTokenService({
        householdId: household.id,
        householdName: household.name,
        createdByUid: user.uid,
      })
    );
  }, [user, household, withSync]);

  const revokeInvitation = useCallback(
    async (tokenId: string) => {
      await withSync(() => revokeInvitationTokenService(tokenId));
    },
    [withSync]
  );

  const renameHousehold = useCallback(
    async (name: string) => {
      if (!household) return;
      await withSync(() => renameHouseholdService(household.id, name));
    },
    [household, withSync]
  );

  const updateDeviceLabel = useCallback(
    async (label: string) => {
      if (!household || !user) return;
      await withSync(() =>
        updateDeviceLabelService({
          householdId: household.id,
          uid: user.uid,
          rawLabel: label,
        })
      );
    },
    [household, user, withSync]
  );

  const switchHousehold = useCallback(
    async (code: string, deviceLabel: string) => {
      if (!household || !user) {
        throw new HouseholdServiceError('VALIDATION_ERROR', 'No active household found.');
      }
      // Pre-validate invite code before pausing existing household listeners
      await previewInvitationTokenService(code);
      setIsTransitioningHousehold(true);
      try {
        const result = await withSync(() =>
          switchHouseholdService({
            currentHouseholdId: household.id,
            uid: user.uid,
            rawCode: code,
            deviceLabel,
          })
        );
        // Clear old household reference before re-enabling subcollection listeners
        setHousehold(null);
        setMembersById({});
        clearPendingInviteCode();
        return result;
      } finally {
        setIsTransitioningHousehold(false);
      }
    },
    [household, user, withSync, clearPendingInviteCode]
  );

  const leaveHousehold = useCallback(async () => {
    if (!household || !user) return;
    setIsTransitioningHousehold(true);
    try {
      await withSync(() => leaveHouseholdService(household.id, user.uid));
      // Clear old household & profile before re-enabling listeners to prevent stale permission-denied
      setHousehold(null);
      setMembersById({});
      setUserProfile(null);
    } finally {
      setIsTransitioningHousehold(false);
    }
  }, [household, user, withSync]);

  const value: HouseholdContextValue = {
    user,
    authReady,
    authError,
    profileReady,
    userProfile,
    household,
    members,
    invitations,
    syncStatus,
    isOnline,
    connectionOk,
    isTransitioningHousehold,
    pendingInviteCode,
    clearPendingInviteCode,
    retryAuthentication: authenticate,
    retryConnection,
    createHousehold,
    previewInvitation,
    joinHousehold,
    switchHousehold,
    generateInvitation,
    revokeInvitation,
    renameHousehold,
    updateDeviceLabel,
    leaveHousehold,
  };

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
};

export function useHousehold(): HouseholdContextValue {
  const ctx = useContext(HouseholdContext);
  if (!ctx) {
    throw new Error('useHousehold must be used within HouseholdProvider.');
  }
  return ctx;
}

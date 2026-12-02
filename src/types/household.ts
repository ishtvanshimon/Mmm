export type AppTab = 'home' | 'inventory' | 'recipes' | 'shopping' | 'meal-plan' | 'settings';

export type HouseholdRole = 'owner' | 'member';

export type InviteStatus = 'active' | 'used' | 'revoked';

export type SyncStatus = 'connecting' | 'synced' | 'syncing' | 'offline' | 'error';

export interface UserProfile {
  uid: string;
  householdId: string;
  role: HouseholdRole;
  deviceLabel: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface Household {
  id: string;
  name: string;
  ownerUid: string;
  memberUids: string[];
  memberCount: number;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface HouseholdMember {
  uid: string;
  householdId: string;
  role: HouseholdRole;
  deviceLabel: string;
  inviteTokenId?: string;
  joinedAtMillis: number;
  updatedAtMillis: number;
}

export interface InvitationToken {
  tokenId: string;
  householdId: string;
  householdName: string;
  createdByUid: string;
  status: InviteStatus;
  expiresAtMillis: number;
  createdAtMillis: number;
  usedByUid?: string;
  usedAtMillis?: number;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
  normalized: string;
}

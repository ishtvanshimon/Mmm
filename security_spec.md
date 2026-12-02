# MMM Phase 1 Security Specification

## 1. Data Invariants
1. **Default-Deny Isolation**: No unauthenticated or non-member user can read or write any household or user document.
2. **Household Membership Integrity**: A `HouseholdMember` document at `/households/{householdId}/members/{memberUid}` can only be created by `request.auth.uid == memberUid` AND either:
   - The creator is atomically creating the parent `Household` with `ownerUid == request.auth.uid`, OR
   - The joiner is atomically redeeming an `active`, unexpired `InvitationToken` (`status: 'active' -> 'used'`, `usedByUid == request.auth.uid`) scoped to that exact `householdId`.
3. **Single-Use & Terminal State Locking**: Once an `InvitationToken` transitions from `active` to `used` or `revoked`, no further updates are permitted.
4. **No Arbitrary Role Escalation**: A member cannot change their own `role` from `member` to `owner` or alter `ownerUid`.
5. **No Predictable Household Secret**: Knowing a `householdId` alone does not grant read or write access. Access requires membership in `/households/{householdId}/members/{uid}`.
6. **Strict Schema & Bounds**: Every string, ID, and array has strict type, regex, and `.size()` limits, rejecting ghost fields (`hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Household Read**: Anonymous/unauthenticated client (`auth == null`) reads `/households/hh_1`.
2. **Cross-Household Read**: Signed-in user `uid_outsider` reads `/households/hh_1` or `/households/hh_1/members/uid_owner`.
3. **Unauthorized Join Without Token**: Signed-in user `uid_outsider` writes `/households/hh_1/members/uid_outsider` directly without redeeming an active `invitationToken`.
4. **Invitation Token Reuse**: `uid_third` attempts to redeem an `invitationToken` whose `status` is already `'used'` or `'revoked'`.
5. **Expired Invitation Token**: `uid_second` attempts to redeem an `invitationToken` where `expiresAt <= request.time`.
6. **Cross-Household Token Hijack**: `uid_second` uses an `invitationToken` issued for `hh_1` to create a member in `hh_2`.
7. **Shadow / Ghost Field Injection**: Member writes `households/hh_1` with an extra `{ isAdmin: true }` field.
8. **Role Escalation**: Member (`role: 'member'`) updates their member doc to `{ role: 'owner' }`.
9. **Spoofed Owner ID on Household Creation**: `uid_attacker` creates `/households/hh_new` with `ownerUid: 'uid_victim'`.
10. **Forged Server Timestamp**: Client passes `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
11. **Oversized ID Poisoning**: Client writes to `/households/<2000-char-string>` or invalid characters `hh$bad`.
12. **Invitation Token List Scraping**: `uid_outsider` queries `collection(db, 'invitationTokens')` without `where('createdByUid', '==', request.auth.uid)`.

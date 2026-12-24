import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  Share2,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useHousehold } from '../context/HouseholdContext';
import { formatUserFacingFirestoreError } from '../lib/firestoreErrors';
import {
  buildInvitationLink,
  normalizeInvitationCode,
  validateDeviceLabel,
  validateInvitationCodeFormat,
} from '../lib/householdValidation';
import type { InvitationToken } from '../types/household';

export const SettingsView: React.FC = () => {
  const {
    user,
    userProfile,
    household,
    members,
    invitations,
    isOnline,
    generateInvitation,
    revokeInvitation,
    renameHousehold,
    updateDeviceLabel,
    previewInvitation,
    switchHousehold,
    leaveHousehold,
  } = useHousehold();

  const [householdNameInput, setHouseholdNameInput] = useState(household?.name ?? '');
  const [deviceLabelInput, setDeviceLabelInput] = useState(userProfile?.deviceLabel ?? '');
  const [savingHousehold, setSavingHousehold] = useState(false);
  const [savingDevice, setSavingDevice] = useState(false);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [revokingTokenId, setRevokingTokenId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [switchCodeInput, setSwitchCodeInput] = useState('');
  const [switchDeviceLabel, setSwitchDeviceLabel] = useState(userProfile?.deviceLabel ?? '');
  const [checkingSwitchCode, setCheckingSwitchCode] = useState(false);
  const [previewedSwitchToken, setPreviewedSwitchToken] = useState<InvitationToken | null>(null);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);
  const [switchingHousehold, setSwitchingHousehold] = useState(false);

  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const isOwner = userProfile?.role === 'owner';
  const isSoleMember = members.length <= 1;

  useEffect(() => {
    setHouseholdNameInput(household?.name ?? '');
  }, [household?.id, household?.name]);

  useEffect(() => {
    const label = userProfile?.deviceLabel ?? '';
    setDeviceLabelInput(label);
    setSwitchDeviceLabel(label);
  }, [userProfile?.householdId, userProfile?.deviceLabel]);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  };

  const handleRenameHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      showFeedback('error', 'Connect to the internet to update your household name.');
      return;
    }
    setSavingHousehold(true);
    setFeedback(null);
    try {
      await renameHousehold(householdNameInput);
      showFeedback('success', 'Household name updated.');
    } catch (error) {
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Unable to update household name.')
      );
    } finally {
      setSavingHousehold(false);
    }
  };

  const handleUpdateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      showFeedback('error', 'Connect to the internet to update your device label.');
      return;
    }
    setSavingDevice(true);
    setFeedback(null);
    try {
      await updateDeviceLabel(deviceLabelInput);
      showFeedback('success', 'Device label updated.');
    } catch (error) {
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Unable to update device label.')
      );
    } finally {
      setSavingDevice(false);
    }
  };

  const handleGenerateInvite = async () => {
    if (!isOnline) {
      showFeedback('error', 'An internet connection is required to generate an invitation.');
      return;
    }
    setGeneratingInvite(true);
    setFeedback(null);
    try {
      const token = await generateInvitation();
      showFeedback(
        'success',
        `Single-use invitation ${token.tokenId} created. Valid for 48 hours.`
      );
    } catch (error) {
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Could not create invitation token.')
      );
    } finally {
      setGeneratingInvite(false);
    }
  };

  const handleRevokeInvite = async (tokenId: string) => {
    if (!isOnline) {
      showFeedback('error', 'An internet connection is required to revoke an invitation.');
      return;
    }
    setRevokingTokenId(tokenId);
    setFeedback(null);
    try {
      await revokeInvitation(tokenId);
      showFeedback('success', `Invitation ${tokenId} revoked.`);
    } catch (error) {
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Could not revoke invitation token.')
      );
    } finally {
      setRevokingTokenId((curr) => (curr === tokenId ? null : curr));
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      showFeedback('error', 'Could not copy automatically. Please copy the code manually.');
    }
  };

  const handleShareLink = async (tokenId: string) => {
    const link = buildInvitationLink(tokenId);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join ${household?.name ?? 'our kitchen'} on MMM`,
          text: `Pair your phone with ${household?.name ?? 'our kitchen'} on MMM. Single-use code: ${tokenId}`,
          url: link,
        });
        return;
      } catch {
        // User cancelled share or fallback to copy
      }
    }
    await handleCopy(link, `link-${tokenId}`);
  };

  const handleVerifySwitchCode = async () => {
    setFeedback(null);
    setPreviewedSwitchToken(null);

    if (!isOnline) {
      showFeedback('error', 'An internet connection is required to verify an invitation code.');
      return;
    }

    const codeCheck = validateInvitationCodeFormat(switchCodeInput);
    if (!codeCheck.valid) {
      showFeedback('error', codeCheck.error ?? 'Invalid invitation code.');
      return;
    }

    setCheckingSwitchCode(true);
    try {
      const token = await previewInvitation(codeCheck.normalized);
      if (token.householdId === household?.id) {
        showFeedback('error', 'This device is already connected to that household.');
        return;
      }
      setSwitchCodeInput(token.tokenId);
      setPreviewedSwitchToken(token);
    } catch (error) {
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Unable to verify invitation code.')
      );
    } finally {
      setCheckingSwitchCode(false);
    }
  };

  const handleRequestSwitchHousehold = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!isOnline) {
      showFeedback('error', 'Connect to the internet to switch households.');
      return;
    }

    const codeCheck = validateInvitationCodeFormat(switchCodeInput);
    if (!codeCheck.valid) {
      showFeedback('error', codeCheck.error ?? 'Invalid invitation code.');
      return;
    }

    const labelCheck = validateDeviceLabel(switchDeviceLabel);
    if (!labelCheck.valid) {
      showFeedback('error', labelCheck.error ?? 'Invalid device label.');
      return;
    }

    setConfirmSwitchOpen(true);
  };

  const handleConfirmSwitchHousehold = async () => {
    if (!isOnline) {
      showFeedback('error', 'Connect to the internet to switch households.');
      setConfirmSwitchOpen(false);
      return;
    }

    setSwitchingHousehold(true);
    setFeedback(null);
    try {
      const result = await switchHousehold(switchCodeInput, switchDeviceLabel);
      setSwitchCodeInput('');
      setPreviewedSwitchToken(null);
      setConfirmSwitchOpen(false);
      showFeedback('success', `Logged in to ${result.householdName}.`);
    } catch (error) {
      setConfirmSwitchOpen(false);
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Unable to switch households.')
      );
    } finally {
      setSwitchingHousehold(false);
    }
  };

  const handleLeaveHousehold = async () => {
    if (!isOnline) {
      showFeedback('error', 'Connect to the internet to log out of this household.');
      setConfirmLeave(false);
      return;
    }
    setLeaving(true);
    try {
      await leaveHousehold();
    } catch (error) {
      setConfirmLeave(false);
      showFeedback(
        'error',
        formatUserFacingFirestoreError(error, 'Unable to log out of household.')
      );
      setLeaving(false);
    }
  };

  const now = Date.now();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
          Household & Device Settings
        </h1>
        <p className="mt-1 text-sm text-[#102B23]/70">
          Manage paired smartphones, generate single-use invitations, and install MMM on Android.
        </p>
      </header>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'bg-[#C47C62]/12 border-[#C47C62]/30 text-[#102B23]'
              : 'bg-[#A5B6A1]/22 border-[#173D30]/20 text-[#102B23]'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#C47C62] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Device Invitation & Pairing */}
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#102B23]">
                Pair a Second Smartphone
              </h2>
              <p className="mt-0.5 text-sm text-[#102B23]/70">
                Single-use tokens expire after 48 hours and cannot be reused.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerateInvite()}
              disabled={generatingInvite || !isOnline || (household?.memberCount ?? 0) >= 5}
              className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4" />
              {generatingInvite ? 'Generating...' : 'New Invite Code'}
            </button>
          </div>

          {invitations.length === 0 ? (
            <p className="text-sm text-[#102B23]/65 border-t border-[#173D30]/10 pt-4">
              No invitation codes generated from this device yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#173D30]/10 border-t border-[#173D30]/10">
              {invitations.map((invite) => {
                const isExpired = invite.status === 'active' && invite.expiresAtMillis <= now;
                const statusLabel = isExpired
                  ? 'Expired'
                  : invite.status === 'active'
                  ? 'Active'
                  : invite.status === 'used'
                  ? 'Used'
                  : 'Revoked';
                const canUse = invite.status === 'active' && !isExpired;
                const link = buildInvitationLink(invite.tokenId);

                return (
                  <li key={invite.tokenId} className="py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-sm font-semibold text-[#102B23] tracking-wide">
                        {invite.tokenId}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          canUse
                            ? 'text-[#173D30]'
                            : isExpired
                            ? 'text-[#C47C62]'
                            : 'text-[#102B23]/55'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <p className="text-xs text-[#102B23]/65">
                      Expires {new Date(invite.expiresAtMillis).toLocaleString()}
                    </p>

                    {canUse && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(invite.tokenId, `code-${invite.tokenId}`)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#173D30]/20 px-3 py-1.5 text-xs font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
                        >
                          {copiedId === `code-${invite.tokenId}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === `code-${invite.tokenId}` ? 'Code Copied' : 'Copy Code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareLink(invite.tokenId)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#173D30]/20 px-3 py-1.5 text-xs font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          {copiedId === `link-${invite.tokenId}` ? 'Link Copied' : 'Share Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRevokeInvite(invite.tokenId)}
                          disabled={!isOnline || revokingTokenId === invite.tokenId}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#C47C62] hover:bg-[#C47C62]/10 disabled:opacity-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {revokingTokenId === invite.tokenId ? 'Revoking...' : 'Revoke'}
                        </button>
                      </div>
                    )}
                    {canUse && (
                      <p className="text-[11px] font-mono text-[#102B23]/55 truncate" title={link}>
                        {link}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Paired Devices */}
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-semibold text-[#102B23]">
              Paired Devices
            </h2>
            <span className="text-xs font-medium text-[#102B23]/65 tabular-nums">
              {members.length} / 5 max
            </span>
          </div>

          <ul className="divide-y divide-[#173D30]/10 border-t border-[#173D30]/10">
            {members.map((member) => {
              const isThisDevice = member.uid === user?.uid;
              return (
                <li key={member.uid} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F5F0E6] flex items-center justify-center text-[#173D30] shrink-0">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#102B23] truncate">
                        {member.deviceLabel}
                        {isThisDevice ? ' (This device)' : ''}
                      </p>
                      <p className="text-xs text-[#102B23]/60">
                        <span className="capitalize">{member.role}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Joined {new Date(member.joinedAtMillis).toLocaleDateString()}</span>
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Rename Household & Device */}
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-5">
          <h2 className="font-serif text-lg font-semibold text-[#102B23]">
            Kitchen Profile
          </h2>

          <form onSubmit={handleRenameHousehold} className="space-y-2.5">
            <label htmlFor="settings-household-name" className="block text-sm font-medium text-[#102B23]">
              Household name
            </label>
            <div className="flex gap-2">
              <input
                id="settings-household-name"
                type="text"
                maxLength={80}
                value={householdNameInput}
                onChange={(e) => setHouseholdNameInput(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingHousehold || !isOnline}
                className="min-h-[44px] shrink-0 rounded-xl bg-[#173D30] px-4 py-2 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
              >
                {savingHousehold ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>

          <form onSubmit={handleUpdateDevice} className="space-y-2.5 pt-2 border-t border-[#173D30]/10">
            <label htmlFor="settings-device-label" className="block text-sm font-medium text-[#102B23]">
              This device’s label
            </label>
            <div className="flex gap-2">
              <input
                id="settings-device-label"
                type="text"
                maxLength={60}
                value={deviceLabelInput}
                onChange={(e) => setDeviceLabelInput(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingDevice || !isOnline}
                className="min-h-[44px] shrink-0 rounded-xl border border-[#173D30]/25 bg-[#F5F0E6] px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-50 transition-colors"
              >
                {savingDevice ? 'Saving...' : 'Update'}
              </button>
            </div>
          </form>
        </section>

        {/* PWA Installation & Device Recovery */}
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-5">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#102B23]">
              Android App Installation & Recovery
            </h2>
            <p className="mt-1 text-sm text-[#102B23]/70 leading-relaxed">
              Install MMM via Chrome on Xiaomi/Poco or Samsung devices for standalone full-screen use.
            </p>
            <div className="mt-3">
              <PWAInstallButton variant="card" />
            </div>
          </div>

          <div className="border-t border-[#173D30]/10 pt-4 space-y-2">
            <h3 className="text-sm font-semibold text-[#102B23]">
              Replacing a phone or cleared browser storage
            </h3>
            <p className="text-sm text-[#102B23]/70 leading-relaxed">
              Your household data stays safely in Cloud Firestore even if one phone clears its browser
              data. Have the remaining paired phone generate a fresh single-use invitation code here
              and choose <strong>Join Existing</strong> on the new device.
            </p>
          </div>
        </section>

        {/* Switch or Log Out of Household */}
        <section className="lg:col-span-2 rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-5">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#102B23]">
              Switch or Log Out of Household
            </h2>
            <p className="mt-1 text-sm text-[#102B23]/70">
              Log in to another household directly with an invitation code, or log out to create or
              join a different kitchen workspace.
            </p>
          </div>

          <form
            onSubmit={handleRequestSwitchHousehold}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end border-t border-[#173D30]/10 pt-4"
          >
            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="settings-switch-invite"
                className="block text-sm font-medium text-[#102B23]"
              >
                Another household’s invite code or link
              </label>
              <div className="flex gap-2">
                <input
                  id="settings-switch-invite"
                  type="text"
                  required
                  placeholder="MMM-XXXX-XXXX-XXXX"
                  value={switchCodeInput}
                  onChange={(e) => {
                    setSwitchCodeInput(normalizeInvitationCode(e.target.value));
                    setPreviewedSwitchToken(null);
                  }}
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 font-mono text-sm text-[#102B23] placeholder:font-sans placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleVerifySwitchCode()}
                  disabled={checkingSwitchCode || !switchCodeInput.trim() || !isOnline}
                  className="min-h-[44px] shrink-0 rounded-xl border border-[#173D30]/25 bg-[#F5F0E6] px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-50 transition-colors"
                >
                  {checkingSwitchCode ? 'Checking...' : 'Verify'}
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <label
                htmlFor="settings-switch-device-label"
                className="block text-sm font-medium text-[#102B23]"
              >
                This phone’s name
              </label>
              <input
                id="settings-switch-device-label"
                type="text"
                required
                maxLength={60}
                value={switchDeviceLabel}
                onChange={(e) => setSwitchDeviceLabel(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={switchingHousehold || !switchCodeInput.trim() || !isOnline}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ArrowRightLeft className="w-4 h-4 shrink-0" />
                {switchingHousehold ? 'Switching...' : 'Log In to Household'}
              </button>
            </div>
          </form>

          {previewedSwitchToken && (
            <div className="rounded-xl bg-[#A5B6A1]/20 border border-[#173D30]/15 px-4 py-3 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0 mt-0.5" />
              <div className="text-sm text-[#102B23]">
                <p className="font-medium">
                  Ready to join: {previewedSwitchToken.householdName}
                </p>
                <p className="text-xs text-[#102B23]/70 mt-0.5">
                  Valid single-use invite · Expires{' '}
                  {new Date(previewedSwitchToken.expiresAtMillis).toLocaleString()}
                </p>
              </div>
            </div>
          )}

          <div className="border-t border-[#173D30]/10 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-[#102B23]/70">
              {isSoleMember
                ? 'You are the only paired device in this household.'
                : isOwner
                ? 'Logging out transfers household ownership to another paired device.'
                : 'Logging out unlinks only this phone from the household.'}
            </p>
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              disabled={leaving || !isOnline}
              className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-2 rounded-xl border border-[#C47C62]/40 bg-[#C47C62]/10 px-4 py-2 text-sm font-semibold text-[#C47C62] hover:bg-[#C47C62]/18 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Log Out of Household
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmSwitchOpen}
        title="Switch to another household?"
        description={
          isSoleMember
            ? `You are the only paired device in "${household?.name ?? 'this household'}". Logging in to ${
                previewedSwitchToken?.householdName ?? 'the new household'
              } will close your current household and pair this phone with the new one.`
            : isOwner
            ? `This phone will leave "${household?.name ?? 'this household'}" and join ${
                previewedSwitchToken?.householdName ?? 'the new household'
              }. Ownership of "${household?.name ?? 'this household'}" will automatically transfer to another paired device.`
            : `This phone will leave "${household?.name ?? 'this household'}" and pair with ${
                previewedSwitchToken?.householdName ?? 'the new household'
              }.`
        }
        confirmLabel="Confirm Switch"
        busy={switchingHousehold}
        onConfirm={() => void handleConfirmSwitchHousehold()}
        onCancel={() => setConfirmSwitchOpen(false)}
      />

      <ConfirmDialog
        open={confirmLeave}
        title="Log out of this household?"
        description={
          isSoleMember
            ? `You are the only paired device in "${household?.name ?? 'this household'}". Logging out will close this household and return you to the setup screen, where you can create or join another household.`
            : isOwner
            ? `Logging out unlinks only this smartphone. Household data remains safe for the other paired devices, and ownership will pass automatically to another paired device. You will need a new invite code to rejoin later.`
            : `Logging out unlinks only this smartphone. Household data remains safe for other members. You will need a new invite code to rejoin later.`
        }
        confirmLabel="Log Out"
        destructive
        busy={leaving}
        onConfirm={() => void handleLeaveHousehold()}
        onCancel={() => setConfirmLeave(false)}
      />
    </div>
  );
};

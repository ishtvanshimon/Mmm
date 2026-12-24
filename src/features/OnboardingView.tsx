import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, RefreshCw, Sparkles, Users } from 'lucide-react';
import { MouseMascot } from '../components/MouseMascot';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useHousehold } from '../context/HouseholdContext';
import { db } from '../lib/firebase';
import { formatUserFacingFirestoreError } from '../lib/firestoreErrors';
import {
  getDefaultDeviceLabel,
  normalizeInvitationCode,
  validateDeviceLabel,
  validateHouseholdName,
  validateInvitationCodeFormat,
} from '../lib/householdValidation';
import type { InvitationToken } from '../types/household';

export const OnboardingView: React.FC = () => {
  const {
    authError,
    isOnline,
    pendingInviteCode,
    retryAuthentication,
    createHousehold,
    previewInvitation,
    joinHousehold,
  } = useHousehold();

  const [mode, setMode] = useState<'create' | 'join'>(pendingInviteCode ? 'join' : 'create');
  const [householdName, setHouseholdName] = useState('');
  const [deviceLabel, setDeviceLabel] = useState(() => getDefaultDeviceLabel());
  const [inviteInput, setInviteInput] = useState(pendingInviteCode ?? '');
  const [previewedToken, setPreviewedToken] = useState<InvitationToken | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingCode, setCheckingCode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (pendingInviteCode) {
      setMode('join');
      setInviteInput(pendingInviteCode);
    }
  }, [pendingInviteCode]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isOnline) {
      setErrorMessage('An internet connection is required to create a household.');
      return;
    }

    const nameCheck = validateHouseholdName(householdName);
    if (!nameCheck.valid) {
      setErrorMessage(nameCheck.error ?? 'Invalid household name.');
      return;
    }
    const labelCheck = validateDeviceLabel(deviceLabel);
    if (!labelCheck.valid) {
      setErrorMessage(labelCheck.error ?? 'Invalid device name.');
      return;
    }

    setSubmitting(true);
    try {
      await createHousehold(nameCheck.normalized, labelCheck.normalized);
    } catch (error) {
      setErrorMessage(
        formatUserFacingFirestoreError(error, 'Could not create household. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckCode = async () => {
    setErrorMessage(null);
    setPreviewedToken(null);

    if (!isOnline) {
      setErrorMessage('An internet connection is required to verify an invitation code.');
      return;
    }

    const codeCheck = validateInvitationCodeFormat(inviteInput);
    if (!codeCheck.valid) {
      setErrorMessage(codeCheck.error ?? 'Invalid invitation code.');
      return;
    }

    setCheckingCode(true);
    try {
      const token = await previewInvitation(codeCheck.normalized);
      setInviteInput(token.tokenId);
      setPreviewedToken(token);
    } catch (error) {
      setErrorMessage(
        formatUserFacingFirestoreError(error, 'Unable to verify invitation code.')
      );
    } finally {
      setCheckingCode(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isOnline) {
      setErrorMessage('An internet connection is required to join a household.');
      return;
    }

    const codeCheck = validateInvitationCodeFormat(inviteInput);
    if (!codeCheck.valid) {
      setErrorMessage(codeCheck.error ?? 'Invalid invitation code.');
      return;
    }

    const labelCheck = validateDeviceLabel(deviceLabel);
    if (!labelCheck.valid) {
      setErrorMessage(labelCheck.error ?? 'Invalid device name.');
      return;
    }

    setSubmitting(true);
    try {
      await joinHousehold(codeCheck.normalized, labelCheck.normalized);
    } catch (error) {
      setErrorMessage(
        formatUserFacingFirestoreError(error, 'Could not join household. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F0E6] text-[#102B23] flex flex-col justify-between px-4 py-8 sm:px-6">
      <main className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-auto">
        {/* Brand & Mascot Introduction */}
        <section className="lg:col-span-5 text-center lg:text-left">
          <div className="mx-auto lg:mx-0 w-36 h-36 sm:w-40 sm:h-40">
            <MouseMascot variant="welcome" className="w-full h-full" />
          </div>
          <p className="mt-4 text-xs font-medium tracking-wide text-[#173D30]/75">
            Meal Management Mouse
          </p>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#102B23]">
            MMM
          </h1>
          <p className="mt-2 font-serif text-lg text-[#173D30]">
            Your little kitchen companion.
          </p>
          <p className="mt-3 text-sm text-[#102B23]/75 leading-relaxed max-w-md mx-auto lg:mx-0">
            Share one calm kitchen workspace across two phones. Track groceries, spot upcoming
            expirations, plan weekly meals, and shop together in real time.
          </p>
          <div className="mt-5 flex justify-center lg:justify-start">
            <PWAInstallButton />
          </div>
        </section>

        {/* Household Setup Card */}
        <section className="lg:col-span-7">
          <div className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-6 sm:p-8 shadow-sm">
            {authError?.code === 'ANONYMOUS_AUTH_DISABLED' ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3 text-[#C47C62]">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-[#102B23]">
                      Enable Anonymous Sign-In
                    </h2>
                    <p className="mt-1 text-sm text-[#102B23]/80 leading-relaxed">
                      MMM pairs smartphones without passwords using Firebase Anonymous Authentication.
                      It is currently disabled in your Firebase project.
                    </p>
                  </div>
                </div>

                <ol className="rounded-2xl bg-[#F5F0E6] p-4 space-y-2 text-sm text-[#102B23]/85 list-decimal list-inside">
                  <li>
                    Open the Firebase Console for project{' '}
                    <span className="font-mono text-xs">
                      {db.app.options.projectId || 'your Firebase project'}
                    </span>
                    .
                  </li>
                  <li>Go to <strong>Authentication</strong> → <strong>Sign-in method</strong>.</li>
                  <li>Select <strong>Anonymous</strong>, toggle <strong>Enable</strong>, and save.</li>
                </ol>

                <button
                  type="button"
                  onClick={() => void retryAuthentication()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-3 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry Connection
                </button>
              </div>
            ) : authError?.code === 'AUTH_SERVICE_BLOCKED' ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3 text-[#C47C62]">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-[#102B23]">
                      Sign-In Blocked by Key Restriction
                    </h2>
                    <p className="mt-1 text-sm text-[#102B23]/80 leading-relaxed">
                      Firebase rejected authentication with “Permission denied on the service.”
                      This happens when your Google Cloud API key blocks this address or when a
                      browser hides the page referrer.
                    </p>
                  </div>
                </div>

                <ol className="rounded-2xl bg-[#F5F0E6] p-4 space-y-2 text-sm text-[#102B23]/85 list-decimal list-inside">
                  <li>
                    Open this link in standard <strong>Google Chrome</strong> (avoid in-app browsers
                    like WhatsApp/Messenger or strict referrer-blocking modes).
                  </li>
                  <li>
                    In Google Cloud Console → <strong>APIs &amp; Services → Credentials</strong>,
                    verify your browser API key allows{' '}
                    <span className="font-mono text-xs break-all">
                      {typeof window !== 'undefined' ? `${window.location.origin}/*` : 'this app URL'}
                    </span>{' '}
                    under Website restrictions.
                  </li>
                  <li>
                    Under API restrictions, make sure <strong>Identity Toolkit API</strong>,{' '}
                    <strong>Token Service API</strong>, and <strong>Cloud Firestore API</strong> are
                    enabled.
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={() => void retryAuthentication()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-3 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry Connection
                </button>
              </div>
            ) : (
              <>
                {/* Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Household setup mode"
                  className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F5F0E6] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'create'}
                    onClick={() => {
                      setMode('create');
                      setErrorMessage(null);
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      mode === 'create'
                        ? 'bg-[#FFFDF7] text-[#173D30] shadow-xs'
                        : 'text-[#102B23]/65 hover:text-[#102B23]'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    Create Household
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'join'}
                    onClick={() => {
                      setMode('join');
                      setErrorMessage(null);
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      mode === 'join'
                        ? 'bg-[#FFFDF7] text-[#173D30] shadow-xs'
                        : 'text-[#102B23]/65 hover:text-[#102B23]'
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    Join Existing
                  </button>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#C47C62]/12 border border-[#C47C62]/30 px-4 py-3 text-sm text-[#102B23]"
                  >
                    <AlertCircle className="w-4 h-4 text-[#C47C62] shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {mode === 'create' ? (
                  <form onSubmit={handleCreateSubmit} className="mt-6 space-y-4">
                    <div>
                      <h2 className="font-serif text-xl font-semibold text-[#102B23]">
                        Start your household kitchen
                      </h2>
                      <p className="mt-1 text-sm text-[#102B23]/70">
                        You can generate a private pairing code right after setup to connect a second phone.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="household-name-input"
                        className="block text-sm font-medium text-[#102B23]"
                      >
                        Household name
                      </label>
                      <input
                        id="household-name-input"
                        type="text"
                        required
                        maxLength={80}
                        placeholder="e.g. Our Kitchen"
                        value={householdName}
                        onChange={(e) => setHouseholdName(e.target.value)}
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="create-device-label"
                        className="block text-sm font-medium text-[#102B23]"
                      >
                        This phone’s name
                      </label>
                      <input
                        id="create-device-label"
                        type="text"
                        required
                        maxLength={60}
                        placeholder="e.g. Poco Phone"
                        value={deviceLabel}
                        onChange={(e) => setDeviceLabel(e.target.value)}
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !isOnline}
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-3 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
                    >
                      {submitting ? 'Creating household...' : 'Create Household'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4">
                    <div>
                      <h2 className="font-serif text-xl font-semibold text-[#102B23]">
                        Pair with an existing household
                      </h2>
                      <p className="mt-1 text-sm text-[#102B23]/70">
                        Enter the single-use invitation code or paste the invite link from your partner’s phone.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="invite-code-input"
                        className="block text-sm font-medium text-[#102B23]"
                      >
                        Invitation code or link
                      </label>
                      <div className="mt-1.5 flex gap-2">
                        <input
                          id="invite-code-input"
                          type="text"
                          required
                          placeholder="MMM-XXXX-XXXX-XXXX"
                          value={inviteInput}
                          onChange={(e) => {
                            setInviteInput(normalizeInvitationCode(e.target.value));
                            setPreviewedToken(null);
                          }}
                          className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2.5 font-mono text-sm text-[#102B23] placeholder:font-sans placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCheckCode()}
                          disabled={checkingCode || !inviteInput.trim() || !isOnline}
                          className="min-h-[44px] shrink-0 rounded-xl border border-[#173D30]/25 bg-[#F5F0E6] px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-50 transition-colors"
                        >
                          {checkingCode ? 'Checking...' : 'Verify'}
                        </button>
                      </div>
                    </div>

                    {previewedToken && (
                      <div className="rounded-xl bg-[#A5B6A1]/20 border border-[#173D30]/15 px-4 py-3 flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0 mt-0.5" />
                        <div className="text-sm text-[#102B23]">
                          <p className="font-medium">
                            Ready to join: {previewedToken.householdName}
                          </p>
                          <p className="text-xs text-[#102B23]/70 mt-0.5">
                            Valid single-use invite · Expires{' '}
                            {new Date(previewedToken.expiresAtMillis).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="join-device-label"
                        className="block text-sm font-medium text-[#102B23]"
                      >
                        This phone’s name
                      </label>
                      <input
                        id="join-device-label"
                        type="text"
                        required
                        maxLength={60}
                        placeholder="e.g. Samsung Galaxy"
                        value={deviceLabel}
                        onChange={(e) => setDeviceLabel(e.target.value)}
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !isOnline}
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-3 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
                    >
                      <KeyRound className="w-4 h-4" />
                      {submitting ? 'Pairing device...' : 'Join Household'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="mt-8 text-center text-xs text-[#102B23]/55">
        MMM · Private household kitchen sync
      </footer>
    </div>
  );
};

import { createContext, ReactNode, useContext, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Fingerprint,
  Flag,
  Gavel,
  Globe2,
  Home,
  Landmark,
  Layers,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  getMemberActivityStatus,
  isUserModerationActive,
  submitModerationReport,
} from '../lib/governanceService';
import { getDisplayUniversalId } from '../lib/universalId';
import {
  AdminDelegateRecord,
  AdminLeadApprovalRecord,
  ModerationReportReason,
  UserModerationRecord,
  UserProfile,
} from '../types/governance';

export interface UserProfileFallback {
  uid: string;
  displayName?: string;
  photoURL?: string;
  universalId?: string;
}

interface UserProfileModalContextValue {
  openUserProfile: (uid: string, fallback?: UserProfileFallback) => void;
  closeUserProfile: () => void;
}

const UserProfileModalContext = createContext<UserProfileModalContextValue>({
  openUserProfile: () => {},
  closeUserProfile: () => {},
});

export function useUserProfileModal() {
  return useContext(UserProfileModalContext);
}

export function UserBadge({
  uid,
  displayName,
  photoURL,
  size = 'sm',
  showAvatar = true,
  subtitle,
  prefix,
  className = '',
}: {
  uid: string;
  displayName: string;
  photoURL?: string;
  size?: 'xs' | 'sm' | 'md';
  showAvatar?: boolean;
  subtitle?: string;
  prefix?: string;
  className?: string;
}) {
  const { openUserProfile } = useUserProfileModal();
  const safeName = displayName?.trim() || 'Citizen';
  const avatarDim =
    size === 'xs'
      ? 'w-5 h-5 text-[10px]'
      : size === 'md'
      ? 'w-9 h-9 text-xs'
      : 'w-6 h-6 text-[11px]';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openUserProfile(uid, { uid, displayName: safeName, photoURL });
      }}
      title={`View ${safeName}'s Citizen Profile`}
      className={`inline-flex items-center gap-2 text-left group cursor-pointer bg-transparent border-0 p-0 max-w-full ${className}`}
    >
      {showAvatar &&
        (photoURL ? (
          <img
            src={photoURL}
            alt={safeName}
            referrerPolicy="no-referrer"
            className={`${avatarDim} rounded-full object-cover border border-[#D4AF37]/50 shrink-0 group-hover:border-[#D4AF37] transition-colors`}
          />
        ) : (
          <span
            className={`${avatarDim} rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#9A740B] dark:text-[#D4AF37] font-cinzel font-bold flex items-center justify-center shrink-0 group-hover:bg-[#D4AF37]/25 transition-colors`}
          >
            {safeName.slice(0, 1).toUpperCase()}
          </span>
        ))}
      <span className="min-w-0 flex flex-col">
        <span className="truncate font-semibold text-stone-800 dark:text-stone-200 group-hover:text-[#9A740B] dark:group-hover:text-[#D4AF37] group-hover:underline transition-colors">
          {prefix ? `${prefix} ` : ''}
          {safeName}
        </span>
        {subtitle && (
          <span className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
            {subtitle}
          </span>
        )}
      </span>
    </button>
  );
}

interface UserProfileModalProviderProps {
  children: ReactNode;
  allUsers: UserProfile[];
  currentUser: UserProfile | null;
  userModerations: UserModerationRecord[];
  globalCourtMemberUids: Set<string>;
  adminLeadApprovals: AdminLeadApprovalRecord[];
  adminDelegates: AdminDelegateRecord[];
  electedAdminLeadUid?: string | null;
  onNavigateProfile?: () => void;
}

export function UserProfileModalProvider({
  children,
  allUsers,
  currentUser,
  userModerations,
  globalCourtMemberUids,
  adminLeadApprovals,
  adminDelegates,
  electedAdminLeadUid,
  onNavigateProfile,
}: UserProfileModalProviderProps) {
  const [selectedTarget, setSelectedTarget] = useState<UserProfileFallback | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedAliradaUid, setCopiedAliradaUid] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ModerationReportReason>('policy_violation');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportDone, setReportDone] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const openUserProfile = (uid: string, fallback?: UserProfileFallback) => {
    setSelectedTarget({
      uid,
      displayName: fallback?.displayName,
      photoURL: fallback?.photoURL,
      universalId: fallback?.universalId,
    });
    setCopiedId(false);
    setCopiedAliradaUid(false);
    setReportOpen(false);
    setReportReason('policy_violation');
    setReportDetails('');
    setReportDone(false);
    setReportError(null);
  };

  const closeUserProfile = () => {
    setSelectedTarget(null);
  };

  const resolvedUser = selectedTarget
    ? allUsers.find((u) => u.uid === selectedTarget.uid)
    : undefined;

  const profileUid = resolvedUser?.uid || selectedTarget?.uid || '';
  const profileName = resolvedUser?.displayName || selectedTarget?.displayName || 'Alselm Citizen';
  const profilePhoto = resolvedUser?.photoURL || selectedTarget?.photoURL || '';
  const profileAliradaUid = getDisplayUniversalId(resolvedUser) ||
    (selectedTarget?.universalId && !selectedTarget.universalId.startsWith('ALS-')
      ? selectedTarget.universalId
      : '');
  const universalId = profileAliradaUid;

  const moderationRecord = profileUid
    ? userModerations.find((m) => m.uid === profileUid)
    : undefined;
  const modState = isUserModerationActive(moderationRecord);
  const activityState = resolvedUser
    ? getMemberActivityStatus(resolvedUser, userModerations)
    : null;

  const isGlobalCourt = profileUid ? globalCourtMemberUids.has(profileUid) : false;
  const leadApproval = profileUid
    ? adminLeadApprovals.find((a) => a.uid === profileUid)
    : undefined;
  const isApprovedAdmin =
    Boolean(profileUid && electedAdminLeadUid === profileUid && leadApproval?.globalCourtStatus === 'approved');
  const delegateRec = profileUid ? adminDelegates.find((d) => d.uid === profileUid) : undefined;
  const isApprovedDelegate = delegateRec?.globalCourtStatus === 'approved';

  const handleCopyId = async () => {
    if (!universalId) return;
    try {
      await navigator.clipboard.writeText(universalId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleCopyAliradaUid = async () => {
    if (!profileAliradaUid) return;
    try {
      await navigator.clipboard.writeText(profileAliradaUid);
      setCopiedAliradaUid(true);
      setTimeout(() => setCopiedAliradaUid(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !profileUid || !reportDetails.trim() || reportSubmitting) return;
    setReportSubmitting(true);
    setReportError(null);
    try {
      await submitModerationReport({
        targetType: 'user',
        targetId: profileUid,
        targetUid: profileUid,
        targetName: profileName,
        reason: reportReason,
        details: reportDetails,
        reporter: currentUser,
      });
      setReportDone(true);
      setReportOpen(false);
      setReportDetails('');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Unable to submit report right now.');
    } finally {
      setReportSubmitting(false);
    }
  };

  return (
    <UserProfileModalContext.Provider value={{ openUserProfile, closeUserProfile }}>
      {children}

      {selectedTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={closeUserProfile}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${profileName} Citizen Profile`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] shadow-2xl p-6 space-y-5"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {profilePhoto ? (
                  <img
                    src={profilePhoto}
                    alt={profileName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover border-2 border-[#D4AF37]/60 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/50 flex items-center justify-center font-cinzel text-2xl font-bold text-[#9A740B] dark:text-[#D4AF37] shrink-0">
                    {profileName.slice(0, 1).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <h3 className="font-cinzel text-xl font-bold text-stone-900 dark:text-stone-100 truncate">
                    {profileName}
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <Fingerprint className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span className="text-stone-500 dark:text-stone-400 shrink-0">Universal ID (Alirada UID):</span>
                    {universalId ? (
                      <>
                        <span
                          className="font-mono font-semibold text-[#9A740B] dark:text-[#D4AF37] truncate notranslate"
                          translate="no"
                        >
                          {universalId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyId()}
                          className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-[#9A740B] dark:hover:text-[#D4AF37] cursor-pointer shrink-0"
                        >
                          {copiedId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedId ? 'Copied' : 'Copy'}</span>
                        </button>
                      </>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        Alirada UID not added yet
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <Wallet className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span className="text-stone-500 dark:text-stone-400 shrink-0">Alirada Payments:</span>
                    {profileAliradaUid ? (
                      <button
                        type="button"
                        onClick={() => void handleCopyAliradaUid()}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer shrink-0"
                      >
                        {copiedAliradaUid ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedAliradaUid ? 'Copied UID' : 'Verified for Pay / Receive'}</span>
                      </button>
                    ) : (
                      <span className="text-stone-500 dark:text-stone-400">Required to pay or get paid</span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={closeUserProfile}
                aria-label="Close profile"
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Authority, Activity & Moderation Standing */}
            {(activityState || isGlobalCourt || isApprovedAdmin || isApprovedDelegate || modState.restricted) && (
              <div className="flex flex-wrap gap-2">
                {activityState && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                      activityState.active
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/70 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        activityState.active ? 'bg-emerald-500' : 'bg-stone-400'
                      }`}
                    />
                    {activityState.statusLabel} · {activityState.detail}
                  </span>
                )}
                {isGlobalCourt && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/12 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                    <Gavel className="w-3.5 h-3.5" />
                    Global Court Member (Highest Authority)
                  </span>
                )}
                {isApprovedAdmin && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <Crown className="w-3.5 h-3.5" />
                    Approved Admin Panel Lead
                  </span>
                )}
                {isApprovedDelegate && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-500/40 bg-blue-500/10 text-xs font-semibold text-blue-700 dark:text-blue-300">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Global-Court Approved Admin Delegate
                  </span>
                )}
                {modState.restricted && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-500/10 text-xs font-semibold text-red-700 dark:text-red-300">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {modState.kind === 'blocked'
                      ? 'Account Blocked'
                      : `Frozen until ${new Date(modState.untilMs || 0).toLocaleString()}`}
                  </span>
                )}
              </div>
            )}

            {/* Civic Bio */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-4 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Civic Bio &amp; Role Statement
              </div>
              <p className="text-sm text-stone-700 dark:text-stone-200 whitespace-pre-line">
                {resolvedUser?.bio?.trim()
                  ? resolvedUser.bio
                  : currentUser
                  ? 'No civic bio shared yet.'
                  : 'Sign in with Google to load complete citizen jurisdiction details and bio.'}
              </p>
            </div>

            {/* 5 Levels of Belonging */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                5 Governance Levels of Belonging
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex items-center gap-2.5">
                  <Globe2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">Global Level</div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                      Global Commons
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex items-center gap-2.5">
                  <Landmark className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">Country</div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {resolvedUser?.countryName || 'Not set'}
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">City</div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {resolvedUser?.cityName || 'Not set'}
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">District</div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {resolvedUser?.districtName || 'Not set'}
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2 rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex items-center gap-2.5">
                  <Home className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">Family</div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {resolvedUser?.familyName || 'Not set (or awaiting majority approval)'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {reportDone && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                Report submitted to the Admin Panel for review.
              </div>
            )}

            {reportOpen && currentUser && currentUser.uid !== profileUid && (
              <form
                onSubmit={handleSubmitReport}
                className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Report {profileName} to Admin Panel</span>
                </div>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value as ModerationReportReason)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="policy_violation">Governance / Policy Violation</option>
                  <option value="harassment">Harassment or Abuse</option>
                  <option value="spam">Spam or Coordinated Manipulation</option>
                  <option value="fraud">Fraud or Payment Misconduct</option>
                  <option value="impersonation">Impersonation</option>
                  <option value="other">Other</option>
                </select>
                <textarea
                  rows={3}
                  required
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe the incident or provide links/evidence..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                />
                {reportError && <p className="text-xs text-red-500">{reportError}</p>}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            )}

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
              {currentUser && currentUser.uid === profileUid ? (
                <button
                  type="button"
                  onClick={() => {
                    closeUserProfile();
                    if (onNavigateProfile) onNavigateProfile();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
                >
                  Edit My Profile &amp; Belongings
                </button>
              ) : currentUser ? (
                <button
                  type="button"
                  onClick={() => setReportOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-semibold cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {reportOpen ? 'Hide Report Form' : 'Report User'}
                </button>
              ) : (
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  Sign in to view full details or report a user.
                </span>
              )}

              <button
                type="button"
                onClick={closeUserProfile}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer ml-auto"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </UserProfileModalContext.Provider>
  );
}

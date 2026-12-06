import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Flag,
  Gavel,
  Globe,
  History,
  Lock,
  MessageSquare,
  Pencil,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Vote,
  XCircle,
} from 'lucide-react';
import {
  castChangeableVote,
  delegateAdminTasks,
  editCandidateWithHistory,
  isUserModerationActive,
  registerCandidate,
  replyAdminContactMessage,
  reviewAdminDelegateByGlobalCourt,
  reviewAdminLeadByGlobalCourt,
  saveAliradaPaymentConfig,
  setGroupBlockStatus,
  setUserContactMuteStatus,
  setUserModerationStatus,
  submitAdminLeadForGlobalCourt,
  syncGlobalCourtSeat,
  updateModerationReportStatus,
} from '../lib/governanceService';
import { ALIRADA_QUICKPAY_CONFIG } from '../lib/alirada';
import { getDisplayUniversalId } from '../lib/universalId';
import {
  AdminContactMessage,
  AdminDelegateRecord,
  AdminDelegateTask,
  AdminLeadApprovalRecord,
  BlockedGroupRecord,
  Candidate,
  CivicEntity,
  GovernanceLevel,
  Jurisdiction,
  LEVEL_ORDER,
  LEVEL_SPECS,
  ParticipationHistoryEntry,
  PlatformPaymentConfig,
  UserModerationRecord,
  UserProfile,
  UserReport,
  VoteRecord,
} from '../types/governance';
import { ParticipationHistoryModal } from './ParticipationHistoryModal';
import { LinkifiedText } from './StepGuide';
import { UserBadge } from './UserProfileContext';

interface AdminPanelViewProps {
  currentUser: UserProfile | null;
  userEmail?: string | null;
  allUsers: UserProfile[];
  jurisdictions: Jurisdiction[];
  entities: CivicEntity[];
  candidates: Candidate[];
  votes: VoteRecord[];
  reports: UserReport[];
  userModerations: UserModerationRecord[];
  blockedGroups: BlockedGroupRecord[];
  aliradaConfig: PlatformPaymentConfig;
  adminDelegates: AdminDelegateRecord[];
  adminLeadApprovals: AdminLeadApprovalRecord[];
  globalCourtMemberUids: Set<string>;
  isGlobalCourtMember: boolean;
  myGlobalCourtProof: {
    level: 'global' | 'national';
    scopeId: string;
    scopeName: string;
    candidateId: string;
    voteId: string;
  } | null;
  hasSyncedGlobalCourtSeat: boolean;
  participationHistory?: ParticipationHistoryEntry[];
  adminMessages?: AdminContactMessage[];
  isUserRestricted?: boolean;
  onSignIn: () => void;
}

type AdminTab = 'reports' | 'groups' | 'contacts' | 'payments' | 'election' | 'global_court';

const TASK_LABELS: Record<AdminDelegateTask, string> = {
  moderate_users: 'Moderate & Freeze/Block Users',
  moderate_groups: 'Block / Unblock Groups & Entities',
  manage_payments: 'Manage Alirada SDK Amount & Code',
  all_admin: 'Full Admin Panel Authority',
};

const FREEZE_PRESETS = [
  { label: '1 Hour', hours: 1 },
  { label: '24 Hours', hours: 24 },
  { label: '3 Days', hours: 72 },
  { label: '7 Days', hours: 168 },
  { label: '30 Days', hours: 720 },
];

export function AdminPanelView({
  currentUser,
  allUsers,
  jurisdictions,
  entities,
  candidates,
  votes,
  reports,
  userModerations,
  blockedGroups,
  aliradaConfig,
  adminDelegates,
  adminLeadApprovals,
  globalCourtMemberUids,
  isGlobalCourtMember,
  myGlobalCourtProof,
  hasSyncedGlobalCourtSeat,
  participationHistory = [],
  adminMessages = [],
  isUserRestricted = false,
  onSignIn,
}: AdminPanelViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('reports');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [contactReplies, setContactReplies] = useState<Record<string, string>>({});

  // Reports & User Moderation state
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('open');
  const [userSearch, setUserSearch] = useState('');
  const [selectedModUserUid, setSelectedModUserUid] = useState('');
  const [freezeHours, setFreezeHours] = useState<number>(24);
  const [freezeLabel, setFreezeLabel] = useState('24 Hours');
  const [modReason, setModReason] = useState('');

  // Groups Block / Unblock state
  const [groupLevelFilter, setGroupLevelFilter] = useState<'all' | GovernanceLevel>('all');
  const [groupTypeFilter, setGroupTypeFilter] = useState<'all' | 'jurisdiction' | 'entity'>('all');
  const [groupSearch, setGroupSearch] = useState('');
  const [groupBlockReason, setGroupBlockReason] = useState('');

  // Alirada Config state
  const [sdkPoints, setSdkPoints] = useState(String(aliradaConfig.pointsAmount));
  const [sdkRefCode, setSdkRefCode] = useState(aliradaConfig.refCode);
  const [sdkPreviewToken, setSdkPreviewToken] = useState(aliradaConfig.previewToken);
  const [sdkQuickPayCode, setSdkQuickPayCode] = useState(
    aliradaConfig.quickPayWidgetCode || ALIRADA_QUICKPAY_CONFIG.widgetCode
  );
  const [sdkQuickPayToken, setSdkQuickPayToken] = useState(
    aliradaConfig.quickPayPreviewToken || ALIRADA_QUICKPAY_CONFIG.previewToken
  );

  // Admin Lead Candidacy & Delegation state
  const [adminManifesto, setAdminManifesto] = useState('');
  const [delegateTargetUid, setDelegateTargetUid] = useState('');
  const [delegateTasks, setDelegateTasks] = useState<AdminDelegateTask[]>(['moderate_users']);
  const [courtNote, setCourtNote] = useState('');

  // Admin Lead Candidate Edit & History state
  const [editingAdminCandId, setEditingAdminCandId] = useState<string | null>(null);
  const [editAdminManifesto, setEditAdminManifesto] = useState('');
  const [editAdminReason, setEditAdminReason] = useState('');
  const [adminEditBusy, setAdminEditBusy] = useState(false);
  const [adminCandHistoryTarget, setAdminCandHistoryTarget] = useState<Candidate | null>(null);

  useEffect(() => {
    setSdkPoints(String(aliradaConfig.pointsAmount));
    setSdkRefCode(aliradaConfig.refCode);
    setSdkPreviewToken(aliradaConfig.previewToken);
    setSdkQuickPayCode(aliradaConfig.quickPayWidgetCode || ALIRADA_QUICKPAY_CONFIG.widgetCode);
    setSdkQuickPayToken(aliradaConfig.quickPayPreviewToken || ALIRADA_QUICKPAY_CONFIG.previewToken);
  }, [
    aliradaConfig.pointsAmount,
    aliradaConfig.refCode,
    aliradaConfig.previewToken,
    aliradaConfig.quickPayWidgetCode,
    aliradaConfig.quickPayPreviewToken,
  ]);

  // Compute Admin Lead Election state
  const adminCandidates = candidates.filter((c) => c.targetType === 'admin_lead');
  const adminVotes = votes.filter((v) => v.targetKey === 'elec_admin_panel');
  const myAdminVote = currentUser ? adminVotes.find((v) => v.uid === currentUser.uid) : undefined;

  let electedAdminCandidate: Candidate | undefined;
  let topAdminVotes = 0;
  for (const c of adminCandidates) {
    const count = adminVotes.filter((v) => v.choice === c.uid).length;
    if (count > topAdminVotes) {
      topAdminVotes = count;
      electedAdminCandidate = c;
    }
  }

  const electedAdminApproval = electedAdminCandidate
    ? adminLeadApprovals.find((a) => a.uid === electedAdminCandidate.uid)
    : undefined;
  const isApprovedAdminLead = Boolean(
    currentUser &&
      electedAdminCandidate &&
      currentUser.uid === electedAdminCandidate.uid &&
      electedAdminApproval?.globalCourtStatus === 'approved'
  );

  const myDelegateRecord = currentUser
    ? adminDelegates.find((d) => d.uid === currentUser.uid && d.globalCourtStatus === 'approved')
    : undefined;
  const hasTaskPermission = (task: AdminDelegateTask) =>
    isGlobalCourtMember ||
    isApprovedAdminLead ||
    Boolean(
      myDelegateRecord &&
        (myDelegateRecord.tasks.includes('all_admin') || myDelegateRecord.tasks.includes(task))
    );

  const canModerateUsers = hasTaskPermission('moderate_users');
  const canModerateGroups = hasTaskPermission('moderate_groups');
  const canManagePayments = hasTaskPermission('manage_payments');
  const canDelegate = isGlobalCourtMember || isApprovedAdminLead;

  const showNotice = (kind: 'success' | 'error', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleModAction = async (
    targetUid: string,
    targetName: string,
    status: 'active' | 'frozen' | 'blocked',
    customHours?: number,
    customLabel?: string
  ) => {
    if (!currentUser || !canModerateUsers || busy) return;
    setBusy(true);
    try {
      await setUserModerationStatus({
        targetUid,
        targetName,
        status,
        freezeHours: customHours,
        freezeDurationLabel: customLabel,
        reason: modReason,
        actor: currentUser,
      });
      setModReason('');
      showNotice(
        'success',
        status === 'blocked'
          ? `${targetName} has been blocked.`
          : status === 'frozen'
          ? `${targetName} has been frozen for ${customLabel || `${customHours || 24}h`}.`
          : `${targetName} has been unblocked.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to update user moderation.');
    } finally {
      setBusy(false);
    }
  };

  const handleMuteToggle = async (targetUid: string, targetName: string, currentlyMuted: boolean) => {
    if (!currentUser || !canModerateUsers || busy) return;
    setBusy(true);
    try {
      await setUserContactMuteStatus({
        targetUid,
        targetName,
        muted: !currentlyMuted,
        actor: currentUser,
      });
      showNotice(
        'success',
        !currentlyMuted
          ? `${targetName} has been muted from contacting Admin.`
          : `${targetName} has been unmuted for Admin contact.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to update mute status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendContactReply = async (msg: AdminContactMessage) => {
    if (!currentUser || !canModerateUsers || busy) return;
    const text = (contactReplies[msg.id] || '').trim();
    if (!text) return;
    setBusy(true);
    try {
      await replyAdminContactMessage({
        contactMessage: msg,
        reply: text,
        actor: currentUser,
      });
      setContactReplies((prev) => ({ ...prev, [msg.id]: '' }));
      showNotice('success', `Sent Admin reply to ${msg.senderName}.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to reply to contact message.');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveReport = async (report: UserReport, status: 'resolved' | 'dismissed') => {
    if (!currentUser || (!canModerateUsers && !canModerateGroups) || busy) return;
    setBusy(true);
    try {
      await updateModerationReportStatus({
        reportId: report.id,
        status,
        reviewer: currentUser,
      });
      showNotice('success', `Report marked as ${status}.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to update report.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleGroupBlock = async (item: {
    id: string;
    groupType: 'jurisdiction' | 'entity';
    level: GovernanceLevel;
    name: string;
    currentlyBlocked: boolean;
  }) => {
    if (!currentUser || !canModerateGroups || busy) return;
    setBusy(true);
    try {
      await setGroupBlockStatus({
        groupId: item.id,
        groupType: item.groupType,
        level: item.level,
        name: item.name,
        blocked: !item.currentlyBlocked,
        reason: !item.currentlyBlocked ? groupBlockReason : undefined,
        actor: currentUser,
      });
      setGroupBlockReason('');
      showNotice(
        'success',
        `${item.name} (${LEVEL_SPECS[item.level].shortLabel}) ${
          !item.currentlyBlocked ? 'blocked' : 'unblocked'
        }.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to update group status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncPreviewTokenFields = () => {
    try {
      const normalized = sdkPreviewToken.trim().replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
      const parsed = JSON.parse(atob(padded)) as Record<string, unknown>;
      parsed.ref_code = sdkRefCode.trim();
      parsed.points_amount = Math.max(1, Number(sdkPoints) || 60);
      const nextB64 = btoa(JSON.stringify(parsed)).replace(/=+$/, '');
      setSdkPreviewToken(nextB64);
      showNotice('success', 'Updated previewToken JSON payload with current Code & Points.');
    } catch {
      showNotice('error', 'Could not decode base64 JSON in previewToken; edit token directly if custom.');
    }
  };

  const handleSaveAliradaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canManagePayments || busy) return;
    setBusy(true);
    try {
      await saveAliradaPaymentConfig({
        refCode: sdkRefCode,
        pointsAmount: Number(sdkPoints) || 60,
        previewToken: sdkPreviewToken,
        quickPayWidgetCode: sdkQuickPayCode,
        quickPayPreviewToken: sdkQuickPayToken,
        actor: currentUser,
      });
      showNotice('success', 'Alirada C2P & Quick-Pay SDK settings saved and active platform-wide.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to save payment settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleNominateAdminLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !adminManifesto.trim() || busy) return;
    setBusy(true);
    try {
      const cand = await registerCandidate({
        targetType: 'admin_lead',
        level: 'global',
        scopeId: 'admin_panel',
        user: currentUser,
        manifesto: adminManifesto,
        steps: [],
        amountUsd: 0,
      });
      await submitAdminLeadForGlobalCourt({
        user: currentUser,
        candidateId: cand.id,
      });
      setAdminManifesto('');
      showNotice('success', 'Registered as Admin Panel Leader candidate.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to register candidacy.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelegateTasks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canDelegate || !delegateTargetUid || delegateTasks.length === 0 || busy) return;
    const targetUser = allUsers.find((u) => u.uid === delegateTargetUid);
    if (!targetUser) return;
    setBusy(true);
    try {
      await delegateAdminTasks({
        targetUser,
        tasks: delegateTasks,
        actor: currentUser,
        approveImmediately: isGlobalCourtMember,
      });
      setDelegateTargetUid('');
      showNotice(
        'success',
        isGlobalCourtMember
          ? `Delegated tasks to ${targetUser.displayName} (Approved by Global Court).`
          : `Delegated tasks to ${targetUser.displayName} — awaiting Global Court Member approval.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to delegate tasks.');
    } finally {
      setBusy(false);
    }
  };

  const filteredReports = reports.filter((r) =>
    reportFilter === 'all' ? true : r.status === reportFilter
  );

  const filteredUsers = allUsers.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return (
      u.displayName.toLowerCase().includes(q) ||
      (getDisplayUniversalId(u) || '').toLowerCase().includes(q)
    );
  });

  const blockedGroupMap = new Map<string, BlockedGroupRecord>();
  for (const bg of blockedGroups) blockedGroupMap.set(bg.id, bg);

  const allGroups: Array<{
    id: string;
    groupType: 'jurisdiction' | 'entity';
    level: GovernanceLevel;
    name: string;
    subtitle: string;
    currentlyBlocked: boolean;
    reason?: string;
  }> = [
    ...jurisdictions.map((j) => {
      const rec = blockedGroupMap.get(j.id);
      return {
        id: j.id,
        groupType: 'jurisdiction' as const,
        level: j.level,
        name: j.name,
        subtitle: `${LEVEL_SPECS[j.level].label} Territory`,
        currentlyBlocked: Boolean(rec?.blocked),
        reason: rec?.reason,
      };
    }),
    ...entities.map((e) => {
      const rec = blockedGroupMap.get(e.id);
      return {
        id: e.id,
        groupType: 'entity' as const,
        level: e.level,
        name: e.name,
        subtitle: `${LEVEL_SPECS[e.level].shortLabel} Entity · ${e.department} (${e.scopeName})`,
        currentlyBlocked: Boolean(rec?.blocked),
        reason: rec?.reason,
      };
    }),
  ].filter((item) => {
    if (groupLevelFilter !== 'all' && item.level !== groupLevelFilter) return false;
    if (groupTypeFilter !== 'all' && item.groupType !== groupTypeFilter) return false;
    if (groupSearch.trim()) {
      const q = groupSearch.trim().toLowerCase();
      return item.name.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q);
    }
    return true;
  });

  const globalCourtMembersList = Array.from(globalCourtMemberUids).map((uid) => {
    const profile = allUsers.find((u) => u.uid === uid);
    return {
      uid,
      displayName: profile?.displayName || 'Global Court Member',
      photoURL: profile?.photoURL,
    };
  });

  const selectedModUser = allUsers.find((u) => u.uid === selectedModUserUid);

  const adminTabs: Array<{ id: AdminTab; label: string; badge?: number }> = [
    {
      id: 'reports',
      label: 'Reported Users & Freeze/Block',
      badge: reports.filter((r) => r.status === 'open').length || undefined,
    },
    {
      id: 'groups',
      label: 'Block / Unblock Groups',
      badge: blockedGroups.filter((b) => b.blocked).length || undefined,
    },
    {
      id: 'contacts',
      label: 'Blocked Contacts & Mute',
      badge: adminMessages.filter((m) => m.status === 'open').length || undefined,
    },
    { id: 'payments', label: 'Alirada SDK Settings' },
    { id: 'election', label: 'Admin Election & Delegates' },
    {
      id: 'global_court',
      label: 'Global Court Authority',
      badge:
        adminDelegates.filter((d) => d.globalCourtStatus === 'pending').length +
          (electedAdminCandidate && electedAdminApproval?.globalCourtStatus !== 'approved' ? 1 : 0) ||
        undefined,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header & Role Summary */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              <Shield className="w-4 h-4" />
              <span>Admin Panel · Global Court Highest Authority</span>
            </div>
            <h1 className="font-cinzel text-2xl sm:text-3xl font-bold text-stone-900 dark:text-[#F4E7C1]">
              Moderation, Payment SDK &amp; Delegation Console
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 max-w-3xl">
              Review reported citizens, block or freeze accounts for custom periods, block/unblock groups or entities at any governance level, configure Alirada JS SDK fees, elect the Admin Panel Leader, and enforce Global Court approval.
            </p>
          </div>

          {!currentUser ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 cursor-pointer"
            >
              Sign in with Google
            </button>
          ) : (
            <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
              {isGlobalCourtMember && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                  <Gavel className="w-3.5 h-3.5" />
                  Global Court Member (Highest Authority)
                </span>
              )}
              {isApprovedAdminLead && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Crown className="w-3.5 h-3.5" />
                  Approved Admin Panel Leader
                </span>
              )}
              {myDelegateRecord && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-blue-500/40 bg-blue-500/10 text-xs font-semibold text-blue-700 dark:text-blue-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Approved Delegate ({myDelegateRecord.tasks.join(', ')})
                </span>
              )}
              {!isGlobalCourtMember && !isApprovedAdminLead && !myDelegateRecord && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-500 dark:text-stone-400">
                  <Vote className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Voter &amp; Candidate Access (Vote in Admin Election tab)
                </span>
              )}
            </div>
          )}
        </div>

        {myGlobalCourtProof && !hasSyncedGlobalCourtSeat && currentUser && (
          <div className="rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#8A6708] dark:text-[#F4E7C1]">
              You are an elected <strong>{LEVEL_SPECS[myGlobalCourtProof.level].shortLabel} Leader</strong> ({myGlobalCourtProof.scopeName}). Activate your verified Global Court seat to approve or reject the Admin Panel Lead and delegates.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await syncGlobalCourtSeat({
                    user: currentUser,
                    ...myGlobalCourtProof,
                  });
                  showNotice('success', 'Global Court Authority Seat activated.');
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              Activate Global Court Seat
            </button>
          </div>
        )}

        {/* Sub-Navigation */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
          {adminTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#D4AF37] text-stone-950 font-semibold'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <span>{t.label}</span>
              {t.badge ? (
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                    activeTab === t.id
                      ? 'bg-stone-950/15 text-stone-950'
                      : 'bg-[#D4AF37]/20 text-[#9A740B] dark:text-[#D4AF37]'
                  }`}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.kind === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* TAB 1: REPORTED USERS & TIMED FREEZE / BLOCK */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          {/* Quick Direct Citizen Moderation */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-cinzel font-semibold text-stone-900 dark:text-stone-100">
                <ShieldAlert className="w-4 h-4 text-[#D4AF37]" />
                <span>Citizen Moderation Control (Block / Unblock / Timed Freeze)</span>
              </div>
              {!canModerateUsers && (
                <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                  <Lock className="w-3.5 h-3.5" />
                  Requires Global Court Member, Approved Admin Lead, or Approved Delegate
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Search &amp; Select Citizen
                </label>
                <div className="relative mb-1.5">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filter by name or ALS ID..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                </div>
                <select
                  value={selectedModUserUid}
                  onChange={(e) => setSelectedModUserUid(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="">Choose citizen...</option>
                  {filteredUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({getDisplayUniversalId(u) || 'No Alirada UID'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Freeze Duration
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {FREEZE_PRESETS.map((p) => (
                    <button
                      key={p.hours}
                      type="button"
                      onClick={() => {
                        setFreezeHours(p.hours);
                        setFreezeLabel(p.label);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                        freezeHours === p.hours
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                          : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={8760}
                    value={freezeHours}
                    onChange={(e) => {
                      const h = Math.max(1, Number(e.target.value) || 1);
                      setFreezeHours(h);
                      setFreezeLabel(`${h} ${h === 1 ? 'Hour' : 'Hours'}`);
                    }}
                    className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  <span className="text-xs text-stone-500">hours custom</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Moderation Reason / Audit Note
                </label>
                <textarea
                  rows={3}
                  value={modReason}
                  onChange={(e) => setModReason(e.target.value)}
                  placeholder="Optional explanation recorded on the citizen's moderation notice..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                />
              </div>
            </div>

            {selectedModUser && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-200 dark:border-stone-800">
                <UserBadge
                  uid={selectedModUser.uid}
                  displayName={selectedModUser.displayName}
                  photoURL={selectedModUser.photoURL}
                  subtitle={getDisplayUniversalId(selectedModUser) || 'Alirada UID not added'}
                  size="md"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!canModerateUsers || busy}
                    onClick={() =>
                      handleModAction(
                        selectedModUser.uid,
                        selectedModUser.displayName,
                        'frozen',
                        freezeHours,
                        freezeLabel
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Freeze ({freezeLabel})
                  </button>
                  <button
                    type="button"
                    disabled={!canModerateUsers || busy}
                    onClick={() =>
                      handleModAction(selectedModUser.uid, selectedModUser.displayName, 'blocked')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Block User
                  </button>
                  <button
                    type="button"
                    disabled={!canModerateUsers || busy}
                    onClick={() =>
                      handleModAction(selectedModUser.uid, selectedModUser.displayName, 'active')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Unblock / Unfreeze
                  </button>
                  {(() => {
                    const modRec = userModerations.find((m) => m.uid === selectedModUser.uid);
                    const isMuted = Boolean(modRec?.contactMuted);
                    return (
                      <button
                        type="button"
                        disabled={!canModerateUsers || busy}
                        onClick={() =>
                          void handleMuteToggle(
                            selectedModUser.uid,
                            selectedModUser.displayName,
                            isMuted
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                          isMuted
                            ? 'border border-amber-500/40 text-amber-700 dark:text-amber-300'
                            : 'border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {isMuted ? (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            Unmute Contact
                          </>
                        ) : (
                          <>
                            <VolumeX className="w-3.5 h-3.5" />
                            Mute Contact
                          </>
                        )}
                      </button>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Active Moderations */}
          {userModerations.some((m) => isUserModerationActive(m).restricted) && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-3">
              <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                Currently Blocked or Frozen Citizens
              </h3>
              <div className="divide-y divide-stone-200 dark:divide-stone-800">
                {userModerations
                  .filter((m) => isUserModerationActive(m).restricted)
                  .map((m) => {
                    const profile = allUsers.find((u) => u.uid === m.uid);
                    const state = isUserModerationActive(m);
                    return (
                      <div
                        key={m.uid}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <UserBadge
                              uid={m.uid}
                              displayName={profile?.displayName || m.displayName}
                              photoURL={profile?.photoURL}
                              size="sm"
                            />
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                state.kind === 'blocked'
                                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {state.kind === 'blocked'
                                ? 'Blocked'
                                : `Frozen until ${new Date(state.untilMs || 0).toLocaleString()}`}
                            </span>
                          </div>
                          {m.reason && (
                            <p className="text-xs text-stone-500 dark:text-stone-400">{m.reason}</p>
                          )}
                        </div>
                        {canModerateUsers && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleModAction(m.uid, profile?.displayName || m.displayName, 'active')
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 text-xs font-semibold shrink-0 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            Unblock / Restore
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Reported Users Inbox */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-cinzel font-semibold text-stone-900 dark:text-stone-100">
                <Flag className="w-4 h-4 text-[#D4AF37]" />
                <span>Reported Users &amp; Content Queue</span>
              </div>
              <div className="flex items-center gap-1.5">
                {(['open', 'resolved', 'dismissed', 'all'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                      reportFilter === st
                        ? 'bg-[#D4AF37] text-stone-950 font-semibold'
                        : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredReports.length === 0 ? (
              <div className="p-6 text-center text-xs text-stone-500 dark:text-stone-400 border border-dashed border-stone-200 dark:border-stone-800 rounded-xl">
                No {reportFilter === 'all' ? '' : reportFilter} reports right now. Citizens can report accounts from any Citizen Profile modal.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredReports.map((rep) => {
                  const targetProfile = rep.targetUid
                    ? allUsers.find((u) => u.uid === rep.targetUid)
                    : undefined;
                  const reporterProfile = allUsers.find((u) => u.uid === rep.reporterUid);
                  return (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                              {rep.reason.replace('_', ' ')}
                            </span>
                            <span className="text-stone-400">·</span>
                            <span className="text-stone-500 capitalize">{rep.targetType}</span>
                            <span className="text-stone-400">·</span>
                            <span
                              className={`font-semibold capitalize ${
                                rep.status === 'open'
                                  ? 'text-red-600 dark:text-red-400'
                                  : rep.status === 'resolved'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-stone-500'
                              }`}
                            >
                              {rep.status}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="text-xs text-stone-500">Target:</span>
                            {rep.targetUid ? (
                              <UserBadge
                                uid={rep.targetUid}
                                displayName={targetProfile?.displayName || rep.targetName}
                                photoURL={targetProfile?.photoURL}
                                size="sm"
                              />
                            ) : (
                              <span className="font-semibold text-stone-900 dark:text-stone-100">
                                {rep.targetName}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-xs text-stone-500 flex items-center gap-1.5">
                          <span>Reported by</span>
                          <UserBadge
                            uid={rep.reporterUid}
                            displayName={reporterProfile?.displayName || rep.reporterName}
                            photoURL={reporterProfile?.photoURL}
                            size="xs"
                          />
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 bg-stone-50 dark:bg-[#0B0D12] p-3 rounded-lg">
                        {rep.details}
                      </p>

                      {canModerateUsers && (
                        <div className="flex flex-wrap items-center gap-2">
                          {rep.targetUid && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleModAction(
                                    rep.targetUid!,
                                    targetProfile?.displayName || rep.targetName,
                                    'frozen',
                                    freezeHours,
                                    freezeLabel
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                <Clock className="w-3 h-3" />
                                Freeze ({freezeLabel})
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleModAction(
                                    rep.targetUid!,
                                    targetProfile?.displayName || rep.targetName,
                                    'blocked'
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                <Ban className="w-3 h-3" />
                                Block
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleModAction(
                                    rep.targetUid!,
                                    targetProfile?.displayName || rep.targetName,
                                    'active'
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                              >
                                <Unlock className="w-3 h-3" />
                                Unblock
                              </button>
                            </>
                          )}
                          {rep.status === 'open' && (
                            <div className="flex items-center gap-2 ml-auto">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleResolveReport(rep, 'resolved')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                Mark Resolved
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleResolveReport(rep, 'dismissed')}
                                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BLOCK / UNBLOCK GROUPS AT ANY LEVEL */}
      {activeTab === 'groups' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                Block or Unblock Any Territory, Group, or Entity
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Applies across all 5 governance levels (Global, National, City, District, Family) for both Jurisdictions and Entities.
              </p>
            </div>
            {!canModerateGroups && (
              <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                <Lock className="w-3.5 h-3.5" />
                Requires Global Court Member, Approved Admin Lead, or Approved Delegate
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder="Search group or entity name..."
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            />
            <select
              value={groupLevelFilter}
              onChange={(e) => setGroupLevelFilter(e.target.value as 'all' | GovernanceLevel)}
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            >
              <option value="all">All 5 Levels</option>
              {LEVEL_ORDER.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {LEVEL_SPECS[lvl].label}
                </option>
              ))}
            </select>
            <select
              value={groupTypeFilter}
              onChange={(e) =>
                setGroupTypeFilter(e.target.value as 'all' | 'jurisdiction' | 'entity')
              }
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            >
              <option value="all">Territories &amp; Entities</option>
              <option value="jurisdiction">Territories / Families Only</option>
              <option value="entity">Civic Entities Only</option>
            </select>
            <input
              type="text"
              value={groupBlockReason}
              onChange={(e) => setGroupBlockReason(e.target.value)}
              placeholder="Reason for blocking (optional)..."
              className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {allGroups.map((item) => (
              <div
                key={`${item.groupType}_${item.id}`}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                      {item.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        item.currentlyBlocked
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {item.currentlyBlocked ? 'BLOCKED' : 'ACTIVE'}
                    </span>
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">{item.subtitle}</div>
                  {item.currentlyBlocked && item.reason && (
                    <div className="text-xs text-red-600 dark:text-red-400">
                      Reason: {item.reason}
                    </div>
                  )}
                </div>

                {canModerateGroups && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleGroupBlock(item)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-40 ${
                      item.currentlyBlocked
                        ? 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                        : 'bg-red-600 hover:bg-red-500 text-white'
                    }`}
                  >
                    {item.currentlyBlocked ? (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        Unblock Group
                      </>
                    ) : (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        Block Group
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: BLOCKED USER CONTACTS & MUTE */}
      {activeTab === 'contacts' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                <MessageSquare className="w-4 h-4" />
                <span>Suspended Citizens &amp; Blocked Groups Contact Inbox</span>
              </div>
              <h2 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                Blocked Contacts &amp; Mute Control ({adminMessages.length})
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Blocked citizens or members of blocked Countries, Cities, Districts, Families, or Entities cannot view or access the platform except contacting Admin here. Reply or mute abusive accounts.
              </p>
            </div>
          </div>

          {adminMessages.length === 0 ? (
            <div className="p-6 text-center text-xs text-stone-500 dark:text-stone-400 border border-dashed border-stone-200 dark:border-stone-800 rounded-xl">
              No messages from blocked users or blocked group members yet.
            </div>
          ) : (
            <div className="space-y-3">
              {adminMessages.map((msg) => {
                const modRec = userModerations.find((m) => m.uid === msg.senderUid);
                const isMuted = Boolean(modRec?.contactMuted);
                const senderProfile = allUsers.find((u) => u.uid === msg.senderUid);
                return (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <UserBadge
                            uid={msg.senderUid}
                            displayName={senderProfile?.displayName || msg.senderName}
                            photoURL={senderProfile?.photoURL || msg.senderPhoto}
                            subtitle={msg.senderAliradaUid || getDisplayUniversalId(senderProfile) || 'No Alirada UID'}
                            size="sm"
                          />
                          <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-700 dark:text-red-300 text-[10px] font-semibold uppercase">
                            {msg.lockoutSource}: {msg.lockoutScopeName}
                          </span>
                          {isMuted && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold uppercase">
                              MUTED
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-stone-500 uppercase">
                            {msg.status}
                          </span>
                        </div>
                        {msg.blockReason && (
                          <div className="text-[11px] text-stone-500 dark:text-stone-400">
                            Block Reason: {msg.blockReason}
                          </div>
                        )}
                      </div>

                      {canModerateUsers && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleMuteToggle(
                              msg.senderUid,
                              senderProfile?.displayName || msg.senderName,
                              isMuted
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isMuted
                              ? 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                              : 'bg-amber-600 hover:bg-amber-500 text-white'
                          }`}
                        >
                          {isMuted ? (
                            <>
                              <Volume2 className="w-3.5 h-3.5" />
                              Unmute User
                            </>
                          ) : (
                            <>
                              <VolumeX className="w-3.5 h-3.5" />
                              Mute User
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <p className="text-xs sm:text-sm text-stone-800 dark:text-stone-200 bg-white dark:bg-[#131720] p-3 rounded-lg border border-stone-200 dark:border-stone-800 whitespace-pre-line break-words">
                      {msg.message}
                    </p>

                    {msg.adminReply && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          Admin Reply ({msg.repliedByName || 'Admin'})
                        </div>
                        <p className="text-stone-700 dark:text-stone-200 whitespace-pre-line">
                          {msg.adminReply}
                        </p>
                      </div>
                    )}

                    {canModerateUsers && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={contactReplies[msg.id] || ''}
                          onChange={(e) =>
                            setContactReplies((prev) => ({ ...prev, [msg.id]: e.target.value }))
                          }
                          placeholder={`Reply to ${msg.senderName}...`}
                          maxLength={1500}
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                        />
                        <button
                          type="button"
                          disabled={busy || !(contactReplies[msg.id] || '').trim()}
                          onClick={() => void handleSendContactReply(msg)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-40"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Reply
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ALIRADA EMBEDDED JS SDK PAYMENT AMOUNT & CODE */}
      {activeTab === 'payments' && (
        <form
          onSubmit={handleSaveAliradaConfig}
          className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                <Coins className="w-4 h-4" />
                <span>Embedded JS SDK Configuration (alirada.com/c2p-sdk.js)</span>
              </div>
              <h2 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                Alirada Candidacy Payment Amount &amp; Code
              </h2>
            </div>
            {!canManagePayments && (
              <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                <Lock className="w-3.5 h-3.5" />
                Requires Global Court Member, Approved Admin Lead, or Approved Payment Delegate
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Payment Amount (PTS)
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                required
                disabled={!canManagePayments}
                value={sdkPoints}
                onChange={(e) => setSdkPoints(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Alirada Payment Code (refCode)
              </label>
              <input
                type="text"
                required
                disabled={!canManagePayments}
                value={sdkRefCode}
                onChange={(e) => setSdkRefCode(e.target.value)}
                placeholder="C2P-2LZU-7726"
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                Embedded JS SDK Preview Token
              </label>
              {canManagePayments && (
                <button
                  type="button"
                  onClick={handleSyncPreviewTokenFields}
                  className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Sync Amount &amp; Code into Preview Token Payload
                </button>
              )}
            </div>
            <textarea
              rows={4}
              required
              disabled={!canManagePayments}
              value={sdkPreviewToken}
              onChange={(e) => setSdkPreviewToken(e.target.value)}
              className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 disabled:opacity-60"
            />
          </div>

          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-4">
            <div>
              <div className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                Platform Funding Service — Alirada Quick-Pay Widget
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Used as the default widget in each level&apos;s Departments &amp; Leader Treasury service so citizens fund the elected Leader&apos;s Alirada UID via <span className="font-mono">window.AliradaPayWidget.open(...)</span> (leaders can also configure their own Target UID trigger and cause percentages per level).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Quick-Pay Widget Code
                </label>
                <input
                  type="text"
                  required
                  disabled={!canManagePayments}
                  value={sdkQuickPayCode}
                  onChange={(e) => setSdkQuickPayCode(e.target.value)}
                  placeholder="GPW-MJKG-3542"
                  className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Quick-Pay Preview Token
                </label>
                <textarea
                  rows={3}
                  required
                  disabled={!canManagePayments}
                  value={sdkQuickPayToken}
                  onChange={(e) => setSdkQuickPayToken(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-200 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400">
            <span>
              Live Config: <strong className="font-mono text-stone-800 dark:text-stone-200">{aliradaConfig.pointsAmount} PTS</strong> ·{' '}
              <strong className="font-mono text-stone-800 dark:text-stone-200">{aliradaConfig.refCode}</strong> ·{' '}
              Quick-Pay: <strong className="font-mono text-stone-800 dark:text-stone-200">{aliradaConfig.quickPayWidgetCode || ALIRADA_QUICKPAY_CONFIG.widgetCode}</strong>
              {aliradaConfig.updatedByName ? ` · Updated by ${aliradaConfig.updatedByName}` : ''}
            </span>
            {canManagePayments && (
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Alirada SDK Settings'}
              </button>
            )}
          </div>
        </form>
      )}

      {/* TAB 4: ADMIN PANEL LEAD ELECTION & TASK DELEGATION */}
      {activeTab === 'election' && (
        <div className="space-y-6">
          {/* Elected Leader Status Card */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                  <Crown className="w-4 h-4" />
                  <span>Admin Panel Leader Election (1 Changeable Vote per Member)</span>
                </div>
                {electedAdminCandidate ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <UserBadge
                      uid={electedAdminCandidate.uid}
                      displayName={electedAdminCandidate.displayName}
                      photoURL={electedAdminCandidate.photoURL}
                      subtitle={`${topAdminVotes} ${topAdminVotes === 1 ? 'vote' : 'votes'}`}
                      size="md"
                    />
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        electedAdminApproval?.globalCourtStatus === 'approved'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : electedAdminApproval?.globalCourtStatus === 'rejected'
                          ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {electedAdminApproval?.globalCourtStatus === 'approved'
                        ? 'Approved by Global Court'
                        : electedAdminApproval?.globalCourtStatus === 'rejected'
                        ? 'Rejected by Global Court'
                        : 'Pending Global Court Approval'}
                    </span>
                  </div>
                ) : (
                  <p className="text-sm text-stone-600 dark:text-stone-300">
                    No Admin Panel Leader elected yet. Nominate yourself or vote for a candidate below.
                  </p>
                )}
              </div>

              {currentUser &&
                electedAdminCandidate?.uid === currentUser.uid &&
                electedAdminApproval?.globalCourtStatus !== 'approved' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await submitAdminLeadForGlobalCourt({
                          user: currentUser,
                          candidateId: electedAdminCandidate.id,
                        });
                        showNotice('success', 'Submitted Admin Leadership for Global Court Member approval.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 cursor-pointer"
                  >
                    Request Global Court Approval
                  </button>
                )}
            </div>

            {currentUser && (
              <form
                onSubmit={handleNominateAdminLead}
                className="pt-4 border-t border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  required
                  value={adminManifesto}
                  onChange={(e) => setAdminManifesto(e.target.value)}
                  placeholder="Run for Admin Panel Leader: enter your moderation & transparency pledge..."
                  className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Run for Admin Lead
                </button>
              </form>
            )}
          </div>

          {/* Admin Candidates List */}
          {adminCandidates.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {adminCandidates.map((cand) => {
                const count = adminVotes.filter((v) => v.choice === cand.uid).length;
                const isSelected = myAdminVote?.choice === cand.uid;
                const approval = adminLeadApprovals.find((a) => a.uid === cand.uid);
                const candHistory = participationHistory.filter(
                  (h) => h.targetType === 'candidate' && h.targetId === cand.id
                );
                const candEditCount = Math.max(cand.editCount || 0, candHistory.length);
                const isCandOwner = currentUser?.uid === cand.uid;
                const isEditingThis = editingAdminCandId === cand.id;
                return (
                  <div
                    key={cand.id}
                    className={`rounded-xl border bg-white dark:bg-[#131720] p-5 space-y-3 ${
                      isSelected ? 'border-[#D4AF37]' : 'border-stone-200 dark:border-stone-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <UserBadge
                        uid={cand.uid}
                        displayName={cand.displayName}
                        photoURL={cand.photoURL}
                        subtitle={
                          approval
                            ? `Global Court: ${approval.globalCourtStatus}`
                            : 'Awaiting Global Court review if elected'
                        }
                        size="md"
                      />
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="font-mono text-sm font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                          {count} {count === 1 ? 'vote' : 'votes'}
                        </span>
                        <div className="flex items-center gap-2.5">
                          {candEditCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setAdminCandHistoryTarget(cand)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                              History ({candEditCount})
                            </button>
                          )}
                          {isCandOwner && !isUserRestricted && !isEditingThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAdminCandId(cand.id);
                                setEditAdminManifesto(cand.manifesto);
                                setEditAdminReason('');
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9A740B] dark:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {isEditingThis && currentUser ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (adminEditBusy) return;
                          setAdminEditBusy(true);
                          try {
                            await editCandidateWithHistory({
                              candidate: cand,
                              editor: currentUser,
                              manifesto: editAdminManifesto,
                              steps: cand.steps || [],
                              editReason: editAdminReason,
                            });
                            setEditingAdminCandId(null);
                            showNotice('success', 'Admin candidacy pledge updated and previous version archived.');
                          } catch (err) {
                            showNotice(
                              'error',
                              err instanceof Error ? err.message : 'Unable to save candidacy edit.'
                            );
                          } finally {
                            setAdminEditBusy(false);
                          }
                        }}
                        className="rounded-xl border border-[#D4AF37]/40 bg-stone-50 dark:bg-[#0B0D12] p-3 space-y-2.5"
                      >
                        <textarea
                          rows={2}
                          required
                          value={editAdminManifesto}
                          onChange={(e) => setEditAdminManifesto(e.target.value)}
                          placeholder="Updated moderation & transparency pledge..."
                          className="w-full px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                        />
                        <input
                          type="text"
                          value={editAdminReason}
                          onChange={(e) => setEditAdminReason(e.target.value)}
                          placeholder="Optional edit note..."
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={adminEditBusy}
                            className="px-3 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {adminEditBusy ? 'Saving...' : 'Save & Archive Previous'}
                          </button>
                          <button
                            type="button"
                            disabled={adminEditBusy}
                            onClick={() => setEditingAdminCandId(null)}
                            className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 whitespace-pre-line break-words">
                        <LinkifiedText text={cand.manifesto} />
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={!currentUser || busy || isUserRestricted}
                      onClick={() =>
                        currentUser &&
                        castChangeableVote({
                          targetType: 'election',
                          targetKey: 'elec_admin_panel',
                          level: 'global',
                          scopeId: 'admin_panel',
                          choice: cand.uid,
                          user: currentUser,
                        })
                      }
                      className={`w-full py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                        isSelected
                          ? 'bg-[#D4AF37] text-stone-950'
                          : 'border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15'
                      }`}
                    >
                      {isSelected ? 'Your Current Vote (Changeable)' : 'Vote for Admin Lead'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Task Delegation Panel */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                  Delegate Admin Tasks to Members
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  An Approved Admin Panel Lead (or Global Court Member) can delegate moderation or payment tasks. Only Global Court Members approve or reject delegates.
                </p>
              </div>
              {!canDelegate && (
                <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                  <Lock className="w-3.5 h-3.5" />
                  Requires Approved Admin Lead or Global Court Member
                </span>
              )}
            </div>

            {canDelegate && (
              <form onSubmit={handleDelegateTasks} className="space-y-3 border-t border-stone-200 dark:border-stone-800 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                      Select Citizen to Delegate
                    </label>
                    <select
                      required
                      value={delegateTargetUid}
                      onChange={(e) => setDelegateTargetUid(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                    >
                      <option value="">Choose member...</option>
                      {allUsers
                        .filter((u) => u.uid !== currentUser?.uid)
                        .map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.displayName} ({getDisplayUniversalId(u) || 'No Alirada UID'})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                      Delegated Tasks
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(Object.keys(TASK_LABELS) as AdminDelegateTask[]).map((task) => {
                        const checked = delegateTasks.includes(task);
                        return (
                          <label
                            key={task}
                            className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setDelegateTasks((prev) =>
                                  checked ? prev.filter((t) => t !== task) : [...prev, task]
                                )
                              }
                            />
                            <span>{TASK_LABELS[task]}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || delegateTasks.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Delegate Tasks
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: GLOBAL COURT HIGHEST AUTHORITY */}
      {activeTab === 'global_court' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] flex items-center justify-center shrink-0">
                <Gavel className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-[#F4E7C1]">
                  Global Court Highest Authority
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300">
                  Only Global Court Members (elected National Leaders &amp; Global Leader) hold the highest authority on Alselm. They alone can approve or reject the elected Admin Panel Leader and any or all of the Admin Panel&apos;s delegated members.
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Active Global Court Members ({globalCourtMembersList.length})
              </div>
              <div className="flex flex-wrap gap-2.5">
                {globalCourtMembersList.map((m) => (
                  <div
                    key={m.uid}
                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12]"
                  >
                    <UserBadge uid={m.uid} displayName={m.displayName} photoURL={m.photoURL} size="xs" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Review Elected Admin Panel Lead */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
              1. Admin Panel Leader Approval / Rejection
            </h3>

            {isGlobalCourtMember && (
              <input
                type="text"
                value={courtNote}
                onChange={(e) => setCourtNote(e.target.value)}
                placeholder="Global Court decision note (optional)..."
                className="w-full px-3.5 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              />
            )}

            {!electedAdminCandidate ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                No candidate currently holds top votes in the Admin Panel Leader election.
              </p>
            ) : (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <UserBadge
                      uid={electedAdminCandidate.uid}
                      displayName={electedAdminCandidate.displayName}
                      photoURL={electedAdminCandidate.photoURL}
                      subtitle={`${topAdminVotes} votes`}
                      size="md"
                    />
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        electedAdminApproval?.globalCourtStatus === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : electedAdminApproval?.globalCourtStatus === 'rejected'
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {electedAdminApproval?.globalCourtStatus || 'pending'}
                    </span>
                  </div>
                  {electedAdminApproval?.reviewedByName && (
                    <div className="text-xs text-stone-500">
                      Last reviewed by {electedAdminApproval.reviewedByName}
                    </div>
                  )}
                </div>

                {isGlobalCourtMember && currentUser ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await reviewAdminLeadByGlobalCourt({
                            targetUser: {
                              uid: electedAdminCandidate.uid,
                              displayName: electedAdminCandidate.displayName,
                              photoURL: electedAdminCandidate.photoURL,
                            },
                            candidateId: electedAdminCandidate.id,
                            decision: 'approved',
                            note: courtNote,
                            reviewer: currentUser,
                          });
                          setCourtNote('');
                          showNotice('success', `Approved ${electedAdminCandidate.displayName} as Admin Panel Leader.`);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve Admin Lead
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await reviewAdminLeadByGlobalCourt({
                            targetUser: {
                              uid: electedAdminCandidate.uid,
                              displayName: electedAdminCandidate.displayName,
                              photoURL: electedAdminCandidate.photoURL,
                            },
                            candidateId: electedAdminCandidate.id,
                            decision: 'rejected',
                            note: courtNote,
                            reviewer: currentUser,
                            delegatesToReject: adminDelegates,
                          });
                          setCourtNote('');
                          showNotice('success', 'Rejected Admin Panel Leader and all delegates.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject Admin &amp; All Delegates
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                    <Lock className="w-3.5 h-3.5" />
                    Only Global Court Members can approve/reject
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Review All Delegates */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
              2. Admin Delegates Roster &amp; Global Court Review ({adminDelegates.length})
            </h3>

            {adminDelegates.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                No admin task delegations have been created yet.
              </p>
            ) : (
              <div className="divide-y divide-stone-200 dark:divide-stone-800">
                {adminDelegates.map((del) => (
                  <div
                    key={del.uid}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserBadge
                          uid={del.uid}
                          displayName={del.displayName}
                          photoURL={del.photoURL}
                          size="sm"
                        />
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            del.globalCourtStatus === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : del.globalCourtStatus === 'rejected'
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {del.globalCourtStatus}
                        </span>
                      </div>
                      <div className="text-xs text-stone-600 dark:text-stone-300">
                        Tasks: {del.tasks.map((t) => TASK_LABELS[t]).join(' · ')}
                      </div>
                      <div className="text-[11px] text-stone-500 flex items-center gap-1">
                        <span>Delegated by</span>
                        <UserBadge uid={del.delegatedBy} displayName={del.delegatedByName} size="xs" />
                        {del.reviewedByName ? ` · Reviewed by ${del.reviewedByName}` : ''}
                      </div>
                    </div>

                    {isGlobalCourtMember && currentUser && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy || del.globalCourtStatus === 'approved'}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await reviewAdminDelegateByGlobalCourt({
                                delegate: del,
                                decision: 'approved',
                                note: courtNote,
                                reviewer: currentUser,
                              });
                              showNotice('success', `Approved delegate ${del.displayName}.`);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy || del.globalCourtStatus === 'rejected'}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await reviewAdminDelegateByGlobalCourt({
                                delegate: del,
                                decision: 'rejected',
                                note: courtNote,
                                reviewer: currentUser,
                              });
                              showNotice('success', `Rejected delegate ${del.displayName}.`);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <ParticipationHistoryModal
        open={Boolean(adminCandHistoryTarget)}
        onClose={() => setAdminCandHistoryTarget(null)}
        title={
          adminCandHistoryTarget
            ? `${adminCandHistoryTarget.displayName} — Admin Lead Platform`
            : ''
        }
        subtitle="Admin Panel Leader Election"
        entries={
          adminCandHistoryTarget
            ? participationHistory.filter(
                (h) => h.targetType === 'candidate' && h.targetId === adminCandHistoryTarget.id
              )
            : []
        }
        currentSummary={adminCandHistoryTarget?.manifesto}
      />
    </div>
  );
}

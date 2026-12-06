import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Ban,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Crown,
  Flag,
  Gavel,
  History,
  Layers,
  Lock,
  MapPin,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  Settings2,
  Shield,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  ALIRADA_QUICKPAY_CONFIG,
  ALIRADA_SERVICES,
  ALIRADA_TRIGGER_MODES,
  buildLeaderTriggerPreviewToken,
  openAliradaQuickPayWidget,
  payCandidacyViaAlirada,
} from '../lib/alirada';
import {
  castChangeableVote,
  completeApprovedFamilyJoin,
  computeMajorityTally,
  confirmLeaderTreasuryFunding,
  createProposal,
  editCandidateWithHistory,
  getEffectiveLeaderCauses,
  getFamilyMemberBreakdown,
  getMemberActivityStatus,
  getMembersForLevel,
  isEligibleToVoteLevelLeader,
  isHigherCourtAuthorityForGroup,
  isMemberOfGovernanceGroup,
  joinOrFundForce,
  recordAliradaPayment,
  recordLeaderTreasuryFunding,
  registerCandidate,
  requestJoinFamily,
  requestRemoveFamilyMember,
  saveLeaderTreasuryConfig,
  saveMyAliradaUid,
  timestampToMs,
  voteFamilyJoinRequest,
  voteFamilyRemovalRequest,
} from '../lib/governanceService';
import { getDisplayUniversalId } from '../lib/universalId';
import {
  AliradaClientFieldConfig,
  AliradaServiceType,
  AliradaTriggerType,
  BallotOption,
  Candidate,
  CivicEntity,
  CommandType,
  DEPARTMENTS,
  DepartmentName,
  EntityMembership,
  FamilyJoinRequest,
  FamilyRemovalRequest,
  ForceMember,
  GlobalCourtSeatRecord,
  GovernanceLevel,
  GuideStep,
  Jurisdiction,
  LeaderCauseDepartment,
  LeaderFundingCause,
  LeaderTreasuryConfig,
  LEVEL_SPECS,
  LevelSubTab,
  ParticipationHistoryEntry,
  PaymentRecord,
  PlatformPaymentConfig,
  Proposal,
  ProposalKind,
  ReportTarget,
  TreasuryFunding,
  UserModerationRecord,
  UserProfile,
  VoteRecord,
} from '../types/governance';
import { CourtTerritoryPicker } from './CourtTerritoryPicker';
import { ParticipationHistoryModal } from './ParticipationHistoryModal';
import { ProposalCard } from './ProposalCard';
import { LinkifiedText, StepGuideBuilder, StepGuideViewer } from './StepGuide';
import { UserBadge, useUserProfileModal } from './UserProfileContext';

interface LevelGovernanceViewProps {
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  activeTab: LevelSubTab;
  onTabChange: (tab: LevelSubTab) => void;
  onScopeChange: (scopeId: string, scopeName: string) => void;
  currentUser: UserProfile | null;
  userEmail?: string | null;
  allUsers: UserProfile[];
  jurisdictions: Jurisdiction[];
  entities: CivicEntity[];
  entityMembers: EntityMembership[];
  candidates: Candidate[];
  votes: VoteRecord[];
  proposals: Proposal[];
  forceMembers: ForceMember[];
  aliradaConfig: PlatformPaymentConfig;
  familyJoinRequests: FamilyJoinRequest[];
  familyRemovalRequests?: FamilyRemovalRequest[];
  userModerations?: UserModerationRecord[];
  blockedGroupIds?: Set<string>;
  isUserRestricted?: boolean;
  participationHistory?: ParticipationHistoryEntry[];
  treasuryFundings?: TreasuryFunding[];
  leaderTreasuryConfigs?: LeaderTreasuryConfig[];
  globalCourtSeats?: GlobalCourtSeatRecord[];
  onEnterEntity: (entity: CivicEntity) => void;
  onOpenCreateEntity: () => void;
  onNavigateProfile?: () => void;
  onSignIn: () => void;
}

const SUB_TABS: Array<{ id: LevelSubTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'majority_law', label: 'Majority Law' },
  { id: 'sovereign_law', label: 'Sovereign Law' },
  { id: 'court', label: 'Court' },
  { id: 'command_report', label: 'Command & Report' },
  { id: 'force', label: 'Force' },
  { id: 'leader', label: 'Leader' },
  { id: 'departments', label: 'Departments' },
  { id: 'entities', label: 'Entities' },
  { id: 'advice', label: 'Advice & Book' },
  { id: 'members', label: 'Members' },
];

const CAUSE_DEPARTMENTS: LeaderCauseDepartment[] = [
  'Force',
  'Govern',
  'Educate',
  'Work',
  'Social',
  'General',
];

export function LevelGovernanceView({
  level,
  scopeId,
  scopeName,
  activeTab,
  onTabChange,
  onScopeChange,
  currentUser,
  allUsers,
  jurisdictions,
  entities,
  entityMembers,
  candidates,
  votes,
  proposals,
  forceMembers,
  aliradaConfig,
  familyJoinRequests,
  familyRemovalRequests = [],
  userModerations = [],
  blockedGroupIds,
  isUserRestricted = false,
  participationHistory = [],
  treasuryFundings = [],
  leaderTreasuryConfigs = [],
  globalCourtSeats = [],
  onEnterEntity,
  onOpenCreateEntity,
  onNavigateProfile,
  onSignIn,
}: LevelGovernanceViewProps) {
  const { openUserProfile } = useUserProfileModal();
  const spec = LEVEL_SPECS[level];
  const currentYear = new Date().getFullYear();
  const isGroupBlocked = Boolean(blockedGroupIds?.has(scopeId));
  const writesDisabled = isGroupBlocked || isUserRestricted;
  const [familyBusy, setFamilyBusy] = useState(false);

  const [forceBusy, setForceBusy] = useState(false);
  const [quickPayBusy, setQuickPayBusy] = useState(false);
  const [quickPayError, setQuickPayError] = useState<string | null>(null);
  const [quickPaySuccess, setQuickPaySuccess] = useState<string | null>(null);
  const [copiedLeaderAlirada, setCopiedLeaderAlirada] = useState(false);
  const [confirmingFundingId, setConfirmingFundingId] = useState<string | null>(null);
  const [confirmFallbackId, setConfirmFallbackId] = useState<string | null>(null);
  const [confirmFundingError, setConfirmFundingError] = useState<string | null>(null);
  const [confirmFundingSuccess, setConfirmFundingSuccess] = useState<string | null>(null);
  const [copiedPendingRefId, setCopiedPendingRefId] = useState<string | null>(null);

  // Post-payment fallback entry only when Alirada SDK returns without numeric points
  const [pendingQuickPayReceipt, setPendingQuickPayReceipt] = useState<{
    transactionId: string;
    orderNumber?: string;
    widgetCode: string;
    payerUid?: string;
    triggerSource?: string;
    serviceType?: string;
    clientInfoSummary?: string;
    redirectUrl?: string;
  } | null>(null);
  const [receiptPointsInput, setReceiptPointsInput] = useState('50');
  const [receiptTxRefInput, setReceiptTxRefInput] = useState('');
  const [receiptNoteInput, setReceiptNoteInput] = useState('');

  // Leader-only Quick-Pay Widget & Trigger Config + Cause Percentages state
  const [targetAliradaUidInput, setTargetAliradaUidInput] = useState('');
  const [triggerEnabledInput, setTriggerEnabledInput] = useState(false);
  const [triggerTypeInput, setTriggerTypeInput] = useState<AliradaTriggerType>('None');
  const [targetLockModeInput, setTargetLockModeInput] = useState<'flexible' | 'locked'>('flexible');
  const [enabledServicesInput, setEnabledServicesInput] = useState<AliradaServiceType[]>([
    'p2p_transfer',
  ]);
  const [clientFieldsInput, setClientFieldsInput] = useState<AliradaClientFieldConfig[]>([]);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldMandatory, setNewFieldMandatory] = useState(false);
  const [leaderWidgetCodeInput, setLeaderWidgetCodeInput] = useState(
    aliradaConfig.quickPayWidgetCode || ALIRADA_QUICKPAY_CONFIG.widgetCode
  );
  const [leaderPreviewTokenInput, setLeaderPreviewTokenInput] = useState(
    aliradaConfig.quickPayPreviewToken || ALIRADA_QUICKPAY_CONFIG.previewToken
  );
  const [draftCauses, setDraftCauses] = useState<LeaderFundingCause[]>([]);
  const [newCauseTitle, setNewCauseTitle] = useState('');
  const [newCauseDept, setNewCauseDept] = useState<LeaderCauseDepartment>('General');
  const [newCausePct, setNewCausePct] = useState('10');
  const [newCauseDesc, setNewCauseDesc] = useState('');
  const [leaderConfigBusy, setLeaderConfigBusy] = useState(false);
  const [leaderConfigError, setLeaderConfigError] = useState<string | null>(null);
  const [leaderConfigNotice, setLeaderConfigNotice] = useState<string | null>(null);

  const [inlineAliradaUid, setInlineAliradaUid] = useState('');
  const [inlineAliradaBusy, setInlineAliradaBusy] = useState(false);
  const [inlineAliradaError, setInlineAliradaError] = useState<string | null>(null);

  const [aliradaBusy, setAliradaBusy] = useState(false);
  const [aliradaError, setAliradaError] = useState<string | null>(null);
  const [candManifesto, setCandManifesto] = useState('');
  const [candSteps, setCandSteps] = useState<GuideStep[]>([{ title: 'Platform Commitment', text: '' }]);
  const [paidCandidatePayment, setPaidCandidatePayment] = useState<PaymentRecord | null>(null);

  // Candidate edit & history modal state
  const [editingCandId, setEditingCandId] = useState<string | null>(null);
  const [editCandManifesto, setEditCandManifesto] = useState('');
  const [editCandSteps, setEditCandSteps] = useState<GuideStep[]>([]);
  const [editCandReason, setEditCandReason] = useState('');
  const [candEditBusy, setCandEditBusy] = useState(false);
  const [candEditError, setCandEditError] = useState<string | null>(null);
  const [candHistoryTarget, setCandHistoryTarget] = useState<Candidate | null>(null);

  // Quick composer state for the current tab
  const [composerOpen, setComposerOpen] = useState(false);
  const [compKind, setCompKind] = useState<ProposalKind>('majority_law');
  const [compDept, setCompDept] = useState<DepartmentName>('Govern');
  const [compCommandType, setCompCommandType] = useState<CommandType>('group_leader');
  const [compReportTarget, setCompReportTarget] = useState<ReportTarget>('leader');
  const [compTitle, setCompTitle] = useState('');
  const [compSummary, setCompSummary] = useState('');
  const [compSteps, setCompSteps] = useState<GuideStep[]>([{ title: 'Step 1', text: '' }]);
  const [compOptions, setCompOptions] = useState<BallotOption[]>([]);
  const [newOpt, setNewOpt] = useState('');
  const [taggedUids, setTaggedUids] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Public cross-group advice composer state
  const [adviceTitle, setAdviceTitle] = useState('');
  const [adviceSummary, setAdviceSummary] = useState('');
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adviceNotice, setAdviceNotice] = useState<string | null>(null);

  const scopesForLevel =
    level === 'global'
      ? [{ id: 'global', name: 'Global Commons' }]
      : jurisdictions.filter((j) => j.level === level).map((j) => ({ id: j.id, name: j.name }));

  const levelMembers = getMembersForLevel(level, scopeId, allUsers);
  const levelEntities = entities.filter(
    (e) => e.level === level && (level === 'global' || e.scopeId === scopeId)
  );

  // Elected Entity Leaders forming Department Members at this level
  const electedEntityLeaders = levelEntities
    .map((ent) => {
      const leaderUid = ent.leaderUid || ent.createdBy;
      const user = allUsers.find((u) => u.uid === leaderUid);
      return { entity: ent, leaderUid, leaderName: user?.displayName || 'Entity Leader' };
    });

  const activeJurisdiction =
    level === 'global' ? undefined : jurisdictions.find((j) => j.id === scopeId);

  // Level Leader Election (require at least 1 vote to be elected)
  const levelCandidates = candidates.filter(
    (c) => c.targetType === 'level_leader' && c.level === level && c.scopeId === scopeId
  );
  const electionTargetKey = `elec_${level}_${scopeId}`;
  const electionVotes = votes.filter((v) => v.targetKey === electionTargetKey);
  const myElectionVote = currentUser ? electionVotes.find((v) => v.uid === currentUser.uid) : undefined;
  const voteEligibility = isEligibleToVoteLevelLeader(level, scopeId, currentUser);

  let currentLeaderCandidate: Candidate | undefined;
  let topVotes = 0;
  for (const c of levelCandidates) {
    const cnt = electionVotes.filter((v) => v.choice === c.uid).length;
    if (cnt > topVotes) {
      topVotes = cnt;
      currentLeaderCandidate = c;
    }
  }
  const leaderWinningVote = currentLeaderCandidate
    ? electionVotes.find((v) => v.choice === currentLeaderCandidate.uid)
    : undefined;
  const isElectedLeader = Boolean(
    currentUser &&
      currentLeaderCandidate &&
      leaderWinningVote &&
      currentUser.uid === currentLeaderCandidate.uid
  );
  const leaderProfile =
    currentLeaderCandidate && leaderWinningVote
      ? allUsers.find((u) => u.uid === currentLeaderCandidate!.uid)
      : undefined;
  const leaderAliradaUid = leaderProfile?.aliradaUid?.trim() || '';
  const myAliradaUid = currentUser?.aliradaUid?.trim() || '';

  // Force Members, Leader Treasury & Cause Allocations (counted ONLY after elected Leader confirms through Alirada Payment)
  const levelForceMembers = forceMembers.filter((f) => f.level === level && f.scopeId === scopeId);
  const myForceMember = currentUser ? levelForceMembers.find((f) => f.uid === currentUser.uid) : undefined;
  const totalForceUsd = levelForceMembers.reduce((sum, f) => sum + (f.totalFundedUsd || 0), 0);
  const levelFundings = treasuryFundings.filter((f) => f.level === level && f.scopeId === scopeId);
  const pendingLevelFundings = levelFundings.filter((f) => f.status === 'PENDING');
  const completedLevelFundings = levelFundings.filter((f) => f.status === 'COMPLETED');
  const totalTreasuryPts = completedLevelFundings.reduce((sum, f) => sum + (f.amountPts || 0), 0);
  const activeLeaderConfig = leaderTreasuryConfigs.find(
    (c) => c.id === `${level}_${scopeId}`
  );
  const isGroupMember = isMemberOfGovernanceGroup({
    user: currentUser,
    level,
    scopeId,
  });
  const higherCourtAuth = isHigherCourtAuthorityForGroup({
    user: currentUser,
    level,
    scopeId,
    jurisdictions,
    candidates,
    votes,
    globalCourtSeats,
  });
  const effectiveTargetAliradaUid =
    activeLeaderConfig?.targetAliradaUid?.trim() || leaderAliradaUid;
  const quickPayWidgetCode =
    activeLeaderConfig?.widgetCode ||
    aliradaConfig.quickPayWidgetCode ||
    ALIRADA_QUICKPAY_CONFIG.widgetCode;
  const quickPayPreviewToken =
    activeLeaderConfig?.previewToken ||
    aliradaConfig.quickPayPreviewToken ||
    ALIRADA_QUICKPAY_CONFIG.previewToken;

  const savedCauses = getEffectiveLeaderCauses(activeLeaderConfig);

  useEffect(() => {
    setTargetAliradaUidInput(
      activeLeaderConfig?.targetAliradaUid || leaderAliradaUid || ''
    );
    setTriggerEnabledInput(Boolean(activeLeaderConfig?.triggerEnabled));
    setTriggerTypeInput(activeLeaderConfig?.triggerType || 'None');
    setTargetLockModeInput(activeLeaderConfig?.targetLockMode || 'flexible');
    setEnabledServicesInput(
      activeLeaderConfig?.enabledServices && activeLeaderConfig.enabledServices.length > 0
        ? activeLeaderConfig.enabledServices
        : ['p2p_transfer']
    );
    setClientFieldsInput(activeLeaderConfig?.clientFields || []);
    setLeaderWidgetCodeInput(
      activeLeaderConfig?.widgetCode ||
        aliradaConfig.quickPayWidgetCode ||
        ALIRADA_QUICKPAY_CONFIG.widgetCode
    );
    setLeaderPreviewTokenInput(
      activeLeaderConfig?.previewToken ||
        aliradaConfig.quickPayPreviewToken ||
        ALIRADA_QUICKPAY_CONFIG.previewToken
    );
    setDraftCauses(getEffectiveLeaderCauses(activeLeaderConfig));
    setLeaderConfigError(null);
    setLeaderConfigNotice(null);
    setPendingQuickPayReceipt(null);
  }, [
    level,
    scopeId,
    activeLeaderConfig?.id,
    activeLeaderConfig?.updatedAt,
    leaderAliradaUid,
    aliradaConfig.quickPayWidgetCode,
    aliradaConfig.quickPayPreviewToken,
  ]);

  const displayedCauses = isElectedLeader && draftCauses.length > 0 ? draftCauses : savedCauses;
  const forceCause =
    displayedCauses.find((c) => c.isForce || c.id === 'force_funding') || {
      id: 'force_funding',
      title: 'Force Funding',
      department: 'Force' as LeaderCauseDepartment,
      percentage: 25,
      isForce: true,
    };
  const calculatedForcePts =
    Math.round(((totalTreasuryPts * (Number(forceCause.percentage) || 0)) / 100) * 100) / 100;

  // Proposals filtered for this level & scope
  const scopedProposals = proposals.filter(
    (p) => p.level === level && (level === 'global' || p.scopeId === scopeId)
  );
  // Global majority laws also cascade downward to National, City, District, Family
  const cascadedGlobalLaws =
    level !== 'global'
      ? proposals.filter((p) => p.level === 'global' && p.kind === 'majority_law')
      : [];

  const openComposerFor = (kind: ProposalKind, overrideCommandType?: CommandType) => {
    setCompKind(kind);
    if (overrideCommandType) {
      setCompCommandType(overrideCommandType);
    } else if (kind === 'command' || kind === 'force_command') {
      setCompCommandType(
        !isGroupMember && higherCourtAuth.authorized ? 'higher_court' : 'group_leader'
      );
    }
    if (kind === 'report' || kind === 'force_report') {
      setCompReportTarget('leader');
    }
    setTaggedUids([]);
    setCompOptions([]);
    setComposerOpen(true);
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !compTitle.trim() || !compSummary.trim() || busy) return;
    setBusy(true);
    try {
      const taggedUsers = levelMembers.filter((m) => taggedUids.includes(m.uid));
      const isCmd = compKind === 'command' || compKind === 'force_command';
      const isRep = compKind === 'report' || compKind === 'force_report';
      await createProposal({
        kind: compKind,
        level,
        scopeId,
        scopeName,
        department: compKind === 'department_discussion' ? compDept : undefined,
        commandType: isCmd ? compCommandType : undefined,
        reportTarget: isRep ? compReportTarget : undefined,
        title: compTitle,
        summary: compSummary,
        steps: compSteps,
        ballotOptions: compOptions,
        taggedUsers,
        author: currentUser,
      });
      setCompTitle('');
      setCompSummary('');
      setCompSteps([{ title: 'Step 1', text: '' }]);
      setCompOptions([]);
      setTaggedUids([]);
      setComposerOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAdvice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !adviceTitle.trim() || !adviceSummary.trim() || adviceBusy || writesDisabled) {
      return;
    }
    setAdviceBusy(true);
    setAdviceNotice(null);
    try {
      await createProposal({
        kind: 'group_advice',
        level,
        scopeId,
        scopeName,
        title: adviceTitle,
        summary: adviceSummary,
        steps: [],
        ballotOptions: [],
        taggedUsers: currentLeaderCandidate && leaderProfile ? [leaderProfile] : [],
        author: currentUser,
      });
      setAdviceTitle('');
      setAdviceSummary('');
      setAdviceNotice(`Your advice was submitted to ${scopeName}. Members of ${scopeName} can now vote to add it to their Good Advice Book.`);
    } finally {
      setAdviceBusy(false);
    }
  };

  const handleSaveInlineAliradaUid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !inlineAliradaUid.trim() || inlineAliradaBusy) return;
    setInlineAliradaBusy(true);
    setInlineAliradaError(null);
    try {
      await saveMyAliradaUid(currentUser.uid, inlineAliradaUid.trim());
      setInlineAliradaUid('');
    } catch (err) {
      setInlineAliradaError(err instanceof Error ? err.message : 'Unable to save Alirada UID.');
    } finally {
      setInlineAliradaBusy(false);
    }
  };

  const handleCopyLeaderAliradaUid = async () => {
    if (!effectiveTargetAliradaUid) return;
    try {
      await navigator.clipboard.writeText(effectiveTargetAliradaUid);
      setCopiedLeaderAlirada(true);
      window.setTimeout(() => setCopiedLeaderAlirada(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyPendingRef = async (fundingId: string, refCode: string) => {
    try {
      await navigator.clipboard.writeText(refCode);
      setCopiedPendingRefId(fundingId);
      window.setTimeout(() => setCopiedPendingRefId(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleConfirmPendingFunding = async (funding: TreasuryFunding) => {
    if (!currentUser || !isElectedLeader || confirmingFundingId || writesDisabled) return;
    setConfirmingFundingId(funding.id);
    setConfirmFallbackId(null);
    setConfirmFundingError(null);
    setConfirmFundingSuccess(null);

    const pendingRef = funding.orderNumber || funding.transactionId;
    try {
      await navigator.clipboard?.writeText(pendingRef).catch(() => {});
      const result = await openAliradaQuickPayWidget({
        quickPayWidgetCode,
        quickPayPreviewToken,
        targetUid: funding.leaderAliradaUid || effectiveTargetAliradaUid || myAliradaUid || undefined,
        enabledServices: ['p2p_transfer'],
      });
      const confirmed = await confirmLeaderTreasuryFunding({
        funding,
        leader: currentUser,
        confirmRef: result.orderNumber || result.transactionId || pendingRef,
        aliradaStatus: result.aliradaStatus || 'Confirmed',
      });
      setConfirmFundingSuccess(
        `Confirmed ${confirmed.amountPts.toLocaleString()} PTS from ${confirmed.funderName} through Alirada Payment (Ref: ${confirmed.aliradaConfirmRef}). Funds are now counted in the ${scopeName} ledger.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Alirada confirmation widget closed.';
      setConfirmFundingError(
        `${msg} If you already completed P2P confirmation/redemption inside Alirada for ref "${pendingRef}", click "Complete Ledger Count" below.`
      );
      setConfirmFallbackId(funding.id);
    } finally {
      setConfirmingFundingId(null);
    }
  };

  const handleManualConfirmFallback = async (funding: TreasuryFunding) => {
    if (!currentUser || !isElectedLeader || confirmingFundingId || writesDisabled) return;
    setConfirmingFundingId(funding.id);
    setConfirmFundingError(null);
    try {
      const confirmed = await confirmLeaderTreasuryFunding({
        funding,
        leader: currentUser,
        confirmRef: funding.orderNumber || funding.transactionId,
        aliradaStatus: 'Confirmed by Leader in Alirada',
      });
      setConfirmFallbackId(null);
      setConfirmFundingSuccess(
        `Confirmed ${confirmed.amountPts.toLocaleString()} PTS from ${confirmed.funderName}. It is now counted in the ${scopeName} Treasury Ledger.`
      );
    } catch (err) {
      setConfirmFundingError(
        err instanceof Error ? err.message : 'Unable to confirm treasury transfer.'
      );
    } finally {
      setConfirmingFundingId(null);
    }
  };

  const finalizeQuickPayFunding = async (opts: {
    pointsAmount: number;
    transactionId: string;
    orderNumber?: string;
    widgetCode: string;
    payerUid?: string;
    triggerSource?: string;
    serviceType?: string;
    aliradaStatus?: string;
    clientInfoSummary?: string;
    redirectUrl?: string;
    note?: string;
  }) => {
    if (!currentUser || !currentLeaderCandidate || !leaderWinningVote) return;
    const recorded = await recordLeaderTreasuryFunding({
      level,
      scopeId,
      scopeName,
      leaderUid: currentLeaderCandidate.uid,
      leaderName: leaderProfile?.displayName || currentLeaderCandidate.displayName,
      leaderPhoto: leaderProfile?.photoURL || currentLeaderCandidate.photoURL,
      leaderAliradaUid: effectiveTargetAliradaUid || undefined,
      funder: currentUser,
      funderAliradaUid: opts.payerUid || myAliradaUid,
      amountPts: opts.pointsAmount,
      widgetCode: opts.widgetCode,
      transactionId: opts.transactionId,
      orderNumber: opts.orderNumber,
      triggerSource: opts.triggerSource,
      serviceType: opts.serviceType,
      aliradaStatus: opts.aliradaStatus,
      clientInfoSummary: opts.clientInfoSummary,
      note: opts.note,
      existingLevelFundings: levelFundings,
    });
    setQuickPaySuccess(
      `Sent ${recorded.amountPts.toLocaleString()} PTS (Receipt / Ref: ${recorded.orderNumber || recorded.transactionId}) and notified Elected Leader ${recorded.leaderName}. Once ${recorded.leaderName} confirms the payment through Alirada Payment, it will be counted in the ${scopeName} ledger.`
    );
    if (opts.redirectUrl && /^https?:\/\//i.test(opts.redirectUrl)) {
      window.location.assign(opts.redirectUrl);
    }
  };

  const handleQuickPayLeader = async () => {
    if (!currentUser || quickPayBusy || writesDisabled) return;
    if (!currentLeaderCandidate || !leaderWinningVote) {
      setQuickPayError(`Elect a ${spec.shortLabel} Leader first so treasury funding goes under their Leader name.`);
      return;
    }
    if (!myAliradaUid) {
      setQuickPayError('Please add your Alirada UID number first to pay or get paid on platform services.');
      return;
    }

    setQuickPayBusy(true);
    setQuickPayError(null);
    setQuickPaySuccess(null);
    setPendingQuickPayReceipt(null);
    try {
      const result = await openAliradaQuickPayWidget({
        quickPayWidgetCode,
        quickPayPreviewToken,
        targetUid: effectiveTargetAliradaUid || undefined,
        triggerType: activeLeaderConfig?.triggerEnabled ? activeLeaderConfig.triggerType : undefined,
        targetLockMode: activeLeaderConfig?.targetLockMode,
        enabledServices: activeLeaderConfig?.enabledServices,
        requiredClientFields: activeLeaderConfig?.clientFields,
      });

      if (result.pointsAmount && result.pointsAmount > 0) {
        await finalizeQuickPayFunding({
          pointsAmount: result.pointsAmount,
          transactionId: result.transactionId,
          orderNumber: result.orderNumber,
          widgetCode: result.widgetCode,
          payerUid: result.payerUid,
          triggerSource: result.triggerSource,
          serviceType: result.serviceType,
          clientInfoSummary: result.clientInfoSummary,
          redirectUrl: result.redirectUrl,
        });
      } else {
        setPendingQuickPayReceipt({
          transactionId: result.transactionId,
          orderNumber: result.orderNumber,
          widgetCode: result.widgetCode,
          payerUid: result.payerUid,
          triggerSource: result.triggerSource,
          serviceType: result.serviceType,
          clientInfoSummary: result.clientInfoSummary,
          redirectUrl: result.redirectUrl,
        });
        setReceiptPointsInput('50');
        setReceiptTxRefInput(result.orderNumber || result.transactionId);
        setReceiptNoteInput('');
      }
    } catch (err) {
      setQuickPayError(
        err instanceof Error ? err.message : 'Alirada Quick-Pay payment was cancelled or incomplete.'
      );
    } finally {
      setQuickPayBusy(false);
    }
  };

  const handleSaveQuickPayReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingQuickPayReceipt || quickPayBusy) return;
    const pts = Math.max(1, Math.min(1000000, Math.round(Number(receiptPointsInput) || 0)));
    if (!pts) {
      setQuickPayError('Enter the PTS amount paid in Alirada.');
      return;
    }
    const cleanTxRef = (receiptTxRefInput || pendingQuickPayReceipt.transactionId).trim();
    setQuickPayBusy(true);
    setQuickPayError(null);
    try {
      await finalizeQuickPayFunding({
        pointsAmount: pts,
        transactionId: cleanTxRef || pendingQuickPayReceipt.transactionId,
        orderNumber: receiptTxRefInput.trim() || pendingQuickPayReceipt.orderNumber,
        widgetCode: pendingQuickPayReceipt.widgetCode,
        payerUid: pendingQuickPayReceipt.payerUid,
        triggerSource: pendingQuickPayReceipt.triggerSource,
        serviceType: pendingQuickPayReceipt.serviceType,
        clientInfoSummary: pendingQuickPayReceipt.clientInfoSummary,
        redirectUrl: pendingQuickPayReceipt.redirectUrl,
        note: receiptNoteInput,
      });
      setPendingQuickPayReceipt(null);
      setReceiptTxRefInput('');
      setReceiptNoteInput('');
    } catch (err) {
      setQuickPayError(
        err instanceof Error ? err.message : 'Unable to record treasury receipt.'
      );
    } finally {
      setQuickPayBusy(false);
    }
  };

  const handleSaveLeaderConfig = async (
    nextCausesOverride?: LeaderFundingCause[],
    successMsg?: string
  ) => {
    if (!currentUser || !isElectedLeader || !currentLeaderCandidate || !leaderWinningVote || leaderConfigBusy) {
      return;
    }
    const causesToSave = nextCausesOverride || draftCauses;
    const totalPct =
      Math.round(causesToSave.reduce((s, c) => s + (Number(c.percentage) || 0), 0) * 100) / 100;
    if (totalPct > 100.001) {
      setLeaderConfigError(`Total cause allocations (${totalPct}%) cannot exceed 100%.`);
      return;
    }

    setLeaderConfigBusy(true);
    setLeaderConfigError(null);
    setLeaderConfigNotice(null);
    try {
      await saveLeaderTreasuryConfig({
        level,
        scopeId,
        scopeName,
        leaderUid: currentUser.uid,
        leaderCandidateId: currentLeaderCandidate.id,
        leaderVoteId: leaderWinningVote.id,
        targetAliradaUid: targetAliradaUidInput.trim() || leaderAliradaUid,
        triggerEnabled: triggerEnabledInput,
        triggerType: triggerTypeInput,
        targetLockMode: targetLockModeInput,
        enabledServices: enabledServicesInput,
        clientFields: clientFieldsInput,
        widgetCode: leaderWidgetCodeInput,
        previewToken: leaderPreviewTokenInput,
        causes: causesToSave,
        actor: currentUser,
      });
      setLeaderConfigNotice(
        successMsg || 'Saved Leader Quick-Pay trigger configuration and cause percentages.'
      );
    } catch (err) {
      setLeaderConfigError(
        err instanceof Error ? err.message : 'Unable to save Leader treasury configuration.'
      );
    } finally {
      setLeaderConfigBusy(false);
    }
  };

  const handlePayCandidacyAlirada = async () => {
    if (!currentUser || aliradaBusy || writesDisabled) return;
    if (!myAliradaUid) {
      setAliradaError('Add your Alirada UID number before paying or receiving funds through Alirada.');
      return;
    }
    setAliradaBusy(true);
    setAliradaError(null);
    try {
      const { receipt, externalOrderId } = await payCandidacyViaAlirada(
        `Alselm ${spec.shortLabel} Leader Candidacy (${scopeName})`,
        aliradaConfig
      );
      const pts = Number(receipt.points_amount) || aliradaConfig.pointsAmount;
      const payment = await recordAliradaPayment({
        purpose: 'candidacy_fee',
        level,
        scopeId,
        pointsAmount: pts,
        refCode: receipt.ref_code || aliradaConfig.refCode,
        orderId: String(receipt.order_id || externalOrderId),
        orderNumber: receipt.order_number,
        externalOrderId: receipt.external_order_id || externalOrderId,
        uid: currentUser.uid,
      });
      setPaidCandidatePayment(payment);
    } catch (err) {
      setAliradaError(
        err instanceof Error ? err.message : 'Alirada payment cancelled or incomplete.'
      );
    } finally {
      setAliradaBusy(false);
    }
  };

  const handleRegisterPaidCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !paidCandidatePayment || !candManifesto.trim() || busy) return;
    setBusy(true);
    try {
      await registerCandidate({
        targetType: 'level_leader',
        level,
        scopeId,
        user: currentUser,
        manifesto: candManifesto,
        steps: candSteps,
        paymentId: paidCandidatePayment.id,
        paymentProvider: 'alirada',
        amountUsd: paidCandidatePayment.amountUsd,
      });
      setCandManifesto('');
      setPaidCandidatePayment(null);
    } finally {
      setBusy(false);
    }
  };

  const renderProposalsSection = (
    kinds: ProposalKind[],
    heading: string,
    primaryLabel: string,
    primaryKind: ProposalKind,
    secondaryLabel?: string,
    secondaryKind?: ProposalKind
  ) => {
    const items = scopedProposals.filter((p) => kinds.includes(p.kind));
    const canHigherCourtCommandHere =
      (primaryKind === 'command' || primaryKind === 'force_command') &&
      higherCourtAuth.authorized;
    const canCreatePrimary =
      !writesDisabled &&
      (primaryKind === 'group_advice' || isGroupMember || canHigherCourtCommandHere);
    const canCreateSecondary = !writesDisabled && isGroupMember;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
            {heading}
          </h3>
          {currentUser ? (
            <div className="flex flex-wrap gap-2">
              {canCreatePrimary && (
                <button
                  type="button"
                  onClick={() => openComposerFor(primaryKind)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {!isGroupMember && canHigherCourtCommandHere
                    ? `Issue Higher Court Command (${higherCourtAuth.issuingScopeName || 'Higher Court'})`
                    : primaryLabel}
                </button>
              )}
              {secondaryLabel && secondaryKind && canCreateSecondary && (
                <button
                  type="button"
                  onClick={() => openComposerFor(secondaryKind)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-400 font-semibold text-xs hover:bg-amber-500/10 cursor-pointer disabled:opacity-40"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {secondaryLabel}
                </button>
              )}
              {!canCreatePrimary && !canCreateSecondary && !writesDisabled && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-500 dark:text-stone-400">
                  <Lock className="w-3.5 h-3.5" />
                  View Only (Not a Member of {scopeName})
                </span>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              Sign in with Google to Participate
            </button>
          )}
        </div>

        {composerOpen && kinds.includes(compKind) && currentUser && (
          <form
            onSubmit={handleSubmitProposal}
            className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] uppercase tracking-wider">
                New {compKind.replace('_', ' ')} · {scopeName}
              </span>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
              >
                Close
              </button>
            </div>

            {compKind === 'department_discussion' && (
              <select
                value={compDept}
                onChange={(e) => setCompDept(e.target.value as DepartmentName)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d} Department
                  </option>
                ))}
              </select>
            )}

            {(compKind === 'command' || compKind === 'force_command') && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                  Command Type (Members always vote Approve / Reject on every command)
                </label>
                <select
                  value={compCommandType}
                  onChange={(e) => setCompCommandType(e.target.value as CommandType)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  {isGroupMember && (
                    <option value="group_leader">
                      Elected Group Leader Command (Commanding {scopeName})
                    </option>
                  )}
                  {(higherCourtAuth.authorized || level === 'global') && (
                    <option value="higher_court">
                      Higher-Level Court Command (e.g. Global / National Court Decision)
                    </option>
                  )}
                </select>
              </div>
            )}

            {(compKind === 'report' || compKind === 'force_report') && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                  Report Escalation Target
                </label>
                <select
                  value={compReportTarget}
                  onChange={(e) => setCompReportTarget(e.target.value as ReportTarget)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="leader">
                    Report to Elected Leader ({scopeName})
                  </option>
                  <option value="higher_court">
                    Escalate to Higher-Level Group Court (To Decide &amp; Issue Command)
                  </option>
                </select>
              </div>
            )}

            <input
              type="text"
              required
              value={compTitle}
              onChange={(e) => setCompTitle(e.target.value)}
              placeholder="Title..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            />
            <textarea
              rows={3}
              required
              value={compSummary}
              onChange={(e) => setCompSummary(e.target.value)}
              placeholder="Full description, legal text, case facts, or command directive..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            />

            {/* Level-scoped member tagging dropdown */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                Select {spec.shortLabel} Members to Tag & Notify ({scopeName})
              </label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value && !taggedUids.includes(e.target.value)) {
                    setTaggedUids([...taggedUids, e.target.value]);
                  }
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                <option value="">
                  {levelMembers.length === 0
                    ? `No members registered in ${scopeName} yet`
                    : `Select ${spec.shortLabel} member to notify...`}
                </option>
                {levelMembers
                  .filter((m) => !taggedUids.includes(m.uid))
                  .map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
              </select>
              {taggedUids.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {taggedUids.map((uid) => {
                    const m = levelMembers.find((u) => u.uid === uid);
                    return (
                      <button
                        key={uid}
                        type="button"
                        onClick={() => setTaggedUids(taggedUids.filter((id) => id !== uid))}
                        className="px-2 py-0.5 text-xs rounded border border-[#D4AF37]/40 text-stone-700 dark:text-stone-300 cursor-pointer"
                      >
                        {m?.displayName} ×
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {compKind === 'department_discussion' && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Propose Policy Option to Ballot
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newOpt}
                    onChange={(e) => setNewOpt(e.target.value)}
                    placeholder="Add policy ballot option..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newOpt.trim() || compOptions.length >= 8) return;
                      setCompOptions([...compOptions, { id: `opt_${Date.now().toString(36)}`, label: newOpt.trim() }]);
                      setNewOpt('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] text-xs font-semibold cursor-pointer"
                  >
                    + Add Option
                  </button>
                </div>
                {compOptions.map((o, i) => (
                  <div key={o.id} className="text-xs px-3 py-1 rounded bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-stone-800">
                    {i + 1}. {o.label}
                  </div>
                ))}
              </div>
            )}

            <StepGuideBuilder steps={compSteps} onChange={setCompSteps} />

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              {busy ? 'Submitting...' : 'Submit'}
            </button>
          </form>
        )}

        {items.length === 0 ? (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
            No records in this section for {scopeName} yet.
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                votes={votes}
                currentUser={currentUser}
                participationHistory={participationHistory}
                isUserRestricted={isUserRestricted}
                isBlockedGroup={isGroupBlocked}
                isGroupMember={isGroupMember}
                canIssueHigherCourtDecision={higherCourtAuth.authorized}
                onIssueHigherCourtCommand={
                  higherCourtAuth.authorized
                    ? (rep) => {
                        setCompKind(rep.kind === 'force_report' ? 'force_command' : 'command');
                        setCompCommandType('higher_court');
                        setCompTitle(`Higher-Level Court Ruling: ${rep.title}`);
                        setCompSummary(
                          `Decision by ${higherCourtAuth.issuingScopeName || 'Higher Court'} on report "${rep.title}". Group members may vote to approve or reject this command.`
                        );
                        setComposerOpen(true);
                      }
                    : undefined
                }
                onReportDisagreement={
                  isGroupMember && (p.kind === 'command' || p.kind === 'force_command')
                    ? (orig) => {
                        setCompKind(orig.kind === 'force_command' ? 'force_report' : 'report');
                        setCompReportTarget('higher_court');
                        setCompTitle(`Disagreement Report: ${orig.title}`);
                        setCompSummary(`Escalating disagreement on "${orig.title}" to ${spec.reportsTo}.`);
                        setComposerOpen(true);
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Level Header & Jurisdiction Switcher */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[#9A740B] dark:text-[#D4AF37]">
              Tier {spec.rank} of 5 · Alselm Constitutional Hierarchy
            </div>
            <h2 className="font-cinzel text-2xl font-bold text-stone-900 dark:text-stone-100">
              {spec.label} — {scopeName}
            </h2>
          </div>

          {level !== 'global' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-stone-500 dark:text-stone-400 whitespace-nowrap">
                Active Unit:
              </span>
              <select
                value={scopeId}
                onChange={(e) => {
                  const chosen = scopesForLevel.find((s) => s.id === e.target.value);
                  if (chosen) onScopeChange(chosen.id, chosen.name);
                }}
                className="px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {scopesForLevel.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* 9-Tab Sub-Navigation */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                onTabChange(t.id);
                setComposerOpen(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#D4AF37] text-stone-950 font-semibold'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {isGroupBlocked && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex items-center gap-3 text-xs text-red-700 dark:text-red-300">
          <Ban className="w-4 h-4 shrink-0" />
          <span>
            <strong>{scopeName}</strong> is currently blocked by the Admin Panel. New proposals, votes, and leadership filings in this group are suspended until unblocked.
          </span>
        </div>
      )}

      {!isGroupBlocked && !isGroupMember && level !== 'global' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600 dark:text-stone-300">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#9A740B] dark:text-[#D4AF37] shrink-0" />
            <span>
              <strong>View-Only Access:</strong> You are not a member of <strong>{scopeName}</strong>. You can view discussions, commands, and treasury transparency, or offer advice in <strong>Advice &amp; Book</strong>, while voting and internal group actions remain restricted to members.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onTabChange('advice')}
            className="px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] font-semibold hover:bg-[#D4AF37]/10 shrink-0 cursor-pointer"
          >
            Give Advice →
          </button>
        </div>
      )}

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-3">
            <h3 className="font-cinzel text-base font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              Chain of Command & Court
            </h3>
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Commands</dt>
                <dd className="text-stone-800 dark:text-stone-200 font-medium">{spec.commandsTarget}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Disagreement Escalation</dt>
                <dd className="text-stone-800 dark:text-stone-200 font-medium">{spec.reportsTo}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Court Formation</dt>
                <dd className="text-stone-700 dark:text-stone-300">{spec.courtComposition}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Force</dt>
                <dd className="text-stone-700 dark:text-stone-300">{spec.forceComposition}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-3">
            <h3 className="font-cinzel text-base font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              Law, Elections & Departments
            </h3>
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Majority Law ({spec.majorityVoteUnit})</dt>
                <dd className="text-stone-700 dark:text-stone-300">{spec.majorityOrigin}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Sovereign Law</dt>
                <dd className="text-stone-700 dark:text-stone-300">{spec.sovereignRule}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Leader Election</dt>
                <dd className="text-stone-700 dark:text-stone-300">{spec.leaderElectorate}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500 dark:text-stone-400">Current Elected Leader</dt>
                <dd className="text-stone-900 dark:text-stone-100 font-semibold flex flex-wrap items-center gap-2 mt-1">
                  {currentLeaderCandidate ? (
                    <UserBadge
                      uid={currentLeaderCandidate.uid}
                      displayName={currentLeaderCandidate.displayName}
                      photoURL={currentLeaderCandidate.photoURL}
                      size="sm"
                    />
                  ) : (
                    <span>Open Seat ({aliradaConfig.pointsAmount} pts Alirada Candidacy)</span>
                  )}
                  {isElectedLeader && activeJurisdiction && !writesDisabled && (
                    <button
                      type="button"
                      onClick={() => onTabChange('court')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D4AF37]/20 text-[#9A740B] dark:text-[#D4AF37] text-xs font-semibold hover:bg-[#D4AF37]/30 cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      {activeJurisdiction.courtPinned ? 'Relocate Court Pin' : 'Pin Court Inside Territory'}
                    </button>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {activeTab === 'majority_law' && (
        <div className="space-y-6">
          {renderProposalsSection(
            ['majority_law'],
            `${spec.shortLabel} Majority Law (${spec.majorityVoteUnit})`,
            'Petition New Law',
            'majority_law'
          )}

          {cascadedGlobalLaws.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
              <h4 className="font-cinzel text-base font-semibold text-stone-800 dark:text-stone-200">
                Counted Majority Laws Cascading from Global Level
              </h4>
              <div className="space-y-4">
                {cascadedGlobalLaws.map((p) => (
                  <ProposalCard
                    key={p.id}
                    proposal={p}
                    votes={votes}
                    currentUser={currentUser}
                    participationHistory={participationHistory}
                    isUserRestricted={isUserRestricted}
                    isBlockedGroup={Boolean(blockedGroupIds?.has('global'))}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'sovereign_law' &&
        renderProposalsSection(
          ['sovereign_law'],
          `${spec.shortLabel} Sovereign Law (${scopeName})`,
          'Petition New Sovereign Law',
          'sovereign_law'
        )}

      {activeTab === 'court' && (
        <div className="space-y-6">
          {activeJurisdiction && isElectedLeader && leaderWinningVote && currentUser ? (
            <CourtTerritoryPicker
              jurisdiction={activeJurisdiction}
              leaderUid={currentUser.uid}
              leaderCandidateId={currentLeaderCandidate!.id}
              leaderVoteId={leaderWinningVote.id}
            />
          ) : activeJurisdiction ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                  <Gavel className="w-4 h-4" />
                  <span>
                    {activeJurisdiction.courtPinned
                      ? `${activeJurisdiction.name} Court Seat Pinned Inside Territory`
                      : `${activeJurisdiction.name} Territory — Court Not Yet Pinned`}
                  </span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-300 flex flex-wrap items-center gap-1.5">
                  {activeJurisdiction.courtPinned ? (
                    `Court coordinates: ${(activeJurisdiction.courtLat ?? activeJurisdiction.lat).toFixed(4)}, ${(activeJurisdiction.courtLng ?? activeJurisdiction.lng).toFixed(4)}. Only the elected Leader of ${activeJurisdiction.name} can move this pin inside its territory.`
                  ) : currentLeaderCandidate ? (
                    <>
                      <UserBadge
                        uid={currentLeaderCandidate.uid}
                        displayName={currentLeaderCandidate.displayName}
                        photoURL={currentLeaderCandidate.photoURL}
                        size="xs"
                      />
                      <span>
                        is the elected Leader of {activeJurisdiction.name} and may pin the Court inside this territory.
                      </span>
                    </>
                  ) : (
                    `Elect a Leader for ${activeJurisdiction.name} first. Only the elected Leader can pin its Court inside ${activeJurisdiction.name}'s territory.`
                  )}
                </p>
              </div>
              {!currentLeaderCandidate && (
                <button
                  type="button"
                  onClick={() => onTabChange('leader')}
                  className="px-3.5 py-2 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] font-semibold text-xs hover:bg-[#D4AF37]/10 shrink-0 cursor-pointer"
                >
                  Go to Leader Election
                </button>
              )}
            </div>
          ) : null}

          {renderProposalsSection(
            ['court_case'],
            `${spec.shortLabel} Court Docket — ${scopeName}`,
            'File a Court Case',
            'court_case'
          )}
        </div>
      )}

      {activeTab === 'command_report' &&
        renderProposalsSection(
          ['command', 'report'],
          `${spec.shortLabel} Commands & Disagreement Reports`,
          'Propose Command',
          'command',
          'Report Disagreement',
          'report'
        )}

      {activeTab === 'force' && (
        <div className="space-y-6">
          {/* Force Overview & Roster Header */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                <Shield className="w-4 h-4" />
                <span>{spec.shortLabel} Force Roster &amp; Operations</span>
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-300">
                {spec.forceComposition}
              </p>
              <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {levelForceMembers.length} Force Members · Force Allocation: {calculatedForcePts.toLocaleString()} PTS ({forceCause.percentage}% of {totalTreasuryPts.toLocaleString()} PTS)
                {totalForceUsd > 0 && totalForceUsd !== totalTreasuryPts
                  ? ` · Legacy Roster Credits: ${totalForceUsd.toFixed(0)}`
                  : ''}
              </div>
            </div>

            {currentUser ? (
              !myForceMember ? (
                <button
                  type="button"
                  disabled={forceBusy || writesDisabled}
                  onClick={async () => {
                    setForceBusy(true);
                    try {
                      await joinOrFundForce({
                        level,
                        scopeId,
                        user: currentUser,
                        additionalUsd: 0,
                      });
                    } finally {
                      setForceBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] font-semibold text-xs hover:bg-[#D4AF37]/10 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
                >
                  {forceBusy ? 'Joining...' : 'Join Force'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Active Force Member
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer shrink-0 whitespace-nowrap"
              >
                Sign in to Join Force
              </button>
            )}
          </div>

          {/* Synced Force Funding Allocation Card */}
          <div className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                <PieChart className="w-4 h-4" />
                <span>Calculated Force Funding Allocation (From Leader Treasury)</span>
              </div>
              <div className="font-mono text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                {calculatedForcePts.toLocaleString()} PTS
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                <span className="font-mono tabular-nums font-semibold text-stone-700 dark:text-stone-300">
                  {forceCause.percentage}%
                </span>{' '}
                of{' '}
                <span className="font-mono tabular-nums font-semibold text-stone-700 dark:text-stone-300">
                  {totalTreasuryPts.toLocaleString()} PTS
                </span>{' '}
                general Leader Treasury raised in {scopeName}. Leader payments and cause percentages are managed in Departments.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTabChange('departments')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 whitespace-nowrap cursor-pointer"
            >
              <span>Open General Leader Payment in Departments</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {levelForceMembers.length > 0 && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Active Force Members ({levelForceMembers.length})
              </div>
              <div className="flex flex-wrap gap-2.5">
                {levelForceMembers.map((fm) => (
                  <div
                    key={fm.id}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12]"
                  >
                    <UserBadge
                      uid={fm.uid}
                      displayName={fm.displayName}
                      photoURL={fm.photoURL}
                      size="xs"
                    />
                    {fm.totalFundedUsd > 0 && (
                      <span className="font-mono text-[11px] text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                        {fm.totalFundedUsd.toFixed(0)} PTS
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {renderProposalsSection(
            ['force_command', 'force_report'],
            `${spec.shortLabel} Force Commands & Reports`,
            'Propose Force Command',
            'force_command',
            'Submit Force Report',
            'force_report'
          )}
        </div>
      )}

      {activeTab === 'leader' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                  <Crown className="w-4 h-4" />
                  <span>{spec.shortLabel} Leader Election ({currentYear})</span>
                </div>
                <h3 className="font-cinzel text-xl font-semibold text-stone-900 dark:text-stone-100 flex flex-wrap items-center gap-2">
                  {currentLeaderCandidate ? (
                    <>
                      <span>Current Leader:</span>
                      <UserBadge
                        uid={currentLeaderCandidate.uid}
                        displayName={currentLeaderCandidate.displayName}
                        photoURL={currentLeaderCandidate.photoURL}
                        size="sm"
                      />
                    </>
                  ) : (
                    `Elect ${scopeName} Leader`
                  )}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {spec.leaderElectorate}
                </p>
              </div>

              {currentUser && !paidCandidatePayment && (
                <button
                  type="button"
                  id="alirada-pay-btn-c2p-2lzu-7726"
                  disabled={aliradaBusy || writesDisabled || !myAliradaUid}
                  onClick={handlePayCandidacyAlirada}
                  title={!myAliradaUid ? 'Add your Alirada UID first to pay candidacy fee' : undefined}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-bold text-xs disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <Coins className="w-4 h-4" />
                  {aliradaBusy
                    ? 'Opening Alirada...'
                    : `Pay ${aliradaConfig.pointsAmount} pts via Alirada`}
                </button>
              )}
            </div>

            {currentLeaderCandidate && leaderWinningVote && (
              <div className="p-3.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span className="text-stone-600 dark:text-stone-300">
                    Elected Leader Alirada UID:
                  </span>
                  {leaderAliradaUid ? (
                    <span className="font-mono font-bold text-[#9A740B] dark:text-[#D4AF37] notranslate" translate="no">
                      {leaderAliradaUid}
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Not added yet — elected Leader must add Alirada UID to receive treasury funding
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('departments')}
                  className="font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer shrink-0"
                >
                  Open Departments Payment &amp; Leader Treasury ({totalTreasuryPts.toLocaleString()} PTS) →
                </button>
              </div>
            )}

            {currentUser && !myAliradaUid && (
              <form
                onSubmit={handleSaveInlineAliradaUid}
                className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/5 space-y-2"
              >
                <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Your Alirada UID Number is required before running for Leader or receiving Platform Funding:
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={inlineAliradaUid}
                    onChange={(e) => setInlineAliradaUid(e.target.value)}
                    placeholder="Enter your Alirada UID (e.g. UID-1234)"
                    maxLength={64}
                    className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="submit"
                    disabled={inlineAliradaBusy}
                    className="px-4 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {inlineAliradaBusy ? 'Saving...' : 'Save My Alirada UID'}
                  </button>
                </div>
                {inlineAliradaError && (
                  <div className="text-xs text-red-600 dark:text-red-400">{inlineAliradaError}</div>
                )}
              </form>
            )}

            {aliradaError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                {aliradaError}
              </div>
            )}

            {!voteEligibility.eligible && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
                {voteEligibility.reason}
              </div>
            )}

            {isElectedLeader && activeJurisdiction && (
              <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-700 dark:text-emerald-300">
                <span>
                  You are the elected Leader of {activeJurisdiction.name}.{' '}
                  {activeJurisdiction.courtPinned
                    ? 'You can update the Court pin location inside your area territory.'
                    : 'Pin the Court inside your area territory so it appears on the World Map.'}
                </span>
                <button
                  type="button"
                  onClick={() => onTabChange('court')}
                  className="px-3 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 cursor-pointer"
                >
                  {activeJurisdiction.courtPinned ? 'Update Court Pin' : 'Pin Court Inside Territory'}
                </button>
              </div>
            )}

            {paidCandidatePayment && (
              <form
                onSubmit={handleRegisterPaidCandidate}
                className="p-4 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/5 space-y-3"
              >
                <div className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                  {paidCandidatePayment.amountUsd} pts Alirada Receipt Verified ({paidCandidatePayment.aliradaOrderNumber || paidCandidatePayment.orderId || paidCandidatePayment.externalOrderId}) — Complete Candidacy Filing
                </div>
                <textarea
                  rows={2}
                  required
                  value={candManifesto}
                  onChange={(e) => setCandManifesto(e.target.value)}
                  placeholder="Write your leadership vision and governance platform..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                />
                <StepGuideBuilder steps={candSteps} onChange={setCandSteps} maxSteps={6} />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
                >
                  Publish Official Candidacy
                </button>
              </form>
            )}
          </div>

          {levelCandidates.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
              No paid candidates registered yet for {scopeName} ({currentYear}).
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {levelCandidates.map((c) => {
                const count = electionVotes.filter((v) => v.choice === c.uid).length;
                const isSelected = myElectionVote?.choice === c.uid;
                const candHistory = participationHistory.filter(
                  (h) => h.targetType === 'candidate' && h.targetId === c.id
                );
                const candEditCount = Math.max(c.editCount || 0, candHistory.length);
                const isCandOwner = currentUser?.uid === c.uid;
                const isEditingThis = editingCandId === c.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border bg-white dark:bg-[#131720] p-5 space-y-3 ${
                      isSelected ? 'border-[#D4AF37]' : 'border-stone-200 dark:border-stone-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <UserBadge
                        uid={c.uid}
                        displayName={c.displayName}
                        photoURL={c.photoURL}
                        subtitle={`Paid ${c.amountUsd || aliradaConfig.pointsAmount} pts via Alirada (${c.paidYear})`}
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
                              onClick={() => setCandHistoryTarget(c)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                              History ({candEditCount})
                            </button>
                          )}
                          {isCandOwner && !writesDisabled && !isEditingThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCandId(c.id);
                                setEditCandManifesto(c.manifesto);
                                setEditCandSteps(
                                  (c.steps || []).map((s) => ({
                                    title: s.title || '',
                                    text: s.text || '',
                                    videoUrl: s.videoUrl || '',
                                    imageUrl: s.imageUrl || '',
                                    linkUrl: s.linkUrl || '',
                                    linkLabel: s.linkLabel || '',
                                  }))
                                );
                                setEditCandReason('');
                                setCandEditError(null);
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
                          if (candEditBusy) return;
                          setCandEditBusy(true);
                          setCandEditError(null);
                          try {
                            await editCandidateWithHistory({
                              candidate: c,
                              editor: currentUser,
                              manifesto: editCandManifesto,
                              steps: editCandSteps,
                              editReason: editCandReason,
                            });
                            setEditingCandId(null);
                          } catch (err) {
                            setCandEditError(
                              err instanceof Error ? err.message : 'Unable to save candidacy edit.'
                            );
                          } finally {
                            setCandEditBusy(false);
                          }
                        }}
                        className="rounded-xl border border-[#D4AF37]/40 bg-stone-50 dark:bg-[#0B0D12] p-3.5 space-y-3"
                      >
                        {candEditError && (
                          <div className="text-xs text-red-600 dark:text-red-400">
                            {candEditError}
                          </div>
                        )}
                        <textarea
                          rows={3}
                          required
                          value={editCandManifesto}
                          onChange={(e) => setEditCandManifesto(e.target.value)}
                          placeholder="Updated leadership vision and governance platform..."
                          className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                        />
                        <StepGuideBuilder steps={editCandSteps} onChange={setEditCandSteps} maxSteps={6} />
                        <input
                          type="text"
                          value={editCandReason}
                          onChange={(e) => setEditCandReason(e.target.value)}
                          placeholder="Optional edit note..."
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={candEditBusy}
                            className="px-3.5 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {candEditBusy ? 'Saving...' : 'Save Platform & Archive Previous'}
                          </button>
                          <button
                            type="button"
                            disabled={candEditBusy}
                            onClick={() => setEditingCandId(null)}
                            className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <p className="text-sm text-stone-600 dark:text-stone-300 whitespace-pre-line break-words">
                          <LinkifiedText text={c.manifesto} />
                        </p>
                        <StepGuideViewer steps={c.steps} />
                      </>
                    )}

                    <button
                      type="button"
                      disabled={!voteEligibility.eligible || busy || writesDisabled}
                      onClick={() =>
                        currentUser &&
                        castChangeableVote({
                          targetType: 'election',
                          targetKey: electionTargetKey,
                          level,
                          scopeId,
                          choice: c.uid,
                          user: currentUser,
                        })
                      }
                      className={`w-full py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                        isSelected
                          ? 'bg-[#D4AF37] text-stone-950'
                          : 'border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15'
                      }`}
                    >
                      {isSelected ? 'Your Current Vote (Changeable)' : 'Cast / Switch 1 Vote'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'departments' && (() => {
        // Group treasury fundings under Leader UID (active elected leader first)
        const treasuryGroupsMap = new Map<
          string,
          {
            leaderUid: string;
            leaderName: string;
            leaderPhoto?: string;
            leaderAliradaUid?: string;
            totalPts: number;
            entries: TreasuryFunding[];
          }
        >();

        if (currentLeaderCandidate && leaderWinningVote) {
          treasuryGroupsMap.set(currentLeaderCandidate.uid, {
            leaderUid: currentLeaderCandidate.uid,
            leaderName: leaderProfile?.displayName || currentLeaderCandidate.displayName,
            leaderPhoto: leaderProfile?.photoURL || currentLeaderCandidate.photoURL,
            leaderAliradaUid: effectiveTargetAliradaUid || undefined,
            totalPts: 0,
            entries: [],
          });
        }

        for (const f of completedLevelFundings) {
          const existing = treasuryGroupsMap.get(f.leaderUid);
          const liveLeaderProfile = allUsers.find((u) => u.uid === f.leaderUid);
          if (existing) {
            existing.totalPts += f.amountPts || 0;
            if (!existing.leaderAliradaUid) {
              existing.leaderAliradaUid =
                f.leaderAliradaUid || liveLeaderProfile?.aliradaUid || undefined;
            }
            existing.entries.push(f);
          } else {
            treasuryGroupsMap.set(f.leaderUid, {
              leaderUid: f.leaderUid,
              leaderName: liveLeaderProfile?.displayName || f.leaderName,
              leaderPhoto: liveLeaderProfile?.photoURL || f.leaderPhoto,
              leaderAliradaUid: f.leaderAliradaUid || liveLeaderProfile?.aliradaUid || undefined,
              totalPts: f.amountPts || 0,
              entries: [f],
            });
          }
        }

        const treasuryGroups = Array.from(treasuryGroupsMap.values());
        const totalAllocPct =
          Math.round(displayedCauses.reduce((sum, c) => sum + (Number(c.percentage) || 0), 0) * 100) /
          100;
        const totalAllocPts = Math.round(((totalTreasuryPts * totalAllocPct) / 100) * 100) / 100;
        const unallocatedPct = Math.max(0, Math.round((100 - totalAllocPct) * 100) / 100);
        const unallocatedPts = Math.max(
          0,
          Math.round((totalTreasuryPts - totalAllocPts) * 100) / 100
        );

        return (
          <div className="space-y-6">
            {/* Elected Entity Leaders Under Level Leader */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                <Layers className="w-4 h-4" />
                <span>Elected Entity Leaders Under {spec.shortLabel} Leader</span>
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Departments (Govern, Educate, Work, Social) are formed by the elected leaders of Entities at this level, led by the {spec.shortLabel} Leader. All department ballots grant 1 changeable vote.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {DEPARTMENTS.map((dept) => {
                  const count = electedEntityLeaders.filter((x) => x.entity.department === dept).length;
                  return (
                    <div
                      key={dept}
                      className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-3"
                    >
                      <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">{dept}</div>
                      <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-0.5">
                        {count} Entity {count === 1 ? 'Leader' : 'Leaders'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {electedEntityLeaders.length > 0 && (
                <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-2">
                  <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    Elected Entity Leaders
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {electedEntityLeaders.map((item) => {
                      const leaderObj = allUsers.find((u) => u.uid === item.leaderUid);
                      return (
                        <div
                          key={item.entity.id}
                          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] text-xs"
                        >
                          <UserBadge
                            uid={item.leaderUid}
                            displayName={item.leaderName}
                            photoURL={leaderObj?.photoURL}
                            subtitle={`${item.entity.name} (${item.entity.department})`}
                            size="xs"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* General Leader Payment Service via Alirada Quick-Pay JS SDK (No Preorder) */}
            <div className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                    <Wallet className="w-4 h-4" />
                    <span>General Leader Payment Service — Alirada Quick-Pay ({quickPayWidgetCode})</span>
                  </div>
                  <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                    Fund {scopeName} Elected Leader Treasury
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    No pre-order required. Sign in with Alirada using your Funder UID and the Target Leader UID below — once sent, the Elected Leader receives a notification and confirms receipt through Alirada Payment before it counts in the treasury ledger.
                  </p>
                </div>
              </div>

              {currentLeaderCandidate && leaderWinningVote ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Target Leader UID Card */}
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Target Leader (Payee)
                      </div>
                      <UserBadge
                        uid={currentLeaderCandidate.uid}
                        displayName={leaderProfile?.displayName || currentLeaderCandidate.displayName}
                        photoURL={leaderProfile?.photoURL || currentLeaderCandidate.photoURL}
                        subtitle={getDisplayUniversalId(leaderProfile) || 'Alirada UID not added yet'}
                        size="md"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
                          Target Leader Alirada UID
                        </div>
                        {effectiveTargetAliradaUid ? (
                          <div
                            className="font-mono text-sm font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums notranslate"
                            translate="no"
                          >
                            {effectiveTargetAliradaUid}
                          </div>
                        ) : (
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Not added yet by Leader
                          </div>
                        )}
                      </div>
                      {effectiveTargetAliradaUid && (
                        <button
                          type="button"
                          onClick={() => void handleCopyLeaderAliradaUid()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {copiedLeaderAlirada ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedLeaderAlirada ? 'Copied UID' : 'Copy Target UID'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Funder UID & Pay Trigger Card */}
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        User (Funder) Alirada UID
                      </div>
                      {currentUser ? (
                        myAliradaUid ? (
                          <div className="space-y-1">
                            <div
                              className="font-mono text-sm font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums notranslate"
                              translate="no"
                            >
                              {myAliradaUid}
                            </div>
                            <div className="text-[11px] text-stone-500 dark:text-stone-400">
                              Services:{' '}
                              <span className="font-mono text-stone-700 dark:text-stone-300">
                                {(activeLeaderConfig?.enabledServices || ['p2p_transfer']).join(', ')}
                              </span>
                              {activeLeaderConfig?.triggerEnabled && activeLeaderConfig.triggerType !== 'None'
                                ? ` · Trigger: ${activeLeaderConfig.triggerType}`
                                : ''}
                            </div>
                            {activeLeaderConfig?.clientFields && activeLeaderConfig.clientFields.length > 0 && (
                              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                Client Fields:{' '}
                                {activeLeaderConfig.clientFields
                                  .map((f) => `${f.name}${f.mandatory ? ' (Required)' : ' (Optional)'}`)
                                  .join(', ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Add your Alirada UID below before paying
                          </div>
                        )
                      ) : (
                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          Sign in with Google to fund the elected Leader&apos;s Treasury.
                        </div>
                      )}
                    </div>

                    {currentUser ? (
                      myAliradaUid && (
                        <button
                          type="button"
                          disabled={quickPayBusy || writesDisabled}
                          onClick={() => void handleQuickPayLeader()}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-bold text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <Coins className="w-4 h-4 shrink-0" />
                          {quickPayBusy ? 'Opening Quick Pay...' : 'Quick Pay with Alirada'}
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="w-full px-4 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-bold text-xs whitespace-nowrap cursor-pointer"
                      >
                        Sign in with Google to Fund
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-amber-800 dark:text-amber-300">
                    No {spec.shortLabel} Leader is elected for <strong>{scopeName}</strong> yet. Elect a Leader first so treasury funding can be routed to their Alirada UID and recorded under their name.
                  </div>
                  <button
                    type="button"
                    onClick={() => onTabChange('leader')}
                    className="px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Go to Leader Election
                  </button>
                </div>
              )}

              {/* Inline Alirada UID capture when signed-in citizen has none */}
              {currentUser && !myAliradaUid && (
                <form
                  onSubmit={handleSaveInlineAliradaUid}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Add Your Alirada UID Number to Pay or Get Paid
                    </span>
                    {onNavigateProfile && (
                      <button
                        type="button"
                        onClick={onNavigateProfile}
                        className="text-xs font-medium text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        Open Profile Settings
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required
                      value={inlineAliradaUid}
                      onChange={(e) => setInlineAliradaUid(e.target.value)}
                      placeholder="Enter your Alirada UID (e.g. UID-1234)"
                      maxLength={64}
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                    />
                    <button
                      type="submit"
                      disabled={inlineAliradaBusy}
                      className="px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {inlineAliradaBusy ? 'Saving UID...' : 'Save My Alirada UID'}
                    </button>
                  </div>
                  {inlineAliradaError && (
                    <div className="text-xs text-red-600 dark:text-red-400">{inlineAliradaError}</div>
                  )}
                </form>
              )}

              {/* Fallback entry only when Alirada SDK returns without numeric points */}
              {pendingQuickPayReceipt && (
                <form
                  onSubmit={handleSaveQuickPayReceipt}
                  className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/5 p-4 space-y-3"
                >
                  <div className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                    Record Completed Alirada Transfer Receipt
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-300">
                    The widget completed without transmitting the numeric PTS field. Confirm your Alirada PTS amount and Receipt / Reference number to add it directly to {leaderProfile?.displayName || currentLeaderCandidate?.displayName}&apos;s immutable funding ledger.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Paid Amount (PTS)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        required
                        value={receiptPointsInput}
                        onChange={(e) => setReceiptPointsInput(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Alirada Receipt / Ref #
                      </label>
                      <input
                        type="text"
                        required
                        value={receiptTxRefInput}
                        onChange={(e) => setReceiptTxRefInput(e.target.value)}
                        placeholder={pendingQuickPayReceipt.transactionId}
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={receiptNoteInput}
                        onChange={(e) => setReceiptNoteInput(e.target.value)}
                        placeholder="Optional memo..."
                        maxLength={240}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="sm:col-span-4 flex gap-2">
                      <button
                        type="submit"
                        disabled={quickPayBusy}
                        className="flex-1 px-3 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        {quickPayBusy ? 'Adding...' : 'Add to Funding Ledger'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingQuickPayReceipt(null)}
                        className="px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {quickPayError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                  {quickPayError}
                </div>
              )}
              {quickPaySuccess && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                  {quickPaySuccess}
                </div>
              )}
            </div>

            {/* Leader-Only Quick-Pay Widget & Target UID Trigger Configuration */}
            {isElectedLeader && currentLeaderCandidate && leaderWinningVote && (
              <div className="rounded-xl border border-[#D4AF37]/50 bg-white dark:bg-[#131720] p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                      <Settings2 className="w-4 h-4" />
                      <span>Leader-Only Alirada Widget &amp; Target UID Trigger Setup</span>
                    </div>
                    <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                      Configure Payment Services, Target UID Trigger &amp; Client Info Fields
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Visible only to you as the elected {spec.shortLabel} Leader. Every completed payment posts atomically to both Client UID and Target UID ledgers via Alirada&apos;s <span className="font-mono">ALIRADA_WIDGET_TRIGGER</span> listener.
                    </p>
                  </div>
                </div>

                {/* Step 1: General Widget Services */}
                <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
                  <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    1. General Widget Services (Select Accepted Payment Modes)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ALIRADA_SERVICES.map((svc) => {
                      const active = enabledServicesInput.includes(svc.id as AliradaServiceType);
                      return (
                        <label
                          key={svc.id}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            active
                              ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#9A740B] dark:text-[#D4AF37] font-semibold'
                              : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => {
                              const id = svc.id as AliradaServiceType;
                              setEnabledServicesInput((prev) =>
                                prev.includes(id)
                                  ? prev.length > 1
                                    ? prev.filter((item) => item !== id)
                                    : prev
                                  : [...prev, id]
                              );
                            }}
                          />
                          <span>{svc.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Optional External Trigger (Target UID) */}
                <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      2. Target UID &amp; Post-Payment External Trigger
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={triggerEnabledInput}
                        onChange={(e) => setTriggerEnabledInput(e.target.checked)}
                      />
                      <span>Enable Post-Payment Trigger</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Target Leader Alirada UID
                      </label>
                      <input
                        type="text"
                        value={targetAliradaUidInput}
                        onChange={(e) => setTargetAliradaUidInput(e.target.value)}
                        placeholder={leaderAliradaUid || 'UID-1'}
                        maxLength={64}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        External Trigger Mode
                      </label>
                      <select
                        value={triggerTypeInput}
                        onChange={(e) => setTriggerTypeInput(e.target.value as AliradaTriggerType)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      >
                        {ALIRADA_TRIGGER_MODES.map((mode) => (
                          <option key={mode} value={mode}>
                            {mode}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Target Lock Mode
                      </label>
                      <select
                        value={targetLockModeInput}
                        onChange={(e) =>
                          setTargetLockModeInput(e.target.value as 'flexible' | 'locked')
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      >
                        <option value="flexible">Flexible (Funder confirms Target UID)</option>
                        <option value="locked">Locked to Leader Target UID</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Step 3: Optional vs. Mandatory Client Info Fields */}
                <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-800">
                  <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    3. Optional vs. Mandatory Client Info Fields
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={newFieldName}
                      onChange={(e) => setNewFieldName(e.target.value)}
                      placeholder="Field label (e.g. Delivery Email, External Order #)..."
                      maxLength={80}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                    />
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newFieldMandatory}
                        onChange={(e) => setNewFieldMandatory(e.target.checked)}
                      />
                      <span>Mandatory</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newFieldName.trim() || clientFieldsInput.length >= 10) return;
                        setClientFieldsInput((prev) => [
                          ...prev,
                          { name: newFieldName.trim(), mandatory: newFieldMandatory },
                        ]);
                        setNewFieldName('');
                        setNewFieldMandatory(false);
                      }}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-[#D4AF37]/10"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Field
                    </button>
                  </div>

                  {clientFieldsInput.length > 0 && (
                    <div className="space-y-1.5">
                      {clientFieldsInput.map((cf, idx) => (
                        <div
                          key={`${cf.name}_${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] text-xs"
                        >
                          <span className="font-medium text-stone-800 dark:text-stone-200">
                            {cf.name}
                          </span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-stone-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={cf.mandatory}
                                onChange={() =>
                                  setClientFieldsInput((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, mandatory: !item.mandatory } : item
                                    )
                                  )
                                }
                              />
                              <span>Mandatory</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setClientFieldsInput((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={`Remove ${cf.name}`}
                              className="text-red-500 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Step 4: Widget Code & Preview Token */}
                <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      4. Quick-Pay Widget Code &amp; Preview Token
                    </span>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const synced = buildLeaderTriggerPreviewToken(leaderPreviewTokenInput, {
                            widgetCode: leaderWidgetCodeInput,
                            targetUid: targetAliradaUidInput.trim() || leaderAliradaUid,
                            triggerType: triggerEnabledInput ? triggerTypeInput : 'None',
                            targetLockMode: targetLockModeInput,
                            enabledServices: enabledServicesInput,
                            requiredClientFields: clientFieldsInput,
                          });
                          setLeaderPreviewTokenInput(synced);
                          setLeaderConfigNotice('Synced your widget settings into the Preview Token payload.');
                        }}
                        className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        Sync Settings into Preview Token
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLeaderWidgetCodeInput(
                            aliradaConfig.quickPayWidgetCode || ALIRADA_QUICKPAY_CONFIG.widgetCode
                          );
                          setLeaderPreviewTokenInput(
                            aliradaConfig.quickPayPreviewToken || ALIRADA_QUICKPAY_CONFIG.previewToken
                          );
                          setLeaderConfigNotice('Restored official default Quick-Pay token.');
                        }}
                        className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400 hover:underline cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Reset Default Token
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Widget Code
                      </label>
                      <input
                        type="text"
                        value={leaderWidgetCodeInput}
                        onChange={(e) => setLeaderWidgetCodeInput(e.target.value)}
                        placeholder="GPW-MJKG-3542"
                        maxLength={64}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="md:col-span-8">
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                        Quick-Pay Preview Token
                      </label>
                      <textarea
                        rows={2}
                        value={leaderPreviewTokenInput}
                        onChange={(e) => setLeaderPreviewTokenInput(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                  </div>
                </div>

                {leaderConfigError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                    {leaderConfigError}
                  </div>
                )}
                {leaderConfigNotice && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                    {leaderConfigNotice}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={leaderConfigBusy || writesDisabled}
                    onClick={() => void handleSaveLeaderConfig()}
                    className="px-5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {leaderConfigBusy ? 'Saving Configuration...' : 'Save Widget & Trigger Configuration'}
                  </button>
                </div>
              </div>
            )}

            {/* Leader Treasury Cause & Project Percentage Allocations (Visible to Everybody) */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                    <PieChart className="w-4 h-4" />
                    <span>Public Cause &amp; Project Allocations ({scopeName})</span>
                  </div>
                  <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                    Leader Treasury Distribution &amp; Calculated Project Amounts
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Everybody can see the exact percentage and calculated PTS funded for Force Funding and every Leader project.
                  </p>
                </div>
              </div>

              {/* Treasury Allocation KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-3.5">
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                    Total Leader Treasury
                  </div>
                  <div className="font-mono text-xl font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums mt-0.5">
                    {totalTreasuryPts.toLocaleString()} PTS
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-3.5">
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                    Allocated Across Causes
                  </div>
                  <div
                    className={`font-mono text-xl font-bold tabular-nums mt-0.5 ${
                      totalAllocPct > 100
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-stone-900 dark:text-stone-100'
                    }`}
                  >
                    {totalAllocPct}% · {totalAllocPts.toLocaleString()} PTS
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-3.5">
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                    Unallocated Reserve
                  </div>
                  <div className="font-mono text-xl font-bold text-stone-700 dark:text-stone-300 tabular-nums mt-0.5">
                    {unallocatedPct}% · {unallocatedPts.toLocaleString()} PTS
                  </div>
                </div>
              </div>

              {/* Causes List */}
              <div className="space-y-3">
                {displayedCauses.map((cause) => {
                  const pct = Math.max(0, Math.min(100, Number(cause.percentage) || 0));
                  const calcPts = Math.round(((totalTreasuryPts * pct) / 100) * 100) / 100;
                  const isForce = Boolean(cause.isForce || cause.id === 'force_funding');
                  return (
                    <div
                      key={cause.id}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-4 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                              {cause.title}
                            </span>
                            <span className="text-[11px] font-mono uppercase tracking-wider text-[#9A740B] dark:text-[#D4AF37]">
                              {cause.department}
                            </span>
                          </div>
                          {cause.description && (
                            <p className="text-xs text-stone-500 dark:text-stone-400">
                              {cause.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          {isElectedLeader ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.5"
                                value={pct}
                                onChange={(e) => {
                                  const nextVal = Math.max(
                                    0,
                                    Math.min(100, Number(e.target.value) || 0)
                                  );
                                  setDraftCauses((prev) =>
                                    prev.map((item) =>
                                      item.id === cause.id
                                        ? { ...item, percentage: nextVal }
                                        : item
                                    )
                                  );
                                }}
                                aria-label={`${cause.title} percentage`}
                                className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                              />
                              <span className="text-xs font-mono text-stone-500">%</span>
                            </div>
                          ) : (
                            <span className="font-mono text-xs font-semibold text-stone-700 dark:text-stone-300 tabular-nums">
                              {pct}%
                            </span>
                          )}

                          <div className="text-right font-mono text-sm font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums min-w-[96px]">
                            {calcPts.toLocaleString()} PTS
                          </div>

                          {isElectedLeader && !isForce && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftCauses((prev) =>
                                  prev.filter((item) => item.id !== cause.id)
                                )
                              }
                              aria-label={`Remove ${cause.title}`}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="w-full h-1.5 rounded bg-stone-200 dark:bg-stone-800 overflow-hidden">
                        <div
                          className="h-full bg-[#C59B27] dark:bg-[#D4AF37] transition-all"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Leader-Only Add Custom Cause / Project & Save Percentages */}
              {isElectedLeader && currentLeaderCandidate && leaderWinningVote && (
                <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3">
                  <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    Add New Cause / Project Allocation
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                        Project / Cause Title
                      </label>
                      <input
                        type="text"
                        value={newCauseTitle}
                        onChange={(e) => setNewCauseTitle(e.target.value)}
                        placeholder="e.g. Clean Water Grid or Youth Tech Lab"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                        Department
                      </label>
                      <select
                        value={newCauseDept}
                        onChange={(e) => setNewCauseDept(e.target.value as LeaderCauseDepartment)}
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      >
                        {CAUSE_DEPARTMENTS.filter((d) => d !== 'Force').map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                        Share (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={newCausePct}
                        onChange={(e) => setNewCausePct(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                        Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={newCauseDesc}
                        onChange={(e) => setNewCauseDesc(e.target.value)}
                        placeholder="Scope..."
                        maxLength={240}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!newCauseTitle.trim() || draftCauses.length >= 20) return;
                          const pct = Math.max(0, Math.min(100, Number(newCausePct) || 0));
                          const newItem: LeaderFundingCause = {
                            id: `cause_${Date.now().toString(36)}`,
                            title: newCauseTitle.trim(),
                            department: newCauseDept,
                            ...(newCauseDesc.trim() ? { description: newCauseDesc.trim() } : {}),
                            percentage: pct,
                          };
                          setDraftCauses((prev) => [...prev, newItem]);
                          setNewCauseTitle('');
                          setNewCauseDesc('');
                        }}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 font-semibold text-xs whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Cause
                      </button>
                    </div>
                  </div>

                  {totalAllocPct > 100 && (
                    <div className="text-xs text-red-600 dark:text-red-400 font-medium">
                      Total percentage is {totalAllocPct}%. Reduce percentages so the total is 100% or less before saving.
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={leaderConfigBusy || writesDisabled || totalAllocPct > 100}
                      onClick={() =>
                        void handleSaveLeaderConfig(
                          draftCauses,
                          'Saved cause percentages and updated public calculated PTS allocations.'
                        )
                      }
                      className="px-5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {leaderConfigBusy ? 'Saving...' : 'Save Cause Percentages'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Pending Incoming Transfers Requiring Leader Confirmation via Alirada */}
            {(pendingLevelFundings.length > 0 || confirmFundingError || confirmFundingSuccess) && (
              <div className="rounded-xl border border-amber-500/40 bg-white dark:bg-[#131720] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      <Clock className="w-4 h-4" />
                      <span>Pending Incoming Transfers — Awaiting Elected Leader Confirmation</span>
                    </div>
                    <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                      Leader Alirada Payment Verification ({pendingLevelFundings.length})
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Pending payments do not count toward Total Leader Treasury or Force allocations until the Elected Leader confirms receipt through Alirada Payment.
                    </p>
                  </div>
                </div>

                {confirmFundingError && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
                    {confirmFundingError}
                  </div>
                )}
                {confirmFundingSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                    {confirmFundingSuccess}
                  </div>
                )}

                {pendingLevelFundings.length > 0 && (
                  <div className="divide-y divide-stone-200 dark:divide-stone-800">
                    {pendingLevelFundings.map((entry) => {
                      const funderProf = allUsers.find((u) => u.uid === entry.funderUid);
                      const pendingRef = entry.orderNumber || entry.transactionId;
                      const isTargetLeader = Boolean(
                        isElectedLeader && currentUser && entry.leaderUid === currentUser.uid
                      );
                      const isConfirming = confirmingFundingId === entry.id;
                      const createdMs = timestampToMs(entry.createdAt);
                      return (
                        <div
                          key={entry.id}
                          className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <UserBadge
                                uid={entry.funderUid}
                                displayName={funderProf?.displayName || entry.funderName}
                                photoURL={funderProf?.photoURL || entry.funderPhoto}
                                size="xs"
                              />
                              <span className="font-mono text-[11px] text-[#9A740B] dark:text-[#D4AF37] notranslate" translate="no">
                                Funder UID: {entry.funderAliradaUid || entry.funderUniversalId || 'N/A'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                                PENDING CONFIRMATION
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-stone-500 dark:text-stone-400">
                              <span>
                                Ref:{' '}
                                <strong className="text-stone-800 dark:text-stone-200 select-all notranslate" translate="no">
                                  {pendingRef}
                                </strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopyPendingRef(entry.id, pendingRef)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-200 dark:border-stone-700 text-[10px] hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                              >
                                {copiedPendingRefId === entry.id ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                {copiedPendingRefId === entry.id ? 'Copied' : 'Copy Ref'}
                              </button>
                              {createdMs > 0 && <span>· {new Date(createdMs).toLocaleString()}</span>}
                            </div>
                            {entry.note && (
                              <p className="text-stone-600 dark:text-stone-300">{entry.note}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <span className="font-mono font-bold text-sm text-amber-700 dark:text-amber-300 tabular-nums">
                              {entry.amountPts.toLocaleString()} PTS
                            </span>
                            {isTargetLeader && !writesDisabled && (
                              <>
                                <button
                                  type="button"
                                  disabled={Boolean(confirmingFundingId)}
                                  onClick={() => void handleConfirmPendingFunding(entry)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {isConfirming ? 'Opening Alirada...' : 'Confirm Payment via Alirada'}
                                </button>
                                {confirmFallbackId === entry.id && (
                                  <button
                                    type="button"
                                    disabled={Boolean(confirmingFundingId)}
                                    onClick={() => void handleManualConfirmFallback(entry)}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold text-xs cursor-pointer"
                                  >
                                    Complete Ledger Count
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Leader Treasury Ledger Grouped Under Leader Name & Funder Info (Immutable, Verified) */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                    Leader Treasury &amp; Funding Ledger ({scopeName})
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Counts only Alirada payments confirmed by the Elected Leader through Alirada Payment. Confirmed entries carry permanent Receipt &amp; Verification references and cannot be voided by anyone.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                  {totalTreasuryPts.toLocaleString()} PTS · {completedLevelFundings.length}{' '}
                  {completedLevelFundings.length === 1 ? 'Contribution' : 'Contributions'}
                </span>
              </div>

              {treasuryGroups.length === 0 ? (
                <div className="p-5 rounded-lg border border-dashed border-stone-200 dark:border-stone-800 text-center text-xs text-stone-500 dark:text-stone-400">
                  No confirmed treasury contributions counted for {scopeName} yet. Elect a Leader and send funds via Alirada Quick-Pay above.
                </div>
              ) : (
                <div className="space-y-4">
                  {treasuryGroups.map((group) => (
                    <div
                      key={group.leaderUid}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-stone-200 dark:border-stone-800">
                        <div className="flex flex-wrap items-center gap-3">
                          <UserBadge
                            uid={group.leaderUid}
                            displayName={group.leaderName}
                            photoURL={group.leaderPhoto}
                            subtitle={
                              group.leaderAliradaUid
                                ? `Leader Treasury · Alirada UID: ${group.leaderAliradaUid}`
                                : 'Leader Treasury'
                            }
                            size="md"
                          />
                        </div>
                        <div className="text-right font-mono text-xs tabular-nums">
                          <div className="font-bold text-[#9A740B] dark:text-[#D4AF37]">
                            {group.totalPts.toLocaleString()} PTS Total
                          </div>
                          <div className="text-stone-500 dark:text-stone-400">
                            {group.entries.length} {group.entries.length === 1 ? 'funder' : 'funders'}
                          </div>
                        </div>
                      </div>

                      {group.entries.length === 0 ? (
                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          No confirmed funders counted under {group.leaderName} yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-stone-200 dark:divide-stone-800">
                          {group.entries.map((entry) => {
                            const funderProf = allUsers.find((u) => u.uid === entry.funderUid);
                            const createdMs = timestampToMs(entry.createdAt);
                            const receiptCode = entry.orderNumber || entry.transactionId;
                            return (
                              <div
                                key={entry.id}
                                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <UserBadge
                                      uid={entry.funderUid}
                                      displayName={funderProf?.displayName || entry.funderName}
                                      photoURL={funderProf?.photoURL || entry.funderPhoto}
                                      size="xs"
                                    />
                                    <span className="font-mono text-[11px] text-[#9A740B] dark:text-[#D4AF37] notranslate" translate="no">
                                      Alirada UID: {entry.funderAliradaUid || entry.funderUniversalId || 'Not added'}
                                    </span>
                                  </div>
                                  {entry.note && (
                                    <p className="text-stone-600 dark:text-stone-300">{entry.note}</p>
                                  )}
                                  {entry.clientInfoSummary && (
                                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                                      Client Info: {entry.clientInfoSummary}
                                    </p>
                                  )}
                                  <div className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                                    Receipt / Ref:{' '}
                                    <span className="font-semibold text-stone-800 dark:text-stone-200 select-all notranslate" translate="no">
                                      {receiptCode}
                                    </span>
                                    {entry.transactionId && entry.transactionId !== receiptCode
                                      ? ` · Tx: ${entry.transactionId}`
                                      : ''}
                                    {entry.serviceType ? ` · ${entry.serviceType}` : ''}
                                    {createdMs > 0 ? ` · ${new Date(createdMs).toLocaleDateString()}` : ''}
                                  </div>
                                </div>
                                <div className="font-mono font-bold text-sm text-[#9A740B] dark:text-[#D4AF37] tabular-nums shrink-0">
                                  {entry.amountPts.toLocaleString()} PTS
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {renderProposalsSection(
              ['department_discussion'],
              `${spec.shortLabel} Department Discussions & Policy Ballots`,
              'Propose Policy Option to Ballot',
              'department_discussion'
            )}
          </div>
        );
      })()}

      {activeTab === 'entities' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                {spec.shortLabel} Entities — {scopeName}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Create an entity by pinning its exact location on the Google Map, or enter an entity to join, elect its leader, and discuss policy.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCreateEntity}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              Create & Pin Entity
            </button>
          </div>

          {levelEntities.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
              No entities pinned for {scopeName} yet. Click &quot;Create &amp; Pin Entity&quot; to place one on the map.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {levelEntities.map((ent) => {
                const memCount = entityMembers.filter(
                  (m) => m.entityId === ent.id && m.status === 'approved'
                ).length;
                return (
                  <div
                    key={ent.id}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                        <span className="font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                          {ent.department} Department
                        </span>
                        <span className="font-mono tabular-nums">
                          {memCount} {memCount === 1 ? 'member' : 'members'}
                        </span>
                      </div>
                      <h4 className="font-cinzel font-semibold text-base text-stone-900 dark:text-stone-100">
                        {ent.name}
                      </h4>
                      <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-2">
                        {ent.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEnterEntity(ent)}
                      className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15 font-semibold text-xs transition-colors cursor-pointer"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      Enter Entity & Discussion
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'advice' && (() => {
        const adviceItems = scopedProposals.filter((p) => p.kind === 'group_advice');
        const goodAdviceBook = adviceItems
          .map((p) => ({
            proposal: p,
            tally: computeMajorityTally(votes.filter((v) => v.targetKey === `prop_${p.id}`)),
          }))
          .filter((item) => item.tally.approve > item.tally.reject && item.tally.approve >= 1);

        return (
          <div className="space-y-6">
            {/* Good Advice Book */}
            <div className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                    <BookOpen className="w-4 h-4" />
                    <span>Official Good Advice Book ({goodAdviceBook.length})</span>
                  </div>
                  <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                    Good Advice Book — {scopeName}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Cross-group advice approved by majority vote of {scopeName} members enters this group&apos;s permanent Good Advice Book.
                  </p>
                </div>
              </div>

              {goodAdviceBook.length === 0 ? (
                <div className="p-5 rounded-lg border border-dashed border-stone-200 dark:border-stone-800 text-center text-xs text-stone-500 dark:text-stone-400">
                  No advice has reached majority member approval for {scopeName}&apos;s Good Advice Book yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {goodAdviceBook.map(({ proposal, tally }) => (
                    <div
                      key={`book_${proposal.id}`}
                      className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-cinzel text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {proposal.title}
                        </h4>
                        <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                          {tally.approve} Approve · {tally.reject} Reject
                        </span>
                      </div>
                      <p className="text-xs text-stone-700 dark:text-stone-300 whitespace-pre-line break-words">
                        <LinkifiedText text={proposal.summary} />
                      </p>
                      <div className="flex items-center justify-between pt-2 border-t border-emerald-500/20">
                        <UserBadge
                          uid={proposal.authorUid}
                          displayName={proposal.authorName}
                          photoURL={proposal.authorPhoto}
                          size="xs"
                        />
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Accepted in Good Advice Book
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Public Cross-Group Advice Form (Open to Anybody) */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                  Give Advice to {scopeName} (Open to Any Citizen / Group)
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Anybody on the platform can submit constructive advice to another group. Members of {scopeName} vote to accept good advice into their Good Advice Book.
                </p>
              </div>

              {!currentUser ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-4 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
                >
                  Sign in with Google to Submit Advice
                </button>
              ) : (
                <form onSubmit={handleSubmitAdvice} className="space-y-3">
                  <input
                    type="text"
                    required
                    disabled={writesDisabled || adviceBusy}
                    value={adviceTitle}
                    onChange={(e) => setAdviceTitle(e.target.value)}
                    placeholder={`Advice subject for ${scopeName}...`}
                    maxLength={140}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  <textarea
                    rows={3}
                    required
                    disabled={writesDisabled || adviceBusy}
                    value={adviceSummary}
                    onChange={(e) => setAdviceSummary(e.target.value)}
                    placeholder="Write constructive advice for this group..."
                    maxLength={2000}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  {adviceNotice && (
                    <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                      {adviceNotice}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={writesDisabled || adviceBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {adviceBusy ? 'Submitting Advice...' : `Send Advice to ${scopeName}`}
                  </button>
                </form>
              )}
            </div>

            {/* Advice Voting Queue */}
            <div className="space-y-3">
              <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                Submitted Advice &amp; Group Member Voting ({adviceItems.length})
              </h3>
              {adviceItems.length === 0 ? (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
                  No advice submitted to {scopeName} yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {adviceItems.map((p) => (
                    <ProposalCard
                      key={p.id}
                      proposal={p}
                      votes={votes}
                      currentUser={currentUser}
                      participationHistory={participationHistory}
                      isUserRestricted={isUserRestricted}
                      isBlockedGroup={isGroupBlocked}
                      isGroupMember={isGroupMember}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'members' && (() => {
        const sortedMembers = [...levelMembers].sort((a, b) => {
          const aActive = getMemberActivityStatus(a, userModerations).active ? 1 : 0;
          const bActive = getMemberActivityStatus(b, userModerations).active ? 1 : 0;
          return bActive - aActive;
        });
        const activeCount = sortedMembers.filter(
          (m) => getMemberActivityStatus(m, userModerations).active
        ).length;
        const inactiveCount = sortedMembers.length - activeCount;

        const isMemberOfFamily = Boolean(
          level === 'family' && currentUser && currentUser.familyId === scopeId
        );
        const myActivity = currentUser
          ? getMemberActivityStatus(currentUser, userModerations)
          : null;
        const joinBreakdown = getFamilyMemberBreakdown(
          scopeId,
          allUsers,
          userModerations,
          !isMemberOfFamily ? currentUser?.uid : undefined
        );
        const myFamilyBreakdown = getFamilyMemberBreakdown(
          scopeId,
          allUsers,
          userModerations
        );
        const activeFamilyVoterUids = myFamilyBreakdown.activeMembers.map((m) => m.uid);
        const removalPoolCount = Math.max(1, activeFamilyVoterUids.length);
        const removalThreshold = Math.floor(removalPoolCount / 2) + 1;
        const pendingRemovalsForFamily = familyRemovalRequests.filter(
          (r) => r.familyId === scopeId && r.status === 'pending'
        );

        return (
          <div className="space-y-4">
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                  <Users className="w-4 h-4" />
                  <span>{spec.shortLabel} Members — {scopeName}</span>
                </div>
                <div className="font-mono text-xs text-stone-500 dark:text-stone-400">
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {activeCount} Active
                  </span>{' '}
                  · <span>{inactiveCount} Inactive</span>
                </div>
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                {spec.membersComposition}
              </p>
            </div>

            {level === 'family' && activeJurisdiction && (
              <div className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                    <Lock className="w-4 h-4" />
                    <span>Family Group Active-Member Majority Admission &amp; Removal</span>
                  </div>
                  {joinBreakdown.allMembers.length > 0 && (
                    <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                      Join threshold: {joinBreakdown.majorityThreshold} / {joinBreakdown.votingPool.length}{' '}
                      {joinBreakdown.activeMembers.length > 0 ? 'active members' : 'members'} (
                      {joinBreakdown.inactiveMembers.length} inactive)
                    </span>
                  )}
                </div>

                {(() => {
                  const pendingForThisFamily = familyJoinRequests.filter(
                    (r) => r.familyId === scopeId && r.status === 'pending'
                  );
                  const myReq = currentUser
                    ? familyJoinRequests.find(
                        (r) => r.familyId === scopeId && r.applicantUid === currentUser.uid
                      )
                    : undefined;

                  return (
                    <div className="space-y-3">
                      {!currentUser ? (
                        <button
                          type="button"
                          onClick={onSignIn}
                          className="px-3.5 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
                        >
                          Sign in with Google to Request Membership
                        </button>
                      ) : !isMemberOfFamily && joinBreakdown.allMembers.length > 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-xs text-stone-600 dark:text-stone-300">
                            {myReq?.status === 'approved'
                              ? 'Most active Family members accepted your request! Complete your admission below.'
                              : myReq?.status === 'pending'
                              ? `Your join request is pending (${myReq.approvals.length} active accepts · ${myReq.rejections.length} rejects; need ${joinBreakdown.majorityThreshold} of ${joinBreakdown.votingPool.length} active members).`
                              : 'After creation, new citizens need majority acceptance (>50%) from active Family members to join, and majority of active members can remove a member.'}
                          </p>
                          {myReq?.status === 'approved' ? (
                            <button
                              type="button"
                              disabled={familyBusy}
                              onClick={async () => {
                                setFamilyBusy(true);
                                try {
                                  await completeApprovedFamilyJoin(myReq, currentUser);
                                } finally {
                                  setFamilyBusy(false);
                                }
                              }}
                              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer shrink-0"
                            >
                              Complete Joining Family
                            </button>
                          ) : myReq?.status !== 'pending' ? (
                            <button
                              type="button"
                              disabled={familyBusy || writesDisabled}
                              onClick={async () => {
                                setFamilyBusy(true);
                                try {
                                  await requestJoinFamily({
                                    family: activeJurisdiction,
                                    applicant: currentUser,
                                    existingFamilyMembers: joinBreakdown.allMembers,
                                    activeFamilyMembersCount: joinBreakdown.votingPool.length,
                                  });
                                } finally {
                                  setFamilyBusy(false);
                                }
                              }}
                              className="px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              Request to Join Family
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          Active Family threshold: <strong>{myFamilyBreakdown.majorityThreshold}</strong> of{' '}
                          <strong>{myFamilyBreakdown.votingPool.length}</strong> active members (
                          {myFamilyBreakdown.inactiveMembers.length} inactive). Only active members vote on admissions and member removals.
                        </p>
                      )}

                      {isMemberOfFamily && pendingForThisFamily.length > 0 && (
                        <div className="divide-y divide-stone-200 dark:divide-stone-800 pt-2 border-t border-stone-200 dark:border-stone-800">
                          {pendingForThisFamily.map((req) => {
                            const iApproved = req.approvals.includes(currentUser!.uid);
                            const iRejected = req.rejections.includes(currentUser!.uid);
                            const applicantProfile = allUsers.find((u) => u.uid === req.applicantUid);
                            const canVote = Boolean(myActivity?.active && !writesDisabled);
                            return (
                              <div
                                key={req.id}
                                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="space-y-1">
                                  <UserBadge
                                    uid={req.applicantUid}
                                    displayName={applicantProfile?.displayName || req.applicantName}
                                    photoURL={applicantProfile?.photoURL || req.applicantPhoto}
                                    subtitle={`Active accepts: ${req.approvals.length}/${myFamilyBreakdown.majorityThreshold} needed · Rejects: ${req.rejections.length}`}
                                    size="sm"
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={familyBusy || !canVote}
                                    onClick={async () => {
                                      setFamilyBusy(true);
                                      try {
                                        await voteFamilyJoinRequest({
                                          request: req,
                                          voter: currentUser!,
                                          accept: true,
                                          activeFamilyMemberUids: activeFamilyVoterUids,
                                          fallbackMembersCount: myFamilyBreakdown.allMembers.length,
                                        });
                                      } finally {
                                        setFamilyBusy(false);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                                      iApproved
                                        ? 'bg-emerald-600 text-white'
                                        : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {iApproved ? 'Accepted' : 'Accept'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={familyBusy || !canVote}
                                    onClick={async () => {
                                      setFamilyBusy(true);
                                      try {
                                        await voteFamilyJoinRequest({
                                          request: req,
                                          voter: currentUser!,
                                          accept: false,
                                          activeFamilyMemberUids: activeFamilyVoterUids,
                                          fallbackMembersCount: myFamilyBreakdown.allMembers.length,
                                        });
                                      } finally {
                                        setFamilyBusy(false);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                                      iRejected
                                        ? 'bg-red-600 text-white'
                                        : 'border border-red-500/40 text-red-700 dark:text-red-300'
                                    }`}
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    {iRejected ? 'Rejected' : 'Reject'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {sortedMembers.length === 0 ? (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
                No citizens have assigned themselves to {scopeName} yet. Update your Profile to join this jurisdiction.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {sortedMembers.map((m) => {
                  const status = getMemberActivityStatus(m, userModerations);
                  const pendingRemoval =
                    level === 'family'
                      ? pendingRemovalsForFamily.find((r) => r.targetUid === m.uid)
                      : undefined;
                  const canVoteRemoval = Boolean(
                    isMemberOfFamily &&
                      activeJurisdiction &&
                      currentUser &&
                      m.uid !== currentUser.uid &&
                      myActivity?.active &&
                      !writesDisabled
                  );
                  const votedRemove = Boolean(
                    currentUser && pendingRemoval?.approvals.includes(currentUser.uid)
                  );
                  const votedKeep = Boolean(
                    currentUser && pendingRemoval?.rejections.includes(currentUser.uid)
                  );

                  return (
                    <div
                      key={m.uid}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] hover:border-[#D4AF37]/60 p-4 flex flex-col justify-between gap-3 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openUserProfile(m.uid, m)}
                        className="flex items-center gap-3 text-left bg-transparent border-0 p-0 cursor-pointer w-full"
                      >
                        {m.photoURL ? (
                          <img
                            src={m.photoURL}
                            alt={m.displayName}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-[#D4AF37]/40 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] flex items-center justify-center font-cinzel font-bold text-sm shrink-0">
                            {m.displayName.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate hover:underline">
                            {m.displayName}
                          </div>
                          <div className="text-[11px] font-mono text-[#9A740B] dark:text-[#D4AF37] truncate">
                            {getDisplayUniversalId(m) || 'Alirada UID not added'}
                          </div>
                          <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {[m.countryName, m.cityName, m.districtName, m.familyName]
                              .filter(Boolean)
                              .join(' · ') || 'Global Citizen'}
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800/80">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            status.active
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/70 text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              status.active ? 'bg-emerald-500' : 'bg-stone-400'
                            }`}
                          />
                          {status.statusLabel} · {status.detail}
                        </span>

                        {canVoteRemoval && activeJurisdiction && currentUser && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {pendingRemoval ? (
                              <>
                                <button
                                  type="button"
                                  disabled={familyBusy}
                                  onClick={async () => {
                                    setFamilyBusy(true);
                                    try {
                                      await voteFamilyRemovalRequest({
                                        request: pendingRemoval,
                                        voter: currentUser,
                                        approveRemoval: true,
                                        activeFamilyMemberUids: activeFamilyVoterUids,
                                      });
                                    } finally {
                                      setFamilyBusy(false);
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                    votedRemove
                                      ? 'bg-red-600 text-white'
                                      : 'border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10'
                                  }`}
                                >
                                  <UserMinus className="w-3 h-3" />
                                  Remove ({pendingRemoval.approvals.length}/{removalThreshold})
                                </button>
                                <button
                                  type="button"
                                  disabled={familyBusy}
                                  onClick={async () => {
                                    setFamilyBusy(true);
                                    try {
                                      await voteFamilyRemovalRequest({
                                        request: pendingRemoval,
                                        voter: currentUser,
                                        approveRemoval: false,
                                        activeFamilyMemberUids: activeFamilyVoterUids,
                                      });
                                    } finally {
                                      setFamilyBusy(false);
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                    votedKeep
                                      ? 'bg-emerald-600 text-white'
                                      : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                                  }`}
                                >
                                  Keep ({pendingRemoval.rejections.length})
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={familyBusy}
                                onClick={async () => {
                                  setFamilyBusy(true);
                                  try {
                                    await requestRemoveFamilyMember({
                                      family: activeJurisdiction,
                                      targetMember: m,
                                      actor: currentUser,
                                      activeFamilyMemberUids: activeFamilyVoterUids,
                                    });
                                  } finally {
                                    setFamilyBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10 text-[11px] font-semibold cursor-pointer"
                              >
                                <UserMinus className="w-3 h-3" />
                                Propose Removal
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      <ParticipationHistoryModal
        open={Boolean(candHistoryTarget)}
        onClose={() => setCandHistoryTarget(null)}
        title={
          candHistoryTarget
            ? `${candHistoryTarget.displayName} — ${spec.shortLabel} Leader Platform`
            : ''
        }
        subtitle={`${scopeName} · ${candHistoryTarget?.paidYear || currentYear}`}
        entries={
          candHistoryTarget
            ? participationHistory.filter(
                (h) => h.targetType === 'candidate' && h.targetId === candHistoryTarget.id
              )
            : []
        }
        currentSummary={candHistoryTarget?.manifesto}
      />
    </div>
  );
}

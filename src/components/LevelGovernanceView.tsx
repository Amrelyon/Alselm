import { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Coins,
  Crown,
  Flag,
  Gavel,
  Layers,
  MapPin,
  Plus,
  Scale,
  Shield,
  Users,
} from 'lucide-react';
import { ALIRADA_CANDIDACY_CONFIG, payCandidacyViaAlirada } from '../lib/alirada';
import {
  castChangeableVote,
  createProposal,
  getMembersForLevel,
  isEligibleToVoteLevelLeader,
  joinOrFundForce,
  recordAliradaPayment,
  registerCandidate,
} from '../lib/governanceService';
import { generateUniversalId } from '../lib/universalId';
import {
  BallotOption,
  Candidate,
  CivicEntity,
  DEPARTMENTS,
  DepartmentName,
  EntityMembership,
  ForceMember,
  GovernanceLevel,
  GuideStep,
  Jurisdiction,
  LEVEL_SPECS,
  LevelSubTab,
  PaymentRecord,
  Proposal,
  ProposalKind,
  UserProfile,
  VoteRecord,
} from '../types/governance';
import { CourtTerritoryPicker } from './CourtTerritoryPicker';
import { ProposalCard } from './ProposalCard';
import { LinkifiedText, StepGuideBuilder, StepGuideViewer } from './StepGuide';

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
  onEnterEntity: (entity: CivicEntity) => void;
  onOpenCreateEntity: () => void;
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
  { id: 'members', label: 'Members' },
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
  onEnterEntity,
  onOpenCreateEntity,
  onSignIn,
}: LevelGovernanceViewProps) {
  const spec = LEVEL_SPECS[level];
  const currentYear = new Date().getFullYear();

  const [forceFundAmount, setForceFundAmount] = useState('50');
  const [forceBusy, setForceBusy] = useState(false);
  const [aliradaBusy, setAliradaBusy] = useState(false);
  const [aliradaError, setAliradaError] = useState<string | null>(null);
  const [candManifesto, setCandManifesto] = useState('');
  const [candSteps, setCandSteps] = useState<GuideStep[]>([{ title: 'Platform Commitment', text: '' }]);
  const [paidCandidatePayment, setPaidCandidatePayment] = useState<PaymentRecord | null>(null);

  // Quick composer state for the current tab
  const [composerOpen, setComposerOpen] = useState(false);
  const [compKind, setCompKind] = useState<ProposalKind>('majority_law');
  const [compDept, setCompDept] = useState<DepartmentName>('Govern');
  const [compTitle, setCompTitle] = useState('');
  const [compSummary, setCompSummary] = useState('');
  const [compSteps, setCompSteps] = useState<GuideStep[]>([{ title: 'Step 1', text: '' }]);
  const [compOptions, setCompOptions] = useState<BallotOption[]>([]);
  const [newOpt, setNewOpt] = useState('');
  const [taggedUids, setTaggedUids] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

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

  // Force Members & Treasury
  const levelForceMembers = forceMembers.filter((f) => f.level === level && f.scopeId === scopeId);
  const myForceMember = currentUser ? levelForceMembers.find((f) => f.uid === currentUser.uid) : undefined;
  const totalForceUsd = levelForceMembers.reduce((sum, f) => sum + (f.totalFundedUsd || 0), 0);

  // Proposals filtered for this level & scope
  const scopedProposals = proposals.filter(
    (p) => p.level === level && (level === 'global' || p.scopeId === scopeId)
  );
  // Global majority laws also cascade downward to National, City, District, Family
  const cascadedGlobalLaws =
    level !== 'global'
      ? proposals.filter((p) => p.level === 'global' && p.kind === 'majority_law')
      : [];

  const openComposerFor = (kind: ProposalKind) => {
    setCompKind(kind);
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
      await createProposal({
        kind: compKind,
        level,
        scopeId,
        scopeName,
        department: compKind === 'department_discussion' ? compDept : undefined,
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

  const handlePayCandidacyAlirada = async () => {
    if (!currentUser || aliradaBusy) return;
    setAliradaBusy(true);
    setAliradaError(null);
    try {
      const { receipt, externalOrderId } = await payCandidacyViaAlirada(
        `Alselm ${spec.shortLabel} Leader Candidacy (${scopeName})`
      );
      const pts = Number(receipt.points_amount) || ALIRADA_CANDIDACY_CONFIG.pointsAmount;
      const payment = await recordAliradaPayment({
        purpose: 'candidacy_fee',
        level,
        scopeId,
        pointsAmount: pts,
        refCode: receipt.ref_code || ALIRADA_CANDIDACY_CONFIG.refCode,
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
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
            {heading}
          </h3>
          {currentUser ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openComposerFor(primaryKind)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {primaryLabel}
              </button>
              {secondaryLabel && secondaryKind && (
                <button
                  type="button"
                  onClick={() => openComposerFor(secondaryKind)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-400 font-semibold text-xs hover:bg-amber-500/10 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {secondaryLabel}
                </button>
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
                onReportDisagreement={
                  p.kind === 'command' || p.kind === 'force_command'
                    ? (orig) => {
                        setCompKind(orig.kind === 'force_command' ? 'force_report' : 'report');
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
                <dd className="text-stone-900 dark:text-stone-100 font-semibold flex flex-wrap items-center gap-2">
                  <span>
                    {currentLeaderCandidate?.displayName || 'Open Seat (60 pts Alirada Candidacy)'}
                  </span>
                  {isElectedLeader && activeJurisdiction && (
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
                  <ProposalCard key={p.id} proposal={p} votes={votes} currentUser={currentUser} />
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
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  {activeJurisdiction.courtPinned
                    ? `Court coordinates: ${(activeJurisdiction.courtLat ?? activeJurisdiction.lat).toFixed(4)}, ${(activeJurisdiction.courtLng ?? activeJurisdiction.lng).toFixed(4)}. Only the elected Leader of ${activeJurisdiction.name} can move this pin inside its territory.`
                    : currentLeaderCandidate
                    ? `${currentLeaderCandidate.displayName} is the elected Leader of ${activeJurisdiction.name} and may pin the Court inside this territory.`
                    : `Elect a Leader for ${activeJurisdiction.name} first. Only the elected Leader can pin its Court inside ${activeJurisdiction.name}'s territory.`}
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
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                <Shield className="w-4 h-4" />
                <span>{spec.shortLabel} Force Treasury & Roster</span>
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-300">
                {spec.forceComposition}
              </p>
              <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {levelForceMembers.length} Force Members · Treasury: ${totalForceUsd.toFixed(2)} USD
              </div>
            </div>

            {currentUser ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!myForceMember && (
                  <button
                    type="button"
                    disabled={forceBusy}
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
                    className="px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] font-semibold text-xs hover:bg-[#D4AF37]/10 cursor-pointer disabled:opacity-50"
                  >
                    Join Force
                  </button>
                )}
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={forceFundAmount}
                    onChange={(e) => setForceFundAmount(e.target.value)}
                    aria-label="Force contribution amount"
                    className="w-24 px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="button"
                    disabled={forceBusy}
                    onClick={async () => {
                      const amt = Number(forceFundAmount);
                      if (!Number.isFinite(amt) || amt < 1) return;
                      setForceBusy(true);
                      try {
                        await joinOrFundForce({
                          level,
                          scopeId,
                          user: currentUser,
                          additionalUsd: amt,
                          existingMember: myForceMember,
                        });
                      } finally {
                        setForceBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    {forceBusy ? 'Saving...' : 'Fund Force ($)'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
              >
                Sign in to Join / Fund Force
              </button>
            )}
          </div>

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
                <h3 className="font-cinzel text-xl font-semibold text-stone-900 dark:text-stone-100">
                  {currentLeaderCandidate
                    ? `Current Leader: ${currentLeaderCandidate.displayName}`
                    : `Elect ${scopeName} Leader`}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {spec.leaderElectorate}
                </p>
              </div>

              {currentUser && !paidCandidatePayment && (
                <button
                  type="button"
                  id="alirada-pay-btn-c2p-2lzu-7726"
                  disabled={aliradaBusy}
                  onClick={handlePayCandidacyAlirada}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-bold text-xs disabled:opacity-60 shrink-0 cursor-pointer"
                >
                  <Coins className="w-4 h-4" />
                  {aliradaBusy ? 'Opening Alirada...' : 'Pay 60 pts via Alirada'}
                </button>
              )}
            </div>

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
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border bg-white dark:bg-[#131720] p-5 space-y-3 ${
                      isSelected ? 'border-[#D4AF37]' : 'border-stone-200 dark:border-stone-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="font-cinzel font-semibold text-base text-stone-900 dark:text-stone-100">
                          {c.displayName}
                        </h4>
                        <div className="text-xs text-stone-500 dark:text-stone-400 font-mono">
                          Paid {c.amountUsd || 60} pts via Alirada ({c.paidYear})
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                        {count} {count === 1 ? 'vote' : 'votes'}
                      </span>
                    </div>
                    <p className="text-sm text-stone-600 dark:text-stone-300 break-words">
                      <LinkifiedText text={c.manifesto} />
                    </p>
                    <StepGuideViewer steps={c.steps} />
                    <button
                      type="button"
                      disabled={!voteEligibility.eligible || busy}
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

      {activeTab === 'departments' && (
        <div className="space-y-6">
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
          </div>

          {renderProposalsSection(
            ['department_discussion'],
            `${spec.shortLabel} Department Discussions & Policy Ballots`,
            'Propose Policy Option to Ballot',
            'department_discussion'
          )}
        </div>
      )}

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

      {activeTab === 'members' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              <Users className="w-4 h-4" />
              <span>{spec.shortLabel} Members — {scopeName}</span>
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              {spec.membersComposition}
            </p>
          </div>

          {levelMembers.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
              No citizens have assigned themselves to {scopeName} yet. Update your Profile to join this jurisdiction.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {levelMembers.map((m) => (
                <div
                  key={m.uid}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 flex items-center gap-3"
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
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {m.displayName}
                    </div>
                    <div className="text-[11px] font-mono text-[#9A740B] dark:text-[#D4AF37] truncate">
                      {m.universalId || generateUniversalId(m.uid)}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                      {[m.countryName, m.cityName, m.districtName, m.familyName]
                        .filter(Boolean)
                        .join(' · ') || 'Global Citizen'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
}

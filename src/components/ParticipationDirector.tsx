import { useState } from 'react';
import { Compass, Plus, Send, Trash2, Users } from 'lucide-react';
import {
  createProposal,
  getMembersForLevel,
  isMemberOfGovernanceGroup,
} from '../lib/governanceService';
import {
  BallotOption,
  CivicEntity,
  CommandType,
  DEPARTMENTS,
  DepartmentName,
  EntityMembership,
  GovernanceLevel,
  GuideStep,
  Jurisdiction,
  LEVEL_ORDER,
  LEVEL_SPECS,
  Proposal,
  ProposalKind,
  ReportTarget,
  UserProfile,
} from '../types/governance';
import { StepGuideBuilder } from './StepGuide';

interface ParticipationDirectorProps {
  currentUser: UserProfile | null;
  allUsers: UserProfile[];
  jurisdictions: Jurisdiction[];
  entities: CivicEntity[];
  entityMembers: EntityMembership[];
  blockedGroupIds?: Set<string>;
  isUserRestricted?: boolean;
  initialKind?: ProposalKind;
  initialLevel?: GovernanceLevel;
  initialScopeId?: string;
  initialEntityId?: string;
  onSubmitted?: (proposal: Proposal) => void;
  onSignIn: () => void;
}

const PARTICIPATION_CHOICES: Array<{
  kind: ProposalKind;
  label: string;
  actionName: string;
  description: string;
}> = [
  {
    kind: 'majority_law',
    label: 'Majority Law Petition & Decision',
    actionName: 'Petition New Law',
    description: 'Propose a binding majority law counted across the sub-units of your selected level.',
  },
  {
    kind: 'sovereign_law',
    label: 'Sovereign Law Petition',
    actionName: 'Petition Local Sovereign Law',
    description: 'Propose a sovereign law within a unit alongside binding majority laws.',
  },
  {
    kind: 'court_case',
    label: 'Court Case Filing & Discussion',
    actionName: 'File a Court Case',
    description: 'File a dispute before the level Court, tag level members to notify & respond, and settle by majority.',
  },
  {
    kind: 'command',
    label: 'Command Proposal',
    actionName: 'Propose Command',
    description: 'Issue a command to the subordinate level requiring their approval.',
  },
  {
    kind: 'report',
    label: 'Disagreement Report',
    actionName: 'Report Disagreement',
    description: 'Report a disagreement upward to the superior Leader or Court.',
  },
  {
    kind: 'force_command',
    label: 'Force Command',
    actionName: 'Issue Force Command',
    description: 'Direct the level Force to enforce a Court ruling.',
  },
  {
    kind: 'force_report',
    label: 'Force Report',
    actionName: 'Submit Force Report',
    description: 'Report Force enforcement status or disagreement to the level Leader/Court.',
  },
  {
    kind: 'department_discussion',
    label: 'Department Discussion & Policy Ballot',
    actionName: 'Propose Policy Option to Ballot',
    description: 'Elected Entity Leaders under the Level Leader propose policy options for 1 changeable vote.',
  },
  {
    kind: 'entity_discussion',
    label: 'Entity Discussion & Policy Ballot',
    actionName: 'Propose Entity Policy Ballot',
    description: 'Approved & invited entity members collaborate with step-by-step guides and ballot options.',
  },
  {
    kind: 'group_advice',
    label: 'Advise Any Other Group (Good Advice Book)',
    actionName: 'Give Advice to Group',
    description: 'Anybody can advise another jurisdiction or entity. Target group members vote on your advice; majority-agreed advice enters their Good Advice Book.',
  },
];

export function ParticipationDirector({
  currentUser,
  allUsers,
  jurisdictions,
  entities,
  entityMembers,
  blockedGroupIds,
  isUserRestricted = false,
  initialKind = 'majority_law',
  initialLevel = 'global',
  initialScopeId,
  initialEntityId,
  onSubmitted,
  onSignIn,
}: ParticipationDirectorProps) {
  const [kind, setKind] = useState<ProposalKind>(initialKind);
  const [level, setLevel] = useState<GovernanceLevel>(initialLevel);
  const [scopeId, setScopeId] = useState<string>(initialScopeId || 'global');
  const [department, setDepartment] = useState<DepartmentName>('Govern');
  const [entityId, setEntityId] = useState<string>(initialEntityId || '');
  const [commandType, setCommandType] = useState<CommandType>('group_leader');
  const [reportTarget, setReportTarget] = useState<ReportTarget>('leader');
  const [adviceEntityId, setAdviceEntityId] = useState<string>('');

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [steps, setSteps] = useState<GuideStep[]>([
    { title: 'Overview & Rationale', text: '', videoUrl: '', imageUrl: '', linkUrl: '', linkLabel: '' },
  ]);
  const [ballotOptions, setBallotOptions] = useState<BallotOption[]>([]);
  const [newOptionText, setNewOptionText] = useState('');
  const [taggedUids, setTaggedUids] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!currentUser) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center space-y-4">
        <h2 className="font-cinzel text-2xl font-semibold text-stone-900 dark:text-stone-100">
          Member Participation Director
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-300">
          Sign in with Google to petition laws, file court cases, propose commands, submit reports, or open department and entity policy ballots.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-5 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-sm cursor-pointer"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const scopesForLevel =
    level === 'global'
      ? [{ id: 'global', name: 'Global Commons' }]
      : jurisdictions
          .filter((j) => j.level === level)
          .map((j) => ({ id: j.id, name: j.name }));

  const resolvedScope = scopesForLevel.find((s) => s.id === scopeId) || scopesForLevel[0] || { id: 'global', name: 'Global Commons' };

  const entitiesForScope = entities.filter(
    (e) => e.level === level && (level === 'global' || e.scopeId === resolvedScope.id)
  );
  const resolvedEntity = entitiesForScope.find((e) => e.id === entityId) || entitiesForScope[0];

  // Strictly pull members belonging ONLY to the selected level & jurisdiction (or selected entity)
  const levelMembers = getMembersForLevel(
    level,
    resolvedScope.id,
    allUsers,
    kind === 'entity_discussion' ? entityMembers : undefined,
    kind === 'entity_discussion' ? resolvedEntity?.id : undefined
  );

  const selectedChoice = PARTICIPATION_CHOICES.find((c) => c.kind === kind)!;

  const handleSelectTagUser = (uid: string) => {
    if (!uid || taggedUids.includes(uid)) return;
    if (taggedUids.length >= 20) return;
    setTaggedUids([...taggedUids, uid]);
  };

  const handleAddBallotOption = () => {
    if (!newOptionText.trim() || ballotOptions.length >= 8) return;
    setBallotOptions([
      ...ballotOptions,
      { id: `opt_${Date.now().toString(36)}_${ballotOptions.length}`, label: newOptionText.trim() },
    ]);
    setNewOptionText('');
  };

  const targetAdviceEntity =
    kind === 'group_advice' && adviceEntityId
      ? entitiesForScope.find((e) => e.id === adviceEntityId)
      : undefined;

  const isHigherCourtCmd =
    (kind === 'command' || kind === 'force_command') && commandType === 'higher_court';

  const isMemberOfTarget = isMemberOfGovernanceGroup({
    user: currentUser,
    level,
    scopeId: resolvedScope.id,
    entity: kind === 'entity_discussion' ? resolvedEntity : undefined,
    entityMembers,
  });

  const nonMemberWriteBlocked =
    kind !== 'group_advice' && !isHigherCourtCmd && !isMemberOfTarget;

  const selectedTargetBlocked = Boolean(
    blockedGroupIds?.has(resolvedScope.id) ||
      (kind === 'entity_discussion' && resolvedEntity && blockedGroupIds?.has(resolvedEntity.id)) ||
      (targetAdviceEntity && blockedGroupIds?.has(targetAdviceEntity.id))
  );
  const writesDisabled = isUserRestricted || selectedTargetBlocked || nonMemberWriteBlocked;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !summary.trim() || submitting || writesDisabled) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const taggedUsers = levelMembers.filter((m) => taggedUids.includes(m.uid));
      const created = await createProposal({
        kind,
        level,
        scopeId: resolvedScope.id,
        scopeName: targetAdviceEntity ? targetAdviceEntity.name : resolvedScope.name,
        department:
          kind === 'department_discussion'
            ? department
            : targetAdviceEntity?.department || resolvedEntity?.department,
        entityId:
          kind === 'entity_discussion'
            ? resolvedEntity?.id
            : targetAdviceEntity?.id,
        commandType:
          kind === 'command' || kind === 'force_command' ? commandType : undefined,
        reportTarget:
          kind === 'report' || kind === 'force_report' ? reportTarget : undefined,
        title,
        summary,
        steps,
        ballotOptions,
        taggedUsers,
        author: currentUser,
      });
      setTitle('');
      setSummary('');
      setSteps([{ title: 'Overview & Rationale', text: '' }]);
      setBallotOptions([]);
      setTaggedUids([]);
      setFeedback(`Published "${created.title}" to ${created.scopeName}.`);
      if (onSubmitted) onSubmitted(created);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-xs font-medium text-[#9A740B] dark:text-[#D4AF37]">
          <Compass className="w-4 h-4" />
          <span>Unified Participation Workflow</span>
        </div>
        <h2 className="font-cinzel text-2xl font-semibold text-stone-900 dark:text-stone-100">
          Member Participation Director
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Select what you want to initiate, choose the governance level, tag members strictly from that level to notify them, and build a step-by-step guide.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Participation Type */}
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            1. Select Participation Action
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {PARTICIPATION_CHOICES.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => {
                  setKind(item.kind);
                  setTaggedUids([]);
                }}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  kind === item.kind
                    ? 'border-[#D4AF37] bg-[#D4AF37]/12 text-stone-900 dark:text-[#F4E7C1]'
                    : 'border-stone-200 dark:border-stone-800 hover:border-[#D4AF37]/50 text-stone-700 dark:text-stone-300'
                }`}
              >
                <div className="text-xs font-semibold">{item.actionName}</div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-2">
                  {item.label}
                </div>
              </button>
            ))}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {selectedChoice.description}
          </p>
        </div>

        {/* Step 2: Level Selection */}
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            2. Select Governance Level & Jurisdiction
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Level
              </label>
              <select
                value={level}
                onChange={(e) => {
                  const nextLvl = e.target.value as GovernanceLevel;
                  setLevel(nextLvl);
                  setTaggedUids([]);
                  if (nextLvl === 'global') setScopeId('global');
                  else if (nextLvl === 'national') setScopeId(currentUser.countryId || '');
                  else if (nextLvl === 'city') setScopeId(currentUser.cityId || '');
                  else if (nextLvl === 'district') setScopeId(currentUser.districtId || '');
                  else setScopeId(currentUser.familyId || '');
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {LEVEL_ORDER.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {LEVEL_SPECS[lvl].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Jurisdiction
              </label>
              <select
                value={resolvedScope.id}
                onChange={(e) => {
                  setScopeId(e.target.value);
                  setTaggedUids([]);
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {scopesForLevel.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {kind === 'department_discussion' && (
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Department
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value as DepartmentName)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d} Department
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kind === 'entity_discussion' && (
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Entity
                </label>
                <select
                  value={resolvedEntity?.id || ''}
                  onChange={(e) => {
                    setEntityId(e.target.value);
                    setTaggedUids([]);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  {entitiesForScope.length === 0 ? (
                    <option value="">No entities in this jurisdiction yet</option>
                  ) : (
                    entitiesForScope.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.name} ({ent.department})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {kind === 'group_advice' && (
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Optional Specific Entity in Jurisdiction
                </label>
                <select
                  value={adviceEntityId}
                  onChange={(e) => setAdviceEntityId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="">Jurisdiction as a Whole ({resolvedScope.name})</option>
                  {entitiesForScope.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      Entity: {ent.name} ({ent.department})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(kind === 'command' || kind === 'force_command') && (
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Command Type
                </label>
                <select
                  value={commandType}
                  onChange={(e) => setCommandType(e.target.value as CommandType)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="group_leader">Elected Group Leader Command</option>
                  <option value="higher_court">Higher-Level Court Command (e.g. Global/National Court → Lower Level)</option>
                </select>
              </div>
            )}

            {(kind === 'report' || kind === 'force_report') && (
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Report Escalation Target
                </label>
                <select
                  value={reportTarget}
                  onChange={(e) => setReportTarget(e.target.value as ReportTarget)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="leader">Report to Elected Group Leader</option>
                  <option value="higher_court">Escalate to Higher-Level Group Court</option>
                </select>
              </div>
            )}
          </div>
          {nonMemberWriteBlocked && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
              You are not a member of {resolvedScope.name}. You can view other groups&apos; discussions and commands, or switch to &ldquo;Give Advice to Group&rdquo; to advise them—only members can enter their group&apos;s discussions or post motions.
            </div>
          )}
        </div>

        {/* Step 3: Content, Level-Scoped Tagging, Ballot & Step-by-Step Guide */}
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            3. Details, Level Member Tagging & Step-by-Step Guide
          </h3>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`Enter ${selectedChoice.actionName.toLowerCase()} title...`}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
              Summary / Motion
            </label>
            <textarea
              rows={3}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Explain the petition, case, command, report, or policy motion..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>

          {/* Dropdown Selection strictly from that level's members */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400">
              <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>
                Tag & Notify Members from {LEVEL_SPECS[level].shortLabel} ({resolvedScope.name})
              </span>
            </label>
            <select
              value=""
              onChange={(e) => handleSelectTagUser(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            >
              <option value="">
                {levelMembers.length === 0
                  ? `No registered members in ${resolvedScope.name} yet`
                  : `Select ${LEVEL_SPECS[level].shortLabel} member to notify...`}
              </option>
              {levelMembers
                .filter((m) => !taggedUids.includes(m.uid))
                .map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.countryName || 'Global'})
                  </option>
                ))}
            </select>

            {taggedUids.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {taggedUids.map((uid) => {
                  const member = levelMembers.find((m) => m.uid === uid);
                  if (!member) return null;
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => setTaggedUids(taggedUids.filter((id) => id !== uid))}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-xs text-stone-800 dark:text-stone-200 cursor-pointer"
                    >
                      <span>{member.displayName}</span>
                      <Trash2 className="w-3 h-3 text-stone-500" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Policy Ballot Options */}
          {(kind === 'department_discussion' || kind === 'entity_discussion' || ballotOptions.length > 0) && (
            <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Policy Ballot Options (1 Changeable Vote)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newOptionText}
                  onChange={(e) => setNewOptionText(e.target.value)}
                  placeholder="Add policy option to ballot..."
                  className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                />
                <button
                  type="button"
                  onClick={handleAddBallotOption}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Option
                </button>
              </div>
              {ballotOptions.map((opt, idx) => (
                <div key={opt.id} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-stone-800 text-xs">
                  <span>{idx + 1}. {opt.label}</span>
                  <button
                    type="button"
                    onClick={() => setBallotOptions(ballotOptions.filter((o) => o.id !== opt.id))}
                    className="text-stone-400 hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-stone-200 dark:border-stone-800">
            <StepGuideBuilder steps={steps} onChange={setSteps} />
          </div>

          {selectedTargetBlocked && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
              The selected group or entity is currently blocked by the Admin Panel. New submissions here are paused until unblocked.
            </div>
          )}

          {feedback && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {feedback}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || writesDisabled}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Publishing...' : `Publish ${selectedChoice.actionName}`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

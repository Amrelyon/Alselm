import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  MapPin,
  Plus,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  castChangeableVote,
  createProposal,
  getMembersForLevel,
  inviteUserToEntity,
  registerCandidate,
  requestJoinEntity,
  syncEntityWinner,
  updateEntityMembershipStatus,
} from '../lib/governanceService';
import {
  BallotOption,
  Candidate,
  CivicEntity,
  EntityMembership,
  GuideStep,
  LEVEL_SPECS,
  Proposal,
  UserProfile,
  VoteRecord,
} from '../types/governance';
import { ProposalCard } from './ProposalCard';
import { LinkifiedText, StepGuideBuilder, StepGuideViewer } from './StepGuide';
import { UserBadge } from './UserProfileContext';

interface EntityWorkspaceProps {
  entity: CivicEntity;
  currentUser: UserProfile | null;
  allUsers: UserProfile[];
  entityMembers: EntityMembership[];
  candidates: Candidate[];
  votes: VoteRecord[];
  proposals: Proposal[];
  onBack: () => void;
  onSignIn: () => void;
  isBlockedGroup?: boolean;
}

export function EntityWorkspace({
  entity,
  currentUser,
  allUsers,
  entityMembers,
  candidates,
  votes,
  proposals,
  onBack,
  onSignIn,
  isBlockedGroup = false,
}: EntityWorkspaceProps) {
  const [inviteUid, setInviteUid] = useState('');
  const [threadTitle, setThreadTitle] = useState('');
  const [threadSummary, setThreadSummary] = useState('');
  const [threadSteps, setThreadSteps] = useState<GuideStep[]>([{ title: 'Step 1', text: '' }]);
  const [ballotOptions, setBallotOptions] = useState<BallotOption[]>([]);
  const [newOption, setNewOption] = useState('');
  const [taggedUids, setTaggedUids] = useState<string[]>([]);
  const [manifesto, setManifesto] = useState('');
  const [candSteps, setCandSteps] = useState<GuideStep[]>([{ title: 'Entity Leadership Plan', text: '' }]);
  const [busy, setBusy] = useState(false);

  const membersOfThisEntity = entityMembers.filter((m) => m.entityId === entity.id);
  const approvedMembers = membersOfThisEntity.filter((m) => m.status === 'approved');
  const pendingRequests = membersOfThisEntity.filter((m) => m.status === 'pending');

  const myMembership = currentUser
    ? membersOfThisEntity.find((m) => m.uid === currentUser.uid)
    : undefined;

  const isApprovedMember = myMembership?.status === 'approved' || currentUser?.uid === entity.createdBy;
  const isInvited = myMembership?.status === 'invited';
  const canManageRequests = currentUser?.uid === entity.createdBy || currentUser?.uid === entity.leaderUid;

  // Candidates for Entity Leader
  const entityCandidates = candidates.filter(
    (c) => c.targetType === 'entity_leader' && c.entityId === entity.id
  );
  const electionTargetKey = `elec_entity_${entity.id}`;
  const electionVotes = votes.filter((v) => v.targetKey === electionTargetKey);
  const myElectionVote = currentUser ? electionVotes.find((v) => v.uid === currentUser.uid) : undefined;

  // Determine elected leader from changeable votes
  let computedLeaderUid = entity.leaderUid || entity.createdBy;
  if (entityCandidates.length > 0 && electionVotes.length > 0) {
    let bestCount = -1;
    for (const c of entityCandidates) {
      const count = electionVotes.filter((v) => v.choice === c.uid).length;
      if (count > bestCount) {
        bestCount = count;
        computedLeaderUid = c.uid;
      }
    }
  }
  const electedLeaderUser =
    allUsers.find((u) => u.uid === computedLeaderUid) ||
    approvedMembers.find((m) => m.uid === computedLeaderUid);

  // Scoped level members eligible to be invited
  const levelMembers = getMembersForLevel(entity.level, entity.scopeId, allUsers);
  const invitableUsers = levelMembers.filter(
    (u) => !membersOfThisEntity.some((m) => m.uid === u.uid)
  );

  // Entity discussions
  const discussions = proposals.filter(
    (p) => p.kind === 'entity_discussion' && p.entityId === entity.id
  );

  const handleVoteEntityLeader = async (candidateUid: string) => {
    if (!currentUser || !isApprovedMember || busy) return;
    setBusy(true);
    try {
      await castChangeableVote({
        targetType: 'election',
        targetKey: electionTargetKey,
        level: entity.level,
        scopeId: entity.scopeId,
        choice: candidateUid,
        user: currentUser,
      });
      await syncEntityWinner(entity, candidateUid);
    } finally {
      setBusy(false);
    }
  };

  const handleRunEntityLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isApprovedMember || !manifesto.trim() || busy) return;
    setBusy(true);
    try {
      await registerCandidate({
        targetType: 'entity_leader',
        level: entity.level,
        scopeId: entity.scopeId,
        entityId: entity.id,
        user: currentUser,
        manifesto,
        steps: candSteps,
        amountUsd: 0,
      });
      setManifesto('');
    } finally {
      setBusy(false);
    }
  };

  const handlePostEntityDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || (!isApprovedMember && !isInvited) || !threadTitle.trim() || !threadSummary.trim() || busy) return;
    setBusy(true);
    try {
      const taggedUsers = approvedMembers
        .map((m) => allUsers.find((u) => u.uid === m.uid))
        .filter((u): u is UserProfile => Boolean(u && taggedUids.includes(u.uid)));

      await createProposal({
        kind: 'entity_discussion',
        level: entity.level,
        scopeId: entity.scopeId,
        scopeName: entity.scopeName,
        department: entity.department,
        entityId: entity.id,
        title: threadTitle,
        summary: threadSummary,
        steps: threadSteps,
        ballotOptions,
        taggedUsers,
        author: currentUser,
      });
      setThreadTitle('');
      setThreadSummary('');
      setThreadSteps([{ title: 'Step 1', text: '' }]);
      setBallotOptions([]);
      setTaggedUids([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* Entity Header */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span className="font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                {LEVEL_SPECS[entity.level].label} · {entity.department} Department
              </span>
              <span aria-hidden="true">·</span>
              <span>{entity.scopeName}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <MapPin className="w-3.5 h-3.5" />
                {entity.lat.toFixed(4)}, {entity.lng.toFixed(4)}
              </span>
            </div>
            <h2 className="font-cinzel text-2xl font-bold text-stone-900 dark:text-stone-100">
              {entity.name}
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-300 max-w-2xl break-words">
              <LinkifiedText text={entity.description} />
            </p>
          </div>

          <div className="space-y-2 text-right">
            <div className="text-xs text-stone-500 dark:text-stone-400">Elected Entity Leader (Department Seat)</div>
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              <Crown className="w-4 h-4 shrink-0" />
              {computedLeaderUid && electedLeaderUser ? (
                <UserBadge
                  uid={computedLeaderUid}
                  displayName={electedLeaderUser.displayName}
                  photoURL={electedLeaderUser.photoURL}
                  size="xs"
                />
              ) : (
                <span>Creator / Pending Election</span>
              )}
            </div>
          </div>
        </div>

        {isBlockedGroup && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
            This entity has been blocked by Platform Administration. New posts, joins, and votes are paused.
          </div>
        )}

        {/* Join / Invite Bar */}
        <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
            <Users className="w-4 h-4 text-[#D4AF37]" />
            <span>{approvedMembers.length} Approved Members</span>
            {pendingRequests.length > 0 && <span>· {pendingRequests.length} Pending Requests</span>}
          </div>

          {!currentUser ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              Sign in with Google to Join
            </button>
          ) : isApprovedMember ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <UserCheck className="w-4 h-4" /> Approved Entity Member
            </span>
          ) : isInvited && myMembership ? (
            <button
              type="button"
              onClick={() => updateEntityMembershipStatus(myMembership, 'approved')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              <Check className="w-4 h-4" /> Accept Invitation
            </button>
          ) : myMembership?.status === 'pending' ? (
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
              Membership Request Pending Approval
            </span>
          ) : (
            <button
              type="button"
              onClick={() => requestJoinEntity(entity.id, currentUser)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              <UserPlus className="w-4 h-4" /> Request to Join Entity
            </button>
          )}
        </div>

        {/* Approved Members Roster (Clickable Citizen Profiles) */}
        {approvedMembers.length > 0 && (
          <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Entity Members (Click Avatar or Name for Profile)
            </div>
            <div className="flex flex-wrap gap-2">
              {approvedMembers.map((m) => (
                <div
                  key={m.id}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12]"
                >
                  <UserBadge
                    uid={m.uid}
                    displayName={m.displayName}
                    photoURL={m.photoURL}
                    size="xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Invite & Pending Approvals */}
        {canManageRequests && (
          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Invite Level Member to Entity
              </div>
              <div className="flex gap-2">
                <select
                  value={inviteUid}
                  onChange={(e) => setInviteUid(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="">Select member from {entity.scopeName}...</option>
                  {invitableUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!inviteUid || !currentUser || isBlockedGroup}
                  onClick={async () => {
                    const target = invitableUsers.find((u) => u.uid === inviteUid);
                    if (!target || !currentUser) return;
                    await inviteUserToEntity({ entity, targetUser: target, inviter: currentUser });
                    setInviteUid('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs disabled:opacity-50 cursor-pointer"
                >
                  Invite
                </button>
              </div>
            </div>

            {pendingRequests.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Pending Join Requests
                </div>
                <div className="space-y-1.5">
                  {pendingRequests.map((req) => (
                    <div key={req.id} className="flex items-center justify-between text-xs bg-stone-50 dark:bg-[#0B0D12] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800">
                      <UserBadge
                        uid={req.uid}
                        displayName={req.displayName}
                        photoURL={req.photoURL}
                        size="xs"
                      />
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateEntityMembershipStatus(req, 'approved')}
                          className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => updateEntityMembershipStatus(req, 'rejected')}
                          className="text-red-500 font-semibold hover:underline cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Entity Leader Election (Only entity members can vote, 1 changeable vote) */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
              Entity Leader Election
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Only approved members of {entity.name} can cast 1 changeable vote. The elected Entity Leader represents this entity in the {entity.department} Department.
            </p>
          </div>
        </div>

        {entityCandidates.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No Entity Leader candidates have filed yet. Approved members can run below.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {entityCandidates.map((cand) => {
              const count = electionVotes.filter((v) => v.choice === cand.uid).length;
              const isSelected = myElectionVote?.choice === cand.uid;
              return (
                <div
                  key={cand.id}
                  className={`rounded-lg border p-4 space-y-3 ${
                    isSelected
                      ? 'border-[#D4AF37] bg-[#D4AF37]/8'
                      : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <UserBadge
                      uid={cand.uid}
                      displayName={cand.displayName}
                      photoURL={cand.photoURL}
                      size="sm"
                    />
                    <span className="font-mono text-xs tabular-nums text-[#9A740B] dark:text-[#D4AF37] shrink-0">
                      {count} {count === 1 ? 'vote' : 'votes'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-300 break-words">
                    <LinkifiedText text={cand.manifesto} />
                  </p>
                  <StepGuideViewer steps={cand.steps} />
                  <button
                    type="button"
                    disabled={!isApprovedMember || busy}
                    onClick={() => handleVoteEntityLeader(cand.uid)}
                    className={`w-full py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                      isSelected
                        ? 'bg-[#D4AF37] text-stone-950'
                        : 'border border-[#D4AF37]/50 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15'
                    }`}
                  >
                    {isSelected
                      ? 'Selected (1 Changeable Vote)'
                      : isApprovedMember
                      ? 'Vote / Switch Vote'
                      : 'Approved Members Only'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {isApprovedMember && currentUser && (
          <form onSubmit={handleRunEntityLeader} className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <h4 className="text-xs font-semibold text-stone-700 dark:text-stone-300">
              Nominate Yourself for Entity Leader
            </h4>
            <textarea
              rows={2}
              required
              value={manifesto}
              onChange={(e) => setManifesto(e.target.value)}
              placeholder="Share your leadership platform for this entity..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
            />
            <StepGuideBuilder steps={candSteps} onChange={setCandSteps} maxSteps={5} />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
            >
              Enter Entity Leader Ballot
            </button>
          </form>
        )}
      </div>

      {/* Entity Discussion Thread & Policy Ballot */}
      <div className="space-y-4">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-4">
          <div>
            <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
              Entity Discussion Thread & Policy Ballot
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Open to approved and invited members of {entity.name}. Include step-by-step guides (text, video, image, links), propose policy options to ballot, and reply in collapsible comment threads.
            </p>
          </div>

          {isApprovedMember || isInvited ? (
            <form onSubmit={handlePostEntityDiscussion} className="space-y-3">
              <input
                type="text"
                required
                value={threadTitle}
                onChange={(e) => setThreadTitle(e.target.value)}
                placeholder="Discussion or policy proposal title..."
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              />
              <textarea
                rows={2}
                required
                value={threadSummary}
                onChange={(e) => setThreadSummary(e.target.value)}
                placeholder="Describe the policy or discussion topic..."
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              />

              {/* Tag entity members */}
              <div className="space-y-1.5">
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value && !taggedUids.includes(e.target.value)) {
                      setTaggedUids([...taggedUids, e.target.value]);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                >
                  <option value="">Tag an entity member to notify...</option>
                  {approvedMembers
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
                      const mem = approvedMembers.find((m) => m.uid === uid);
                      return (
                        <button
                          key={uid}
                          type="button"
                          onClick={() => setTaggedUids(taggedUids.filter((id) => id !== uid))}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded border border-[#D4AF37]/40 text-stone-700 dark:text-stone-300"
                        >
                          {mem?.displayName}
                          <Trash2 className="w-3 h-3" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Ballot Options */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newOption}
                    onChange={(e) => setNewOption(e.target.value)}
                    placeholder="Propose policy option to ballot (optional)..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newOption.trim() || ballotOptions.length >= 8) return;
                      setBallotOptions([...ballotOptions, { id: `opt_${Date.now().toString(36)}`, label: newOption.trim() }]);
                      setNewOption('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Option
                  </button>
                </div>
                {ballotOptions.map((o, idx) => (
                  <div key={o.id} className="flex items-center justify-between text-xs px-3 py-1 rounded bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-stone-800">
                    <span>{idx + 1}. {o.label}</span>
                    <button type="button" onClick={() => setBallotOptions(ballotOptions.filter((x) => x.id !== o.id))}>
                      <Trash2 className="w-3.5 h-3.5 text-stone-400" />
                    </button>
                  </div>
                ))}
              </div>

              <StepGuideBuilder steps={threadSteps} onChange={setThreadSteps} />

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Post to Entity Thread
              </button>
            </form>
          ) : (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Request to join or accept an invitation to participate in {entity.name}&apos;s discussion thread and policy ballots.
            </p>
          )}
        </div>

        <div className="space-y-4">
          {discussions.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
              No entity discussions posted yet.
            </div>
          ) : (
            discussions.map((p) => (
              <ProposalCard key={p.id} proposal={p} votes={votes} currentUser={currentUser} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

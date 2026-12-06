import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Flag,
  Gavel,
  History,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
} from 'lucide-react';
import {
  addProposalComment,
  castChangeableVote,
  computeMajorityTally,
  editCommentWithHistory,
  editProposalWithHistory,
  fetchProposalComments,
  updateProposalStatus,
} from '../lib/governanceService';
import {
  BallotOption,
  GuideStep,
  LEVEL_SPECS,
  ParticipationHistoryEntry,
  Proposal,
  ProposalComment,
  UserProfile,
  VoteRecord,
} from '../types/governance';
import { ParticipationHistoryModal } from './ParticipationHistoryModal';
import { LinkifiedText, StepGuideBuilder, StepGuideViewer } from './StepGuide';
import { UserBadge, useUserProfileModal } from './UserProfileContext';

interface ProposalCardProps {
  proposal: Proposal;
  votes: VoteRecord[];
  currentUser: UserProfile | null;
  participationHistory?: ParticipationHistoryEntry[];
  isUserRestricted?: boolean;
  isBlockedGroup?: boolean;
  isGroupMember?: boolean;
  canIssueHigherCourtDecision?: boolean;
  onReportDisagreement?: (proposal: Proposal) => void;
  onIssueHigherCourtCommand?: (reportProposal: Proposal) => void;
}

const KIND_LABELS: Record<Proposal['kind'], string> = {
  majority_law: 'Majority Law Petition',
  sovereign_law: 'Sovereign Law Petition',
  court_case: 'Court Case',
  command: 'Level Command',
  report: 'Disagreement Report',
  force_command: 'Force Command',
  force_report: 'Force Report',
  department_discussion: 'Department Discussion & Policy',
  entity_discussion: 'Entity Discussion & Policy',
  group_advice: 'Advice to Group',
};

export function ProposalCard({
  proposal,
  votes,
  currentUser,
  participationHistory = [],
  isUserRestricted = false,
  isBlockedGroup = false,
  isGroupMember = true,
  canIssueHigherCourtDecision = false,
  onReportDisagreement,
  onIssueHigherCourtCommand,
}: ProposalCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<ProposalComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [replyingTo, setReplyingTo] = useState<ProposalComment | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [votingBusy, setVotingBusy] = useState(false);
  const { openUserProfile } = useUserProfileModal();

  // Proposal Edit state
  const [editingProposal, setEditingProposal] = useState(false);
  const [editTitle, setEditTitle] = useState(proposal.title);
  const [editSummary, setEditSummary] = useState(proposal.summary);
  const [editSteps, setEditSteps] = useState<GuideStep[]>(proposal.steps || []);
  const [editBallotOptions, setEditBallotOptions] = useState<BallotOption[]>(
    proposal.ballotOptions || []
  );
  const [newEditOption, setNewEditOption] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Comment Edit state
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState('');
  const [editCommentReason, setEditCommentReason] = useState('');
  const [editCommentBusy, setEditCommentBusy] = useState(false);
  const [editCommentError, setEditCommentError] = useState<string | null>(null);
  const [localCommentHistory, setLocalCommentHistory] = useState<ParticipationHistoryEntry[]>([]);

  // History modal target
  const [historyModal, setHistoryModal] = useState<{
    title: string;
    subtitle?: string;
    entries: ParticipationHistoryEntry[];
    currentTitle?: string;
    currentSummary?: string;
  } | null>(null);

  const proposalVotes = votes.filter((v) => v.targetKey === proposal.id);
  const myVote = currentUser ? proposalVotes.find((v) => v.uid === currentUser.uid) : undefined;
  const tally = computeMajorityTally(proposalVotes);

  const isPoster = currentUser?.uid === proposal.authorUid;
  const canParticipateWrites = !isUserRestricted && !isBlockedGroup && isGroupMember;
  const canEditOwnWrites =
    !isUserRestricted &&
    !isBlockedGroup &&
    (isGroupMember || proposal.kind === 'group_advice');
  const isInGoodAdviceBook =
    proposal.kind === 'group_advice' && tally.approve > tally.reject && tally.approve >= 1;
  const hasBallotOptions = proposal.ballotOptions && proposal.ballotOptions.length > 0;
  const canEditBallotOptions =
    proposal.kind === 'department_discussion' ||
    proposal.kind === 'entity_discussion' ||
    editBallotOptions.length > 0;

  const proposalHistory = participationHistory.filter(
    (h) => h.targetType === 'proposal' && h.targetId === proposal.id
  );
  const proposalEditCount = Math.max(proposal.editCount || 0, proposalHistory.length);

  const getCommentHistory = (commentId: string): ParticipationHistoryEntry[] => {
    const merged = new Map<string, ParticipationHistoryEntry>();
    for (const h of participationHistory) {
      if (h.targetType === 'comment' && h.targetId === commentId) {
        merged.set(h.id, h);
      }
    }
    for (const h of localCommentHistory) {
      if (h.targetType === 'comment' && h.targetId === commentId) {
        merged.set(h.id, h);
      }
    }
    return Array.from(merged.values());
  };

  useEffect(() => {
    if (!commentsOpen) return;
    setLoadingComments(true);
    fetchProposalComments(proposal.id)
      .then((list) => setComments(list))
      .catch(() => {})
      .finally(() => setLoadingComments(false));
  }, [commentsOpen, proposal.id]);

  const getVoterUnitKey = (): string => {
    if (!currentUser) return 'Member';
    if (proposal.level === 'global') return currentUser.countryName || 'Unassigned Nation';
    if (proposal.level === 'national') return currentUser.cityName || 'Unassigned City';
    if (proposal.level === 'city') return currentUser.districtName || 'Unassigned District';
    if (proposal.level === 'district') return currentUser.familyName || 'Unassigned Family';
    return currentUser.displayName;
  };

  const handleVote = async (choice: string) => {
    if (!currentUser || votingBusy) return;
    setVotingBusy(true);
    try {
      await castChangeableVote({
        targetType: hasBallotOptions ? 'ballot' : 'proposal',
        targetKey: proposal.id,
        level: proposal.level,
        scopeId: proposal.scopeId,
        unitKey: getVoterUnitKey(),
        choice,
        user: currentUser,
      });
    } finally {
      setVotingBusy(false);
    }
  };

  const handleSettle = async () => {
    const nextStatus =
      proposal.kind === 'court_case'
        ? 'settled'
        : tally.approve >= tally.reject
        ? 'approved'
        : 'rejected';
    await updateProposalStatus(proposal.id, nextStatus);
  };

  const startEditingProposal = () => {
    setEditTitle(proposal.title);
    setEditSummary(proposal.summary);
    setEditSteps(
      (proposal.steps || []).map((s) => ({
        title: s.title || '',
        text: s.text || '',
        videoUrl: s.videoUrl || '',
        imageUrl: s.imageUrl || '',
        linkUrl: s.linkUrl || '',
        linkLabel: s.linkLabel || '',
      }))
    );
    setEditBallotOptions((proposal.ballotOptions || []).map((o) => ({ ...o })));
    setNewEditOption('');
    setEditReason('');
    setEditError(null);
    setEditingProposal(true);
  };

  const handleSaveProposalEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isPoster || editBusy || !canEditOwnWrites) return;
    setEditBusy(true);
    setEditError(null);
    try {
      await editProposalWithHistory({
        proposal,
        editor: currentUser,
        title: editTitle,
        summary: editSummary,
        steps: editSteps,
        ballotOptions: editBallotOptions,
        editReason,
      });
      setEditingProposal(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save proposal edit.');
    } finally {
      setEditBusy(false);
    }
  };

  const startEditingComment = (c: ProposalComment) => {
    setEditingCommentId(c.id);
    setEditCommentText(c.text);
    setEditCommentReason('');
    setEditCommentError(null);
  };

  const handleSaveCommentEdit = async (e: React.FormEvent, comment: ProposalComment) => {
    e.preventDefault();
    if (!currentUser || currentUser.uid !== comment.authorUid || editCommentBusy || !canEditOwnWrites) {
      return;
    }
    setEditCommentBusy(true);
    setEditCommentError(null);
    try {
      const { updatedComment, historyEntry } = await editCommentWithHistory({
        proposal,
        comment,
        editor: currentUser,
        text: editCommentText,
        editReason: editCommentReason,
      });
      setComments((prev) => prev.map((item) => (item.id === comment.id ? updatedComment : item)));
      setLocalCommentHistory((prev) => [...prev, historyEntry]);
      setEditingCommentId(null);
      setEditCommentText('');
      setEditCommentReason('');
    } catch (err) {
      setEditCommentError(err instanceof Error ? err.message : 'Could not save comment edit.');
    } finally {
      setEditCommentBusy(false);
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newComment.trim() || submittingComment || !canEditOwnWrites) return;
    setSubmittingComment(true);
    try {
      const created = await addProposalComment({
        proposal,
        author: currentUser,
        text: newComment,
        parentComment: replyingTo || undefined,
      });
      setComments((prev) => [...prev, created]);
      setNewComment('');
      setReplyingTo(null);
    } finally {
      setSubmittingComment(false);
    }
  };

  const topLevelComments = comments.filter((c) => !c.parentCommentId);
  const repliesByParent: Record<string, ProposalComment[]> = {};
  for (const c of comments) {
    if (c.parentCommentId) {
      if (!repliesByParent[c.parentCommentId]) repliesByParent[c.parentCommentId] = [];
      repliesByParent[c.parentCommentId].push(c);
    }
  }

  return (
    <article className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-[#9A740B] dark:text-[#D4AF37]">
              {KIND_LABELS[proposal.kind]}
            </span>
            {(proposal.kind === 'command' || proposal.kind === 'force_command') && (
              <>
                <span aria-hidden="true">·</span>
                <span className="px-2 py-0.5 rounded border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#9A740B] dark:text-[#D4AF37] font-semibold">
                  {proposal.commandType === 'higher_court'
                    ? 'Higher-Level Court Command'
                    : 'Elected Leader Command'}
                </span>
              </>
            )}
            {(proposal.kind === 'report' || proposal.kind === 'force_report') && (
              <>
                <span aria-hidden="true">·</span>
                <span className="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold">
                  {proposal.reportTarget === 'higher_court'
                    ? 'Reported to Higher-Level Court'
                    : 'Reported to Elected Leader'}
                </span>
              </>
            )}
            {isInGoodAdviceBook && (
              <>
                <span aria-hidden="true">·</span>
                <span className="px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                  In Good Advice Book
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{LEVEL_SPECS[proposal.level].shortLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{proposal.scopeName}</span>
            {proposal.department && (
              <>
                <span aria-hidden="true">·</span>
                <span>{proposal.department} Dept</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="capitalize">Status: {proposal.status}</span>
            {proposalEditCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() =>
                    setHistoryModal({
                      title: proposal.title,
                      subtitle: `${KIND_LABELS[proposal.kind]} · ${proposalEditCount} archived ${
                        proposalEditCount === 1 ? 'edit' : 'edits'
                      }`,
                      entries: proposalHistory,
                      currentTitle: proposal.title,
                      currentSummary: proposal.summary,
                    })
                  }
                  className="inline-flex items-center gap-1 font-medium text-[#9A740B] dark:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  <History className="w-3 h-3" />
                  Edited ({proposalEditCount}) · View Log
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <UserBadge
              uid={proposal.authorUid}
              displayName={proposal.authorName}
              photoURL={proposal.authorPhoto}
              size="xs"
              prefix="By"
            />
            {isPoster && canEditOwnWrites && !editingProposal && (
              <button
                type="button"
                onClick={startEditingProposal}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#9A740B] dark:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
            )}
          </div>
        </div>

        {editingProposal ? (
          <form
            onSubmit={handleSaveProposalEdit}
            className="mt-3 rounded-xl border border-[#D4AF37]/40 bg-stone-50 dark:bg-[#0B0D12] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#9A740B] dark:text-[#D4AF37]">
                Edit Participation (Previous version will be permanently logged)
              </span>
              <button
                type="button"
                onClick={() => setEditingProposal(false)}
                className="text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>

            {editError && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                {editError}
              </div>
            )}

            <input
              type="text"
              required
              minLength={2}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Title..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
            />

            <textarea
              rows={3}
              required
              minLength={2}
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              placeholder="Updated description, legal text, case facts, or directive..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
            />

            {canEditBallotOptions && (
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Policy Ballot Options
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newEditOption}
                    onChange={(e) => setNewEditOption(e.target.value)}
                    placeholder="Add policy ballot option..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newEditOption.trim() || editBallotOptions.length >= 8) return;
                      setEditBallotOptions([
                        ...editBallotOptions,
                        { id: `opt_${Date.now().toString(36)}`, label: newEditOption.trim() },
                      ]);
                      setNewEditOption('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
                {editBallotOptions.map((opt, idx) => (
                  <div
                    key={opt.id || idx}
                    className="flex items-center justify-between text-xs px-3 py-1.5 rounded bg-white dark:bg-[#131720] border border-stone-200 dark:border-stone-800"
                  >
                    <span>
                      {idx + 1}. {opt.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditBallotOptions(editBallotOptions.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove option ${idx + 1}`}
                      className="text-stone-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <StepGuideBuilder steps={editSteps} onChange={setEditSteps} />

            <input
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Optional edit note (recorded in public edit log)..."
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
            />

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={editBusy}
                className="px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                {editBusy ? 'Saving & Archiving...' : 'Save Changes & Archive Previous'}
              </button>
              <button
                type="button"
                disabled={editBusy}
                onClick={() => setEditingProposal(false)}
                className="px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <h4 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100 leading-snug">
              {proposal.title}
            </h4>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed whitespace-pre-line break-words">
              <LinkifiedText text={proposal.summary} />
            </p>
          </>
        )}
      </div>

      {!editingProposal && proposal.taggedUsersSummary && proposal.taggedUsersSummary.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 pt-1">
          <Users className="w-3.5 h-3.5 text-[#C59B27] dark:text-[#D4AF37] shrink-0" />
          <span>Tagged &amp; Notified ({proposal.level} level):</span>
          {proposal.taggedUsersSummary.map((name, idx) => {
            const taggedUid = proposal.taggedUserIds?.[idx];
            return taggedUid ? (
              <button
                key={`${taggedUid}_${idx}`}
                type="button"
                onClick={() => openUserProfile(taggedUid, { uid: taggedUid, displayName: name })}
                className="text-stone-800 dark:text-stone-200 font-medium hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:underline cursor-pointer bg-transparent border-0 p-0"
              >
                {name}
                {idx < proposal.taggedUsersSummary.length - 1 ? ',' : ''}
              </button>
            ) : (
              <span key={`${name}_${idx}`} className="text-stone-800 dark:text-stone-200 font-medium">
                {name}
                {idx < proposal.taggedUsersSummary.length - 1 ? ',' : ''}
              </span>
            );
          })}
        </div>
      )}

      {!editingProposal && <StepGuideViewer steps={proposal.steps} />}

      {/* Changeable Vote Controls */}
      <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-stone-500 dark:text-stone-400">
            One changeable vote per member
            {myVote ? (
              <span className="ml-2 text-[#9A740B] dark:text-[#D4AF37] font-medium">
                (Your vote: {hasBallotOptions ? proposal.ballotOptions.find((o) => o.id === myVote.choice)?.label || myVote.choice : myVote.choice})
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {proposalEditCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setHistoryModal({
                    title: proposal.title,
                    subtitle: `${KIND_LABELS[proposal.kind]} · ${proposalEditCount} archived ${
                      proposalEditCount === 1 ? 'edit' : 'edits'
                    }`,
                    entries: proposalHistory,
                    currentTitle: proposal.title,
                    currentSummary: proposal.summary,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-[#D4AF37] hover:text-[#9A740B] dark:hover:text-[#D4AF37] transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                Edit History ({proposalEditCount})
              </button>
            )}
            {proposal.status === 'open' && isPoster && (
              <button
                type="button"
                onClick={handleSettle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#D4AF37]/40 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
              >
                <Gavel className="w-3.5 h-3.5" />
                {proposal.kind === 'court_case' ? 'Settle Case by Majority' : 'Finalize Majority Outcome'}
              </button>
            )}
            {(proposal.kind === 'command' || proposal.kind === 'force_command') &&
              onReportDisagreement &&
              canParticipateWrites && (
                <button
                  type="button"
                  onClick={() => onReportDisagreement(proposal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Report Disagreement
                </button>
              )}
            {(proposal.kind === 'report' || proposal.kind === 'force_report') &&
              proposal.reportTarget === 'higher_court' &&
              canIssueHigherCourtDecision &&
              onIssueHigherCourtCommand && (
                <button
                  type="button"
                  onClick={() => onIssueHigherCourtCommand(proposal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
                >
                  <Gavel className="w-3.5 h-3.5" />
                  Issue Higher Court Command
                </button>
              )}
          </div>
        </div>

        {!isGroupMember && (
          <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-stone-600 dark:text-stone-400">
            View-only mode: You are viewing {proposal.scopeName} from outside. Only members of this group can vote, enter discussions, or post commands here.
          </div>
        )}

        {hasBallotOptions ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {proposal.ballotOptions.map((opt) => {
              const count = proposalVotes.filter((v) => v.choice === opt.id).length;
              const isSelected = myVote?.choice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!currentUser || votingBusy || !canParticipateWrites}
                  onClick={() => handleVote(opt.id)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border text-left text-sm transition-colors cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-stone-900 dark:text-[#F4E7C1] font-medium'
                      : 'border-stone-200 dark:border-stone-800 hover:border-[#D4AF37]/50 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {isSelected && <Check className="w-4 h-4 text-[#D4AF37] shrink-0" />}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-stone-400 shrink-0">
                    {count} {count === 1 ? 'vote' : 'votes'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!currentUser || votingBusy || !canParticipateWrites}
                onClick={() => handleVote('approve')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  myVote?.choice === 'approve'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-emerald-500/50'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                Approve / In Favor
                <span className="font-mono tabular-nums">({tally.approve})</span>
              </button>

              <button
                type="button"
                disabled={!currentUser || votingBusy || !canParticipateWrites}
                onClick={() => handleVote('reject')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  myVote?.choice === 'reject'
                    ? 'border-red-500 bg-red-500/15 text-red-700 dark:text-red-300'
                    : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-red-500/50'
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
                Reject / Oppose
                <span className="font-mono tabular-nums">({tally.reject})</span>
              </button>

              <span className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums ml-auto">
                Sub-unit Majority: {tally.unitApprove} Approve · {tally.unitReject} Oppose
              </span>
            </div>

            {Object.keys(tally.byUnit).length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                {Object.entries(tally.byUnit).map(([unit, counts]) => (
                  <span key={unit} className="font-mono tabular-nums">
                    {unit}: +{counts.approve} / -{counts.reject}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Comment Section with Poster Reply */}
      <div className="pt-2 border-t border-stone-200 dark:border-stone-800">
        <button
          type="button"
          onClick={() => setCommentsOpen((o) => !o)}
          className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-[#B38714] dark:hover:text-[#D4AF37] transition-colors cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>{commentsOpen ? 'Hide Discussion & Comments' : 'Open Discussion & Comments'}</span>
          {comments.length > 0 && <span className="font-mono tabular-nums">({comments.length})</span>}
          {commentsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {commentsOpen && (
          <div className="mt-3 space-y-3">
            {loadingComments ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">Loading comments...</p>
            ) : topLevelComments.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                No comments yet. Share a response or ask the poster below.
              </p>
            ) : (
              <div className="space-y-2.5">
                {topLevelComments.map((c) => {
                  const cHistory = getCommentHistory(c.id);
                  const cEditCount = Math.max(c.editCount || 0, cHistory.length);
                  const isCommentAuthor = currentUser?.uid === c.authorUid;
                  return (
                    <div
                      key={c.id}
                      className="rounded-lg bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-stone-800 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <UserBadge
                          uid={c.authorUid}
                          displayName={c.authorName}
                          photoURL={c.authorPhoto}
                          size="xs"
                        />
                        <div className="flex flex-wrap items-center gap-2.5">
                          {cEditCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryModal({
                                  title: `Comment by ${c.authorName}`,
                                  subtitle: `On "${proposal.title}" · ${cEditCount} archived ${
                                    cEditCount === 1 ? 'edit' : 'edits'
                                  }`,
                                  entries: cHistory,
                                  currentSummary: c.text,
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                              History ({cEditCount})
                            </button>
                          )}
                          {isCommentAuthor && canEditOwnWrites && editingCommentId !== c.id && (
                            <button
                              type="button"
                              onClick={() => startEditingComment(c)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                          {currentUser && canEditOwnWrites && (
                            <button
                              type="button"
                              onClick={() => setReplyingTo(c)}
                              className="text-[11px] font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              {isPoster ? 'Reply as Poster' : 'Reply'}
                            </button>
                          )}
                        </div>
                      </div>

                      {editingCommentId === c.id ? (
                        <form
                          onSubmit={(e) => handleSaveCommentEdit(e, c)}
                          className="space-y-2 pt-1"
                        >
                          {editCommentError && (
                            <div className="text-xs text-red-600 dark:text-red-400">
                              {editCommentError}
                            </div>
                          )}
                          <textarea
                            rows={2}
                            required
                            value={editCommentText}
                            onChange={(e) => setEditCommentText(e.target.value)}
                            className="w-full px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                          />
                          <input
                            type="text"
                            value={editCommentReason}
                            onChange={(e) => setEditCommentReason(e.target.value)}
                            placeholder="Optional edit note..."
                            className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={editCommentBusy}
                              className="px-3 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                            >
                              {editCommentBusy ? 'Saving...' : 'Save Edit'}
                            </button>
                            <button
                              type="button"
                              disabled={editCommentBusy}
                              onClick={() => setEditingCommentId(null)}
                              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <p className="text-sm text-stone-600 dark:text-stone-300 whitespace-pre-line break-words">
                          <LinkifiedText text={c.text} />
                        </p>
                      )}

                      {(repliesByParent[c.id] || []).map((rep) => {
                        const repHistory = getCommentHistory(rep.id);
                        const repEditCount = Math.max(rep.editCount || 0, repHistory.length);
                        const isReplyAuthor = currentUser?.uid === rep.authorUid;
                        return (
                          <div
                            key={rep.id}
                            className="ml-4 pl-3 pt-2 border-t border-stone-200 dark:border-stone-800 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2">
                                <CornerDownRight className="w-3 h-3 text-[#D4AF37]" />
                                <UserBadge
                                  uid={rep.authorUid}
                                  displayName={rep.authorName}
                                  photoURL={rep.authorPhoto}
                                  size="xs"
                                />
                                {rep.isPosterReply && (
                                  <span className="text-[11px] font-medium text-[#B38714] dark:text-[#D4AF37]">
                                    · Poster Reply
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2.5">
                                {repEditCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setHistoryModal({
                                        title: `${rep.isPosterReply ? 'Poster Reply' : 'Reply'} by ${rep.authorName}`,
                                        subtitle: `On "${proposal.title}" · ${repEditCount} archived ${
                                          repEditCount === 1 ? 'edit' : 'edits'
                                        }`,
                                        entries: repHistory,
                                        currentSummary: rep.text,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                                  >
                                    <History className="w-3 h-3" />
                                    History ({repEditCount})
                                  </button>
                                )}
                                {isReplyAuthor && canEditOwnWrites && editingCommentId !== rep.id && (
                                  <button
                                    type="button"
                                    onClick={() => startEditingComment(rep)}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Edit
                                  </button>
                                )}
                              </div>
                            </div>
                            {editingCommentId === rep.id ? (
                              <form
                                onSubmit={(e) => handleSaveCommentEdit(e, rep)}
                                className="space-y-2 pt-1"
                              >
                                {editCommentError && (
                                  <div className="text-xs text-red-600 dark:text-red-400">
                                    {editCommentError}
                                  </div>
                                )}
                                <textarea
                                  rows={2}
                                  required
                                  value={editCommentText}
                                  onChange={(e) => setEditCommentText(e.target.value)}
                                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                                />
                                <input
                                  type="text"
                                  value={editCommentReason}
                                  onChange={(e) => setEditCommentReason(e.target.value)}
                                  placeholder="Optional edit note..."
                                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="submit"
                                    disabled={editCommentBusy}
                                    className="px-3 py-1.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                                  >
                                    {editCommentBusy ? 'Saving...' : 'Save Edit'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={editCommentBusy}
                                    onClick={() => setEditingCommentId(null)}
                                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <p className="text-sm text-stone-600 dark:text-stone-300 whitespace-pre-line break-words">
                                <LinkifiedText text={rep.text} />
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {currentUser ? (
              canParticipateWrites ? (
                <form onSubmit={handleSubmitComment} className="space-y-2">
                  {replyingTo && (
                    <div className="flex items-center justify-between text-xs text-[#9A740B] dark:text-[#D4AF37] bg-[#D4AF37]/10 px-3 py-1.5 rounded-lg">
                      <span>
                        {isPoster ? 'Posting Poster Reply to' : 'Replying to'} {replyingTo.authorName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        className="underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      disabled={!canParticipateWrites}
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder={
                        replyingTo
                          ? `Write reply to ${replyingTo.authorName}...`
                          : 'Add a comment or response...'
                      }
                      className="flex-1 px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!newComment.trim() || submittingComment || !canParticipateWrites}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {!isGroupMember
                    ? `View-only: Join ${proposal.scopeName} to enter discussions or comment.`
                    : 'Comments paused while restricted or blocked.'}
                </p>
              )
            ) : (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Sign in with Google to comment or reply.
              </p>
            )}
          </div>
        )}
      </div>

      <ParticipationHistoryModal
        open={Boolean(historyModal)}
        onClose={() => setHistoryModal(null)}
        title={historyModal?.title || ''}
        subtitle={historyModal?.subtitle}
        entries={historyModal?.entries || []}
        currentTitle={historyModal?.currentTitle}
        currentSummary={historyModal?.currentSummary}
      />
    </article>
  );
}


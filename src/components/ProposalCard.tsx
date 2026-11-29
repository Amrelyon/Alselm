import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Flag,
  Gavel,
  MessageSquare,
  Send,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react';
import {
  addProposalComment,
  castChangeableVote,
  computeMajorityTally,
  fetchProposalComments,
  updateProposalStatus,
} from '../lib/governanceService';
import {
  LEVEL_SPECS,
  Proposal,
  ProposalComment,
  UserProfile,
  VoteRecord,
} from '../types/governance';
import { LinkifiedText, StepGuideViewer } from './StepGuide';
import { UserBadge, useUserProfileModal } from './UserProfileContext';

interface ProposalCardProps {
  proposal: Proposal;
  votes: VoteRecord[];
  currentUser: UserProfile | null;
  onReportDisagreement?: (proposal: Proposal) => void;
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
};

export function ProposalCard({
  proposal,
  votes,
  currentUser,
  onReportDisagreement,
}: ProposalCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<ProposalComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [replyingTo, setReplyingTo] = useState<ProposalComment | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [votingBusy, setVotingBusy] = useState(false);
  const { openUserProfile } = useUserProfileModal();

  const proposalVotes = votes.filter((v) => v.targetKey === proposal.id);
  const myVote = currentUser ? proposalVotes.find((v) => v.uid === currentUser.uid) : undefined;
  const tally = computeMajorityTally(proposalVotes);

  const isPoster = currentUser?.uid === proposal.authorUid;
  const hasBallotOptions = proposal.ballotOptions && proposal.ballotOptions.length > 0;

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

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newComment.trim() || submittingComment) return;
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
          </div>
          <UserBadge
            uid={proposal.authorUid}
            displayName={proposal.authorName}
            photoURL={proposal.authorPhoto}
            size="xs"
            prefix="By"
          />
        </div>

        <h4 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100 leading-snug">
          {proposal.title}
        </h4>
        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed whitespace-pre-line break-words">
          <LinkifiedText text={proposal.summary} />
        </p>
      </div>

      {proposal.taggedUsersSummary && proposal.taggedUsersSummary.length > 0 && (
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

      <StepGuideViewer steps={proposal.steps} />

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
            {(proposal.kind === 'command' || proposal.kind === 'force_command') && onReportDisagreement && (
              <button
                type="button"
                onClick={() => onReportDisagreement(proposal)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                Report Disagreement
              </button>
            )}
          </div>
        </div>

        {hasBallotOptions ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {proposal.ballotOptions.map((opt) => {
              const count = proposalVotes.filter((v) => v.choice === opt.id).length;
              const isSelected = myVote?.choice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!currentUser || votingBusy}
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
                disabled={!currentUser || votingBusy}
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
                disabled={!currentUser || votingBusy}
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
                {topLevelComments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-stone-800 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <UserBadge
                        uid={c.authorUid}
                        displayName={c.authorName}
                        photoURL={c.authorPhoto}
                        size="xs"
                      />
                      {currentUser && (
                        <button
                          type="button"
                          onClick={() => setReplyingTo(c)}
                          className="text-[11px] font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline cursor-pointer"
                        >
                          {isPoster ? 'Reply as Poster' : 'Reply'}
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-stone-600 dark:text-stone-300 break-words">
                      <LinkifiedText text={c.text} />
                    </p>

                    {(repliesByParent[c.id] || []).map((rep) => (
                      <div
                        key={rep.id}
                        className="ml-4 pl-3 pt-2 border-t border-stone-200 dark:border-stone-800 space-y-1"
                      >
                        <div className="flex items-center gap-2 text-xs">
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
                        <p className="text-sm text-stone-600 dark:text-stone-300 break-words">
                          <LinkifiedText text={rep.text} />
                        </p>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {currentUser ? (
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
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={
                      replyingTo
                        ? `Write reply to ${replyingTo.authorName}...`
                        : 'Add a comment or response...'
                    }
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                  <button
                    type="submit"
                    disabled={!newComment.trim() || submittingComment}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Sign in with Google to comment or reply.
              </p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

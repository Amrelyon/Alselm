import { useEffect } from 'react';
import { Clock, History, X } from 'lucide-react';
import { timestampToMs } from '../lib/governanceService';
import { ParticipationHistoryEntry } from '../types/governance';
import { LinkifiedText, StepGuideViewer } from './StepGuide';
import { UserBadge } from './UserProfileContext';

interface ParticipationHistoryModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  entries: ParticipationHistoryEntry[];
  currentTitle?: string;
  currentSummary?: string;
}

function formatDateTime(ms: number): string {
  if (!ms || ms <= 0) return 'Recorded timestamp';
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return 'Recorded timestamp';
  }
}

export function ParticipationHistoryModal({
  open,
  onClose,
  title,
  subtitle,
  entries,
  currentTitle,
  currentSummary,
}: ParticipationHistoryModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sorted = [...entries].sort((a, b) => (b.version || 0) - (a.version || 0));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              <History className="w-4 h-4 shrink-0" />
              <span>Immutable Participation Edit Log</span>
            </div>
            <h3 className="font-cinzel text-lg font-bold text-stone-900 dark:text-stone-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-stone-500 dark:text-stone-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit history"
            className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {(currentTitle || currentSummary) && (
            <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/5 p-4 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A740B] dark:text-[#D4AF37]">
                Current Live Version
              </div>
              {currentTitle && (
                <div className="font-cinzel text-sm font-semibold text-stone-900 dark:text-stone-100 break-words">
                  {currentTitle}
                </div>
              )}
              {currentSummary && (
                <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 whitespace-pre-line break-words">
                  <LinkifiedText text={currentSummary} />
                </p>
              )}
            </div>
          )}

          {sorted.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
              No archived edits found for this participation yet.
            </div>
          ) : (
            <div className="space-y-4">
              {sorted.map((entry) => {
                const editedAtMs = timestampToMs(entry.createdAt);
                const prevCreatedMs = entry.previousVersionAtMs || 0;
                const versionLabel =
                  entry.version === 1
                    ? 'Version 1 — Original Participation (Before Edit #1)'
                    : `Version ${entry.version} (Before Edit #${entry.version})`;

                return (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0B0D12] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                          {versionLabel}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                          {prevCreatedMs > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Written: {formatDateTime(prevCreatedMs)}
                            </span>
                          )}
                          {editedAtMs > 0 && (
                            <span>· Replaced: {formatDateTime(editedAtMs)}</span>
                          )}
                        </div>
                      </div>
                      <UserBadge
                        uid={entry.editorUid}
                        displayName={entry.editorName}
                        photoURL={entry.editorPhoto}
                        prefix="Edited by"
                        size="xs"
                      />
                    </div>

                    {entry.editReason && (
                      <div className="text-xs text-[#9A740B] dark:text-[#D4AF37] bg-[#D4AF37]/10 px-3 py-1.5 rounded-lg">
                        Edit note: {entry.editReason}
                      </div>
                    )}

                    {entry.previousTitle && (
                      <div className="space-y-0.5">
                        <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                          Previous Title
                        </div>
                        <div className="font-cinzel text-sm font-semibold text-stone-900 dark:text-stone-100 break-words">
                          {entry.previousTitle}
                        </div>
                      </div>
                    )}

                    <div className="space-y-0.5">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Previous Content
                      </div>
                      <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line break-words">
                        <LinkifiedText text={entry.previousSummary} />
                      </p>
                    </div>

                    {entry.previousBallotOptions && entry.previousBallotOptions.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                          Previous Ballot Options ({entry.previousBallotOptions.length})
                        </div>
                        <ul className="space-y-1">
                          {entry.previousBallotOptions.map((opt, idx) => (
                            <li
                              key={opt.id || idx}
                              className="text-xs px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] text-stone-700 dark:text-stone-300"
                            >
                              {idx + 1}. {opt.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {entry.previousSteps && entry.previousSteps.length > 0 && (
                      <StepGuideViewer steps={entry.previousSteps} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

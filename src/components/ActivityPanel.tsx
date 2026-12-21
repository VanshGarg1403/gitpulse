import { Bell, CheckCheck, CircleDot, GitPullRequest, MessageSquare, Sparkles, Trash2, X } from 'lucide-react';
import type { PrUpdateEvent } from '../types/github';
import { timeAgo } from '../utils/format';

interface ActivityPanelProps {
  open: boolean;
  events: PrUpdateEvent[];
  unreadCount: number;
  onClose: () => void;
  onOpenPr: (prId: number) => void;
  onOpenIssue?: (issueId: number) => void;
  onMarkAllRead: () => void;
  onClearEvents: () => void;
}

export function ActivityPanel({
  open,
  events,
  unreadCount,
  onClose,
  onOpenPr,
  onOpenIssue,
  onMarkAllRead,
  onClearEvents,
}: ActivityPanelProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="animate-backdrop absolute inset-0 bg-black/55 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Recent PR updates"
        className="animate-slide-in relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-accent" />
            <h2 className="text-sm font-semibold text-fg">Updates Timeline</h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                {unreadCount} unread
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close updates"
            className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-elevated hover:text-fg"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </header>

        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-2.5 text-xs">
          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0}
            className="inline-flex items-center gap-1.5 font-medium text-accent hover:text-accent-hover disabled:opacity-40 disabled:pointer-events-none"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all as read
          </button>
          <button
            type="button"
            onClick={onClearEvents}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 text-fg-muted hover:text-fg disabled:opacity-40 disabled:pointer-events-none"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear log
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2.5">
          {events.length === 0 ? (
            <div className="py-12 text-center text-sm text-fg-muted">
              <Bell className="mx-auto mb-2.5 h-6 w-6 text-fg-subtle" />
              <p>No updates detected yet.</p>
              <p className="mt-1 text-xs text-fg-subtle">
                Auto-polling compares new PR snapshots against your last-seen state.
              </p>
            </div>
          ) : (
            events.map((evt) => (
              <button
                key={evt.id}
                type="button"
                onClick={() => {
                  if (evt.itemType === 'issue') {
                    onOpenIssue?.(evt.prId);
                  } else {
                    onOpenPr(evt.prId);
                  }
                  onClose();
                }}
                className="w-full rounded-xl border border-border bg-canvas/50 p-3 text-left hover:border-accent/50 hover:bg-accent/[0.04] transition-colors"
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">
                    {evt.kind === 'new_comments' && (
                      <MessageSquare className="h-4 w-4 text-issue" />
                    )}
                    {evt.kind === 'status_changed' && (
                      <GitPullRequest className="h-4 w-4 text-pr-merged" />
                    )}
                    {evt.kind === 'new_issue' && (
                      <CircleDot className="h-4 w-4 text-issue" />
                    )}
                    {(evt.kind === 'new_pr' || evt.kind === 'updated') && (
                      <Sparkles className="h-4 w-4 text-accent" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] text-fg-muted">
                        {evt.repoFullName} #{evt.prNumber}
                      </span>
                      <span className="shrink-0 text-[11px] text-fg-subtle">
                        {timeAgo(evt.detectedAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-semibold text-fg">{evt.prTitle}</p>
                    <p className="mt-1 text-xs text-fg-muted">{evt.summary}</p>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

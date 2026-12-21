import { Check, ExternalLink, MessageSquare, Sparkles } from 'lucide-react';
import type { PullRequestSummary, UnreadInfo } from '../types/github';
import { getContrastText, timeAgo } from '../utils/format';
import { StatusIcon } from './StatusBadge';

interface PrCardProps {
  pr: PullRequestSummary;
  unread?: UnreadInfo;
  showRepo?: boolean;
  onSelect: (pr: PullRequestSummary) => void;
  onMarkRead: (prId: number) => void;
}

export function PrCard({ pr, unread, showRepo = true, onSelect, onMarkRead }: PrCardProps) {
  return (
    <article
      onClick={() => onSelect(pr)}
      className={`group relative cursor-pointer rounded-2xl border p-4 shadow-xs transition-all duration-150 ${
        unread
          ? 'border-accent/50 bg-gradient-to-r from-accent/[0.08] via-accent/[0.03] to-surface hover:border-accent/80 hover:shadow-md'
          : 'border-border bg-surface/95 hover:border-fg-subtle/50 hover:bg-surface-elevated/55 hover:shadow-md'
      }`}
    >
      {unread && (
        <span
          aria-label="Unread update"
          className="absolute top-4 left-0 h-9 w-1 rounded-r-full bg-accent shadow-[0_0_8px_var(--accent)]"
        />
      )}

      <div className="flex items-start gap-3.5">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-canvas/80">
          <StatusIcon status={pr.status} className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {showRepo && (
              <span className="font-mono text-xs font-medium text-fg-muted">
                {pr.repoFullName}
              </span>
            )}
            <span className="font-mono text-xs text-fg-subtle">#{pr.number}</span>

            {unread && (
              <div className="flex flex-wrap items-center gap-1.5">
                {unread.isNewPr && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                    <Sparkles className="h-2.5 w-2.5" />
                    New PR
                  </span>
                )}
                {unread.statusChanged && (
                  <span className="inline-flex items-center rounded-full bg-pr-merged/15 px-2 py-0.5 text-[11px] font-semibold text-pr-merged">
                    {unread.previousStatus} → {pr.status}
                  </span>
                )}
                {unread.commentDelta > 0 && (
                  <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-500 dark:text-amber-400">
                    +{unread.commentDelta} comment{unread.commentDelta === 1 ? '' : 's'}
                  </span>
                )}
                {!unread.isNewPr && !unread.statusChanged && unread.commentDelta === 0 && (
                  <span className="inline-flex items-center rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                    Updated
                  </span>
                )}
              </div>
            )}
          </div>

          <h3 className="mt-1 text-sm font-semibold leading-snug text-fg group-hover:text-accent transition-colors">
            {pr.title}
          </h3>

          {pr.labels.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {pr.labels.slice(0, 5).map((label) => (
                <span
                  key={label.id}
                  style={{
                    backgroundColor: `#${label.color}`,
                    color: getContrastText(label.color),
                  }}
                  className="rounded-full px-2 py-0.5 text-[10px] font-medium leading-tight"
                >
                  {label.name}
                </span>
              ))}
              {pr.labels.length > 5 && (
                <span className="text-[11px] text-fg-subtle">+{pr.labels.length - 5}</span>
              )}
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" />
              {pr.comments}
            </span>
            <span>Updated {timeAgo(pr.updated_at)}</span>
            {pr.merged_at && <span className="text-pr-merged">Merged {timeAgo(pr.merged_at)}</span>}
            {!pr.merged_at && pr.closed_at && (
              <span className="text-pr-closed">Closed {timeAgo(pr.closed_at)}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {unread && (
            <button
              type="button"
              onClick={() => onMarkRead(pr.id)}
              title="Mark as read"
              className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-elevated hover:text-fg transition-colors"
            >
              <Check className="h-4 w-4" />
            </button>
          )}
          <a
            href={pr.html_url}
            target="_blank"
            rel="noreferrer"
            title="Open on GitHub"
            className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-elevated hover:text-fg transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </article>
  );
}

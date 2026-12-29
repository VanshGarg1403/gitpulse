import { Check, ExternalLink, MessageSquare, Sparkles } from 'lucide-react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { PullRequestSummary, UnreadInfo } from '../types/github';
import { getContrastText, timeAgo } from '../utils/format';
import { resolveJiraTickets } from '../utils/jira';
import { handleSpotlightMove } from '../utils/spotlight';
import { StatusIcon } from './StatusBadge';

interface PrCardProps {
  pr: PullRequestSummary;
  unread?: UnreadInfo;
  showRepo?: boolean;
  onSelect: (pr: PullRequestSummary) => void;
  onMarkRead: (prId: number) => void;
}

export function PrCard({ pr, unread, showRepo = true, onSelect, onMarkRead }: PrCardProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(pr);
    }
  };

  const glowColor = unread
    ? 'var(--accent)'
    : pr.status === 'open'
      ? 'var(--pr-open)'
      : pr.status === 'merged'
        ? 'var(--pr-merged)'
        : pr.status === 'closed'
          ? 'var(--pr-closed)'
          : 'var(--pr-draft)';

  const jiraTickets = resolveJiraTickets(pr.repoFullName, pr.title);

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onSelect(pr)}
      onKeyDown={handleKeyDown}
      onPointerMove={handleSpotlightMove}
      style={{ '--glow-color': glowColor } as CSSProperties}
      className={`spotlight-card cv-auto group relative cursor-pointer rounded-xl border p-4 transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
        unread
          ? 'border-accent/45 bg-accent/[0.06] hover:border-accent/80 hover:bg-accent/[0.09]'
          : 'border-border bg-surface hover:border-fg-subtle/55 hover:bg-surface-elevated/60'
      }`}
    >
      {unread && (
        <span
          aria-hidden="true"
          className="absolute top-3.5 bottom-3.5 left-0 w-[3px] rounded-r-full bg-accent"
        />
      )}

      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-canvas/70">
          <StatusIcon status={pr.status} className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {showRepo && (
              <span translate="no" className="truncate font-mono text-xs font-medium text-fg-muted">
                {pr.repoFullName}
              </span>
            )}
            <span className="font-mono text-xs text-fg-subtle tabular-nums">#{pr.number}</span>

            {jiraTickets.map((ticket) =>
              ticket.url ? (
                <a
                  key={ticket.key}
                  href={ticket.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title={`Open ${ticket.key} in Jira`}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-400 transition-colors hover:bg-sky-500/20"
                >
                  {ticket.key}
                  <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                </a>
              ) : (
                <span
                  key={ticket.key}
                  title={`Jira key detected: ${ticket.key}`}
                  className="inline-flex items-center rounded-md border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-400/85"
                >
                  {ticket.key}
                </span>
              )
            )}

            {unread && (
              <div className="flex flex-wrap items-center gap-1.5">
                {unread.isNewPr && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    New PR
                  </span>
                )}
                {unread.statusChanged && (
                  <span className="inline-flex items-center rounded-full bg-pr-merged/15 px-2 py-0.5 text-[11px] font-medium text-pr-merged">
                    {unread.previousStatus} to {pr.status}
                  </span>
                )}
                {unread.commentDelta > 0 && (
                  <span className="inline-flex items-center rounded-full bg-issue/15 px-2 py-0.5 text-[11px] font-medium tabular-nums text-issue">
                    +{unread.commentDelta} comment{unread.commentDelta === 1 ? '' : 's'}
                  </span>
                )}
                {!unread.isNewPr && !unread.statusChanged && unread.commentDelta === 0 && (
                  <span className="inline-flex items-center rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                    Updated
                  </span>
                )}
              </div>
            )}
          </div>

          <h3 className="mt-1 text-sm font-semibold leading-snug text-fg transition-colors duration-150 group-hover:text-accent">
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
                  className="rounded-md px-2 py-0.5 text-[11px] font-medium leading-tight"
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
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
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
              aria-label={`Mark PR #${pr.number} as read`}
              title="Mark as read"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <a
            href={pr.html_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open PR #${pr.number} on GitHub`}
            title="Open on GitHub"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}

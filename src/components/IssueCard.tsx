import { CheckCircle2, CircleDot, ExternalLink, MessageSquare } from 'lucide-react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { IssueSummary } from '../types/github';
import { getContrastText, timeAgo } from '../utils/format';
import { resolveJiraTickets } from '../utils/jira';
import { handleSpotlightMove } from '../utils/spotlight';

interface IssueCardProps {
  issue: IssueSummary;
  showRepo?: boolean;
  onSelect: (issue: IssueSummary) => void;
}

export function IssueCard({ issue, showRepo = true, onSelect }: IssueCardProps) {
  const isOpen = issue.state === 'open';
  const jiraTickets = resolveJiraTickets(issue.repoFullName, issue.title);

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(issue);
    }
  };

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onSelect(issue)}
      onKeyDown={handleKeyDown}
      onPointerMove={handleSpotlightMove}
      style={{ '--glow-color': isOpen ? 'var(--issue)' : 'var(--pr-merged)' } as CSSProperties}
      className="spotlight-card cv-auto group relative cursor-pointer rounded-xl border border-border bg-surface p-4 transition-[border-color,background-color] duration-150 hover:border-issue/50 hover:bg-surface-elevated/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-issue focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-canvas/70">
          {isOpen ? (
            <CircleDot className="h-4 w-4 text-pr-open" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-pr-merged" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {showRepo && (
              <span translate="no" className="truncate font-mono text-xs font-medium text-fg-muted">
                {issue.repoFullName}
              </span>
            )}
            <span className="font-mono text-xs text-fg-subtle tabular-nums">#{issue.number}</span>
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
                  className="inline-flex items-center rounded-md border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-400/85"
                >
                  {ticket.key}
                </span>
              )
            )}
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                isOpen
                  ? 'border-pr-open/30 bg-pr-open/12 text-pr-open'
                  : 'border-pr-merged/30 bg-pr-merged/12 text-pr-merged'
              }`}
            >
              {isOpen ? 'Open' : 'Closed'}
            </span>
          </div>

          <h3 className="mt-1 text-sm font-semibold leading-snug text-fg transition-colors duration-150 group-hover:text-issue">
            {issue.title}
          </h3>

          {issue.labels.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {issue.labels.slice(0, 5).map((label) => (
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
              {issue.labels.length > 5 && (
                <span className="text-[11px] text-fg-subtle">+{issue.labels.length - 5}</span>
              )}
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              {issue.comments}
            </span>
            <span>Updated {timeAgo(issue.updated_at)}</span>
            {issue.closed_at && <span className="text-pr-merged">Closed {timeAgo(issue.closed_at)}</span>}
          </div>
        </div>

        <div className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
          <a
            href={issue.html_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open issue #${issue.number} on GitHub`}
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

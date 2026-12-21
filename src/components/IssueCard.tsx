import { CheckCircle2, CircleDot, ExternalLink, MessageSquare } from 'lucide-react';
import type { IssueSummary } from '../types/github';
import { getContrastText, timeAgo } from '../utils/format';

interface IssueCardProps {
  issue: IssueSummary;
  showRepo?: boolean;
  onSelect: (issue: IssueSummary) => void;
}

export function IssueCard({ issue, showRepo = true, onSelect }: IssueCardProps) {
  const isOpen = issue.state === 'open';

  return (
    <article
      onClick={() => onSelect(issue)}
      className="group relative cursor-pointer rounded-2xl border border-border bg-surface/95 p-4 shadow-xs transition-all duration-150 hover:border-fg-subtle/50 hover:bg-surface-elevated/55 hover:shadow-md"
    >
      <div className="flex items-start gap-3.5">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-canvas/80">
          {isOpen ? (
            <CircleDot className="h-4 w-4 text-pr-open" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-pr-merged" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {showRepo && (
              <span className="font-mono text-xs font-medium text-fg-muted">
                {issue.repoFullName}
              </span>
            )}
            <span className="font-mono text-xs text-fg-subtle">#{issue.number}</span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                isOpen
                  ? 'border-pr-open/30 bg-pr-open/12 text-pr-open'
                  : 'border-pr-merged/30 bg-pr-merged/12 text-pr-merged'
              }`}
            >
              {isOpen ? 'Open' : 'Closed'}
            </span>
          </div>

          <h3 className="mt-1 text-sm font-semibold leading-snug text-fg transition-colors group-hover:text-accent">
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
                  className="rounded-full px-2 py-0.5 text-[10px] font-medium leading-tight"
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
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" />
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
            rel="noreferrer"
            title="Open on GitHub"
            className="rounded-lg p-1.5 text-fg-muted transition-colors hover:bg-surface-elevated hover:text-fg"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </article>
  );
}

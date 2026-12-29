import { Bug, ExternalLink, Ticket, User } from 'lucide-react';
import type { CSSProperties } from 'react';
import { timeAgo } from '../utils/format';
import type { JiraTicketItem } from '../utils/jira';
import { handleSpotlightMove } from '../utils/spotlight';

export function JiraTicketRow({ ticket }: { ticket: JiraTicketItem }) {
  const isBug = ticket.issueType.toLowerCase().includes('bug');
  const statusCls =
    ticket.statusCategory === 'done'
      ? 'border-pr-merged/35 bg-pr-merged/15 text-pr-merged'
      : ticket.statusCategory === 'indeterminate'
        ? 'border-issue/35 bg-issue/15 text-issue'
        : 'border-sky-500/35 bg-sky-500/12 text-sky-400';

  return (
    <a
      href={ticket.url}
      target="_blank"
      rel="noopener noreferrer"
      onPointerMove={handleSpotlightMove}
      style={{ '--glow-color': isBug ? 'var(--pr-closed)' : '#38bdf8' } as CSSProperties}
      className="spotlight-card group block rounded-2xl border border-sky-500/25 bg-surface p-4 transition-colors hover:border-sky-500/55"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              isBug ? 'bg-pr-closed/15 text-pr-closed' : 'bg-sky-500/15 text-sky-400'
            }`}
          >
            {isBug ? (
              <Bug className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md border border-sky-500/35 bg-sky-500/12 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sky-400">
                {ticket.key}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusCls}`}>
                {ticket.status}
              </span>
              <span className="text-[11px] text-fg-subtle">{ticket.issueType}</span>
              {ticket.priority && (
                <span className="rounded-md border border-border bg-canvas px-1.5 py-0.5 text-[10px] text-fg-muted">
                  {ticket.priority}
                </span>
              )}
            </div>

            <h3 className="mt-1 text-sm font-semibold leading-snug text-fg transition-colors group-hover:text-sky-400">
              {ticket.summary}
            </h3>

            {ticket.labels.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ticket.labels.slice(0, 6).map((label) => (
                  <span
                    key={label}
                    className="rounded-md border border-border bg-canvas px-2 py-0.5 text-[10px] text-fg-muted"
                  >
                    {label}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-fg-subtle">
              <span className={`inline-flex items-center gap-1 ${!ticket.assignee ? 'font-medium text-pr-open' : ''}`}>
                <User className="h-3 w-3" aria-hidden="true" />
                {ticket.assignee ?? 'Unassigned'}
              </span>
              {ticket.reporter && <span>Reporter: {ticket.reporter}</span>}
              {ticket.updated && <span>Updated {timeAgo(ticket.updated)}</span>}
            </div>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-sky-400">
          Jira
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
    </a>
  );
}

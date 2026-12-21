import {
  CheckCircle2,
  CircleDot,
  ExternalLink,
  Loader2,
  MessageSquare,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchIssueComments } from '../services/github';
import type { IssueSummary, RateLimitInfo, TimelineItem } from '../types/github';
import { getDemoIssueComments } from '../utils/demoData';
import { formatDateTime, getContrastText, timeAgo } from '../utils/format';

interface IssueDetailDrawerProps {
  issue: IssueSummary | null;
  isDemo: boolean;
  onClose: () => void;
  onRateLimit: (info: RateLimitInfo) => void;
}

const issueCommentsCache = new Map<number, { updatedAt: string; items: TimelineItem[] }>();

export function IssueDetailDrawer({ issue, isDemo, onClose, onRateLimit }: IssueDetailDrawerProps) {
  const [comments, setComments] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!issue) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [issue, onClose]);

  useEffect(() => {
    if (!issue) return;

    if (isDemo) {
      setComments(getDemoIssueComments(issue));
      setError(null);
      setLoading(false);
      return;
    }

    const cached = issueCommentsCache.get(issue.id);
    if (cached && cached.updatedAt === issue.updated_at) {
      setComments(cached.items);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setComments([]);

    fetchIssueComments(issue.repoFullName, issue.number, onRateLimit)
      .then((items) => {
        if (cancelled) return;
        issueCommentsCache.set(issue.id, { updatedAt: issue.updated_at, items });
        setComments(items);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load issue comments.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [issue, isDemo, onRateLimit]);

  if (!issue) return null;

  const isOpen = issue.state === 'open';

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
        aria-label={`Issue #${issue.number}`}
        className="animate-slide-in relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-border bg-surface shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
              <span className="font-mono font-medium">{issue.repoFullName}</span>
              <span className="font-mono text-fg-subtle">#{issue.number}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${
                  isOpen
                    ? 'border-pr-open/30 bg-pr-open/12 text-pr-open'
                    : 'border-pr-merged/30 bg-pr-merged/12 text-pr-merged'
                }`}
              >
                {isOpen ? <CircleDot className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                {isOpen ? 'Open' : 'Closed'}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold leading-snug text-fg">{issue.title}</h2>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <a
              href={issue.html_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-fg transition-colors hover:bg-surface-elevated"
            >
              GitHub
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close issue details"
              className="rounded-lg p-1.5 text-fg-muted transition-colors hover:bg-surface-elevated hover:text-fg"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 py-5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-canvas/70 px-4 py-3 text-xs text-fg-muted">
            <span title={formatDateTime(issue.created_at)}>Opened {timeAgo(issue.created_at)}</span>
            <span title={formatDateTime(issue.updated_at)}>Updated {timeAgo(issue.updated_at)}</span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" />
              {issue.comments} comment{issue.comments === 1 ? '' : 's'}
            </span>
          </div>

          {issue.labels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {issue.labels.map((label) => (
                <span
                  key={label.id}
                  style={{
                    backgroundColor: `#${label.color}`,
                    color: getContrastText(label.color),
                  }}
                  className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                >
                  {label.name}
                </span>
              ))}
            </div>
          )}

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">
              Description
            </h3>
            <div className="rounded-xl border border-border bg-canvas/40 p-4 text-sm leading-relaxed text-fg whitespace-pre-wrap break-words">
              {issue.body?.trim() ? (
                issue.body
              ) : (
                <span className="italic text-fg-subtle">No description provided.</span>
              )}
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-fg-subtle">
              Comments {comments.length > 0 && `(${comments.length})`}
            </h3>

            {loading && (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-canvas/40 py-10 text-sm text-fg-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading comments…
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-pr-closed/35 bg-pr-closed/10 p-4 text-sm text-pr-closed">
                {error}
              </div>
            )}

            {!loading && !error && comments.length === 0 && (
              <div className="rounded-xl border border-border bg-canvas/40 py-8 text-center text-sm text-fg-muted">
                No comments yet on this issue.
              </div>
            )}

            {!loading && comments.length > 0 && (
              <div className="space-y-3">
                {comments.map((item) => (
                  <div key={item.id} className="rounded-xl border border-border bg-canvas/50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <img
                          src={item.author.avatar_url}
                          alt={item.author.login}
                          width={20}
                          height={20}
                          loading="lazy"
                          className="h-5 w-5 rounded-full border border-border"
                        />
                        <span className="truncate text-xs font-semibold text-fg">
                          {item.author.login}
                        </span>
                      </div>
                      <a
                        href={item.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-[11px] text-fg-subtle hover:text-accent"
                        title={formatDateTime(item.created_at)}
                      >
                        {timeAgo(item.created_at)}
                      </a>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-fg">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

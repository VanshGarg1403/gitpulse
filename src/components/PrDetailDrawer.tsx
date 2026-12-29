import {
  CheckCircle2,
  Code2,
  ExternalLink,
  FileCode2,
  GitBranch,
  Loader2,
  MessageSquare,
  MessageSquareCode,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchPullRequestActivity } from '../services/github';
import type {
  PullRequestDetail,
  PullRequestSummary,
  RateLimitInfo,
  TimelineItem,
} from '../types/github';
import { formatDateTime, getContrastText, timeAgo } from '../utils/format';
import { resolveJiraTickets } from '../utils/jira';
import { MarkdownBody } from './MarkdownBody';
import { StatusBadge } from './StatusBadge';

interface PrDetailDrawerProps {
  pr: PullRequestSummary | null;
  onClose: () => void;
  onRateLimit: (info: RateLimitInfo) => void;
}

const activityCache = new Map<
  number,
  { updatedAt: string; detail: PullRequestDetail | null; timeline: TimelineItem[]; partialErrors: string[] }
>();

export function PrDetailDrawer({ pr, onClose, onRateLimit }: PrDetailDrawerProps) {
  const [detail, setDetail] = useState<PullRequestDetail | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [partialErrors, setPartialErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pr) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pr, onClose]);

  useEffect(() => {
    if (!pr) return;

    const cached = activityCache.get(pr.id);
    if (cached && cached.updatedAt === pr.updated_at) {
      setDetail(cached.detail);
      setTimeline(cached.timeline);
      setPartialErrors(cached.partialErrors);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setPartialErrors([]);
    setDetail(null);
    setTimeline([]);

    fetchPullRequestActivity(pr.repoFullName, pr.number, onRateLimit)
      .then((res) => {
        if (cancelled) return;
        activityCache.set(pr.id, {
          updatedAt: pr.updated_at,
          detail: res.detail,
          timeline: res.timeline,
          partialErrors: res.partialErrors,
        });
        setDetail(res.detail);
        setTimeline(res.timeline);
        setPartialErrors(res.partialErrors);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load PR activity.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pr, onRateLimit]);

  if (!pr) return null;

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
        aria-label={`Pull request #${pr.number}`}
        className="animate-slide-in relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-border bg-surface shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
              <span className="font-mono font-medium">{pr.repoFullName}</span>
              <span className="font-mono text-fg-subtle">#{pr.number}</span>
              <StatusBadge status={pr.status} />
              {resolveJiraTickets(pr.repoFullName, `${pr.title}\n${pr.body ?? ''}`).slice(0, 4).map((ticket) =>
                ticket.url ? (
                  <a
                    key={ticket.key}
                    href={ticket.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open ${ticket.key} in Jira`}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-400 transition-colors hover:bg-sky-500/20"
                  >
                    {ticket.key}
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                  </a>
                ) : null
              )}
            </div>
            <h2 className="mt-1.5 text-lg font-semibold leading-snug text-fg">{pr.title}</h2>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <a
              href={pr.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated transition-colors"
            >
              GitHub
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-elevated hover:text-fg transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-6">
          {/* Metadata strip */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-canvas/70 px-4 py-3 text-xs text-fg-muted">
            <span title={formatDateTime(pr.created_at)}>Opened {timeAgo(pr.created_at)}</span>
            <span title={formatDateTime(pr.updated_at)}>Updated {timeAgo(pr.updated_at)}</span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" />
              {pr.comments} comment{pr.comments === 1 ? '' : 's'}
            </span>
            {detail && (
              <>
                <span className="inline-flex items-center gap-1 font-mono text-fg">
                  <GitBranch className="h-3.5 w-3.5 text-fg-muted" />
                  {detail.headRef} → {detail.baseRef}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <FileCode2 className="h-3.5 w-3.5 text-fg-muted" />
                  {detail.changed_files} files
                  <span className="text-pr-open">+{detail.additions}</span>
                  <span className="text-pr-closed">-{detail.deletions}</span>
                </span>
              </>
            )}
          </div>

          {pr.labels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pr.labels.map((label) => (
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

          {/* Description */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">
              Description
            </h3>
            <div className="rounded-xl border border-border bg-canvas/40 p-4 text-sm text-fg">
              {pr.body?.trim() ? (
                <MarkdownBody text={pr.body} />
              ) : (
                <span className="italic text-fg-subtle">No description provided.</span>
              )}
            </div>
          </section>

          {/* Activity Timeline */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                Activity & Comments {timeline.length > 0 && `(${timeline.length})`}
              </h3>
            </div>

            {!loading && partialErrors.length > 0 && (
              <div className="mb-3 rounded-xl border border-issue/35 bg-issue/10 px-3.5 py-2.5 text-xs text-issue">
                Could not load: {partialErrors.join(', ')}. Showing available data.
              </div>
            )}

            {loading && (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-canvas/40 py-10 text-sm text-fg-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading comments & reviews…
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-pr-closed/35 bg-pr-closed/10 p-4 text-sm text-pr-closed">
                {error}
              </div>
            )}

            {!loading && !error && timeline.length === 0 && (
              <div className="rounded-xl border border-border bg-canvas/40 py-8 text-center text-sm text-fg-muted">
                No comments or reviews yet on this pull request.
              </div>
            )}

            {!loading && timeline.length > 0 && (
              <div className="space-y-3">
                {timeline.map((item) => (
                  <TimelineCard key={item.id} item={item} />
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

function TimelineCard({ item }: { item: TimelineItem }) {
  const isReview = item.kind === 'review';
  const isInline = item.kind === 'review_comment';

  return (
    <div className="rounded-xl border border-border bg-canvas/50 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={item.author.avatar_url}
            alt={item.author.login}
            width={20}
            height={20}
            loading="lazy"
            className="h-5 w-5 rounded-full border border-border"
          />
          <span className="truncate text-xs font-semibold text-fg">{item.author.login}</span>

          {isReview && item.reviewState === 'APPROVED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-pr-open/15 px-2 py-0.5 text-[10px] font-semibold text-pr-open">
              <CheckCircle2 className="h-3 w-3" />
              Approved
            </span>
          )}
          {isReview && item.reviewState === 'CHANGES_REQUESTED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-pr-closed/15 px-2 py-0.5 text-[10px] font-semibold text-pr-closed">
              <XCircle className="h-3 w-3" />
              Changes requested
            </span>
          )}
          {isReview && item.reviewState === 'COMMENTED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-elevated px-2 py-0.5 text-[10px] font-medium text-fg-muted">
              <MessageSquareCode className="h-3 w-3" />
              Reviewed
            </span>
          )}
          {isInline && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/12 px-2 py-0.5 text-[10px] font-medium text-accent">
              <Code2 className="h-3 w-3" />
              Inline comment
            </span>
          )}
        </div>

        <a
          href={item.html_url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-[11px] text-fg-subtle hover:text-accent"
          title={formatDateTime(item.created_at)}
        >
          {timeAgo(item.created_at)}
        </a>
      </div>

      {item.filePath && (
        <div className="mt-2 font-mono text-[11px] text-fg-muted truncate">
          {item.filePath}
        </div>
      )}

      {item.diffHunk && (
        <pre className="mt-1.5 max-h-24 overflow-auto rounded-lg border border-border-subtle bg-surface p-2 font-mono text-[11px] leading-relaxed text-fg-muted">
          {item.diffHunk.split('\n').slice(-4).join('\n')}
        </pre>
      )}

      {item.body?.trim() && (
        <MarkdownBody text={item.body} className="mt-2 text-xs text-fg" />
      )}
    </div>
  );
}

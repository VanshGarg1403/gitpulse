import {
  Bug,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Search,
  Ticket,
  User,
} from 'lucide-react';
import { type CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchJiraTickets,
  JIRA_PRESETS,
  type JiraSearchResult,
  type JiraTicketItem,
  normalizeJiraProjectKey,
  SUPPORTED_JIRA_HOSTS,
} from '../utils/jira';
import { timeAgo } from '../utils/format';
import { handleSpotlightMove } from '../utils/spotlight';

interface JiraViewProps {
  initialHost?: string;
  initialProject?: string;
  onTargetChange: (host: string, project: string) => void;
}

type StatusFilter = 'all' | 'new' | 'indeterminate' | 'done';

export function JiraView({
  initialHost = 'mifosforge.jira.com',
  initialProject = '',
  onTargetChange,
}: JiraViewProps) {
  const [host, setHost] = useState(
    SUPPORTED_JIRA_HOSTS.some((h) => h.host === initialHost) ? initialHost : 'mifosforge.jira.com'
  );
  const [projectInput, setProjectInput] = useState(initialProject);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('new');
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<JiraSearchResult | null>(null);
  const autoRanRef = useRef(false);

  const loadTickets = async (
    nextHost: string,
    rawProject: string,
    opts?: { status?: StatusFilter; unassigned?: boolean; q?: string }
  ) => {
    const project = normalizeJiraProjectKey(rawProject);
    if (!project) {
      setError('Enter a valid Jira project key (e.g. WEB, MIFOSAC, FINERACT, SHIRO).');
      return;
    }
    const nextStatus = opts?.status ?? statusFilter;
    const nextUnassigned = opts?.unassigned ?? onlyUnassigned;

    setLoading(true);
    setError(null);
    setTypeFilter('all');
    setHost(nextHost);
    setProjectInput(project);
    onTargetChange(nextHost, project);

    try {
      const data = await fetchJiraTickets({
        host: nextHost,
        project,
        status: nextStatus,
        onlyUnassigned: nextUnassigned,
        q: opts?.q,
        maxResults: 50,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Jira tickets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoRanRef.current || !initialProject.trim()) return;
    autoRanRef.current = true;
    void loadTickets(host, initialProject);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadTickets(host, projectInput);
  };

  const issueTypes = useMemo(() => {
    if (!result) return [];
    return Array.from(new Set(result.issues.map((i) => i.issueType))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [result]);

  const summary = useMemo(() => {
    if (!result) return { total: 0, open: 0, inProgress: 0, unassigned: 0 };
    let open = 0;
    let inProgress = 0;
    let unassigned = 0;
    for (const issue of result.issues) {
      if (issue.statusCategory === 'new') open++;
      if (issue.statusCategory === 'indeterminate') inProgress++;
      if (!issue.assignee) unassigned++;
    }
    return { total: result.issues.length, open, inProgress, unassigned };
  }, [result]);

  const filteredIssues = useMemo(() => {
    if (!result) return [];
    const q = searchQuery.trim().toLowerCase();
    return result.issues.filter((issue) => {
      if (typeFilter !== 'all' && issue.issueType !== typeFilter) return false;
      if (q) {
        const hay = [
          issue.key,
          issue.summary,
          issue.status,
          issue.issueType,
          issue.assignee ?? 'unassigned',
          issue.reporter ?? '',
          ...issue.labels,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [result, typeFilter, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Hero Card */}
      <section
        onPointerMove={handleSpotlightMove}
        style={
          {
            '--glow-color': '#38bdf8',
            '--glow-color-alt': 'var(--accent)',
          } as CSSProperties
        }
        className="spotlight-card hero-spotlight relative overflow-hidden rounded-3xl border border-border bg-surface/90 p-6 sm:p-8 shadow-xl shadow-black/20"
      >
        <div className="hero-dots pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10">
          <p className="inline-flex items-center gap-2 rounded-full border border-sky-500/35 bg-sky-500/12 px-3 py-1 text-xs font-medium text-sky-400">
            <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            Live Jira Explorer
          </p>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            Browse live open-source Jira tickets.
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-fg-muted">
            Fetch real tickets directly from public Jira trackers like{' '}
            <code className="font-mono text-fg">openMF</code> (WEB, MIFOSAC) and{' '}
            <code className="font-mono text-fg">Apache</code> (FINERACT, SHIRO, KAFKA) — filter by
            status, type, and unassigned issues.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Jira instance"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              className="h-11 cursor-pointer rounded-xl border border-border bg-canvas/90 px-3 text-xs font-medium text-fg focus:border-sky-500 focus:outline-none"
            >
              {SUPPORTED_JIRA_HOSTS.map((h) => (
                <option key={h.host} value={h.host}>
                  {h.label} ({h.host})
                </option>
              ))}
            </select>

            <div className="relative min-w-[160px] flex-1 max-w-[220px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Jira project key"
                autoComplete="off"
                spellCheck={false}
                value={projectInput}
                onChange={(e) => setProjectInput(e.target.value.toUpperCase())}
                placeholder="e.g. WEB, FINERACT"
                className="h-11 w-full rounded-xl border border-border bg-canvas/90 pl-10 pr-4 font-mono text-sm text-fg placeholder:font-sans placeholder:text-fg-subtle focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
              />
            </div>

            <select
              aria-label="Jira ticket status filter"
              value={statusFilter}
              onChange={(e) => {
                const next = e.target.value as StatusFilter;
                setStatusFilter(next);
                if (projectInput.trim()) void loadTickets(host, projectInput, { status: next });
              }}
              className="h-11 cursor-pointer rounded-xl border border-border bg-canvas/90 px-3 text-xs font-medium text-fg focus:border-sky-500 focus:outline-none"
            >
              <option value="new">To Do / Open</option>
              <option value="indeterminate">In Progress</option>
              <option value="done">Done / Closed</option>
              <option value="all">All Statuses</option>
            </select>

            <button
              type="submit"
              disabled={loading || !projectInput.trim()}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-500 px-5 text-sm font-semibold text-white shadow-md shadow-sky-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Load Tickets
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-fg-subtle">Quick load:</span>
            {JIRA_PRESETS.map((preset) => (
              <button
                key={`${preset.host}:${preset.project}`}
                type="button"
                onClick={() => void loadTickets(preset.host, preset.project)}
                className="cursor-pointer rounded-lg border border-border bg-canvas/70 px-2.5 py-1 font-mono text-fg-muted transition hover:border-sky-500/60 hover:text-sky-400"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-pr-closed/35 bg-pr-closed/10 px-4 py-3 text-sm text-pr-closed">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface py-16 text-sm text-fg-muted">
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          Fetching live Jira tickets…
        </div>
      )}

      {!loading && result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Loaded" value={summary.total} tone="text-fg" />
            <StatTile label="To Do / Open" value={summary.open} tone="text-sky-400" />
            <StatTile label="In Progress" value={summary.inProgress} tone="text-issue" />
            <StatTile label="Unassigned" value={summary.unassigned} tone="text-pr-open" />
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter key, summary, assignee, reporter, label…"
                className="h-9 w-full rounded-lg border border-border bg-canvas pl-8 pr-3 text-xs text-fg placeholder:text-fg-subtle focus:border-sky-500 focus:outline-none"
              />
            </div>

            {issueTypes.length > 1 && (
              <select
                aria-label="Filter by Jira issue type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 cursor-pointer rounded-lg border border-border bg-canvas px-2.5 text-xs text-fg focus:border-sky-500 focus:outline-none"
              >
                <option value="all">All types ({issueTypes.length})</option>
                {issueTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}

            <label
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors select-none ${
                onlyUnassigned
                  ? 'border-sky-500/60 bg-sky-500/15 text-fg'
                  : 'border-border bg-canvas text-fg-muted hover:text-fg'
              }`}
            >
              <input
                type="checkbox"
                checked={onlyUnassigned}
                onChange={() => {
                  const next = !onlyUnassigned;
                  setOnlyUnassigned(next);
                  void loadTickets(result.host, result.project, { unassigned: next });
                }}
                className="h-3.5 w-3.5 accent-sky-500"
              />
              Unassigned only
            </label>

            <span className="ml-auto text-[11px] text-fg-subtle">
              Showing {filteredIssues.length} of {result.issues.length}
              {result.total !== null ? ` (${result.total.toLocaleString()} total)` : ''}
            </span>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface py-12 text-center text-sm text-fg-muted">
              No Jira tickets match your filters.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredIssues.map((ticket) => (
                <JiraTicketCard key={ticket.id} ticket={ticket} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface px-4 py-3">
      <p className="text-[11px] font-medium text-fg-subtle">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function JiraTicketCard({ ticket }: { ticket: JiraTicketItem }) {
  const statusCls =
    ticket.statusCategory === 'done'
      ? 'border-pr-merged/35 bg-pr-merged/15 text-pr-merged'
      : ticket.statusCategory === 'indeterminate'
        ? 'border-issue/35 bg-issue/15 text-issue'
        : 'border-sky-500/35 bg-sky-500/12 text-sky-400';

  const typeLower = ticket.issueType.toLowerCase();
  const isBug = typeLower.includes('bug');
  const isDone = ticket.statusCategory === 'done';

  return (
    <a
      href={ticket.url}
      target="_blank"
      rel="noopener noreferrer"
      onPointerMove={handleSpotlightMove}
      style={{ '--glow-color': isBug ? 'var(--pr-closed)' : '#38bdf8' } as CSSProperties}
      className="spotlight-card group block rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-sky-500/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              isBug
                ? 'bg-pr-closed/15 text-pr-closed'
                : isDone
                  ? 'bg-pr-merged/15 text-pr-merged'
                  : 'bg-sky-500/15 text-sky-400'
            }`}
          >
            {isBug ? (
              <Bug className="h-3.5 w-3.5" aria-hidden="true" />
            ) : isDone ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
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

            <h3 className="mt-1.5 text-sm font-semibold leading-snug text-fg transition-colors group-hover:text-sky-400">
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
              <span className={`inline-flex items-center gap-1 ${!ticket.assignee ? 'text-pr-open font-medium' : ''}`}>
                <User className="h-3 w-3" aria-hidden="true" />
                {ticket.assignee ?? 'Unassigned'}
              </span>
              {ticket.reporter && <span>Reporter: {ticket.reporter}</span>}
              {ticket.updated && <span>Updated {timeAgo(ticket.updated)}</span>}
            </div>
          </div>
        </div>

        <ExternalLink
          className="mt-1 h-4 w-4 shrink-0 text-fg-subtle transition-colors group-hover:text-sky-400"
          aria-hidden="true"
        />
      </div>
    </a>
  );
}

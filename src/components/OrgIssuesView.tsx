import {
  Bug,
  CircleDot,
  ExternalLink,
  FolderGit2,
  GitPullRequest,
  KeyRound,
  Loader2,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Ticket,
  User,
} from 'lucide-react';
import { type CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchOrgActiveIssues,
  GitHubApiError,
  verifyIssuesLinkedPrs,
} from '../services/github';
import type { IssueSummary, OrgIssuesResult, RateLimitInfo, ScoredIssue } from '../types/github';
import { getContrastText, normalizeOrgOrRepo, timeAgo } from '../utils/format';
import {
  fetchJiraTickets,
  type JiraPreset,
  type JiraTicketItem,
  mapOrgOrRepoToJira,
} from '../utils/jira';
import { handleSpotlightMove } from '../utils/spotlight';

interface OrgIssuesViewProps {
  initialTarget?: string;
  hasToken: boolean;
  onRateLimit: (info: RateLimitInfo) => void;
  onOpenTokenModal: () => void;
  onTargetChange: (target: string) => void;
  onSelectIssue: (issue: IssueSummary) => void;
}

type IssueSort = 'score' | 'updated' | 'comments';
type SourceFilter = 'all' | 'github' | 'jira';

const SAMPLE_TARGETS = ['openMF', 'apache/fineract', 'Submitty', 'fossasia'];

export function OrgIssuesView({
  initialTarget = '',
  hasToken,
  onRateLimit,
  onOpenTokenModal,
  onTargetChange,
  onSelectIssue,
}: OrgIssuesViewProps) {
  const [input, setInput] = useState(initialTarget);
  const [maxItems, setMaxItems] = useState<100 | 200>(100);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyProgress, setVerifyProgress] = useState<{ done: number; total: number } | null>(null);
  const [verifyNote, setVerifyNote] = useState<string | null>(null);
  const [error, setError] = useState<GitHubApiError | Error | null>(null);
  const [result, setResult] = useState<OrgIssuesResult | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [repoFilter, setRepoFilter] = useState('all');
  const [sortBy, setSortBy] = useState<IssueSort>('score');
  const [highOnly, setHighOnly] = useState(false);
  const [maintainerOnly, setMaintainerOnly] = useState(false);
  const [goodFirstOnly, setGoodFirstOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [hideWithOpenPr, setHideWithOpenPr] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [jiraPresets, setJiraPresets] = useState<JiraPreset[]>([]);
  const [activeJiraPreset, setActiveJiraPreset] = useState<JiraPreset | null>(null);
  const [jiraIssues, setJiraIssues] = useState<JiraTicketItem[]>([]);
  const [jiraLoading, setJiraLoading] = useState(false);
  const [jiraNote, setJiraNote] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const loadJiraForPreset = async (preset: JiraPreset) => {
    setActiveJiraPreset(preset);
    setJiraLoading(true);
    setJiraNote(null);
    try {
      const data = await fetchJiraTickets({
        host: preset.host,
        project: preset.project,
        status: 'new',
        maxResults: 50,
      });
      setJiraIssues(data.issues);
    } catch (err) {
      setJiraIssues([]);
      setJiraNote(err instanceof Error ? err.message : 'Could not load Jira tickets.');
    } finally {
      setJiraLoading(false);
    }
  };

  const applyVerifyResult = (base: OrgIssuesResult, updated: Map<number, ScoredIssue>): OrgIssuesResult => {
    const nextIssues = base.issues
      .map((issue) => updated.get(issue.id) ?? issue)
      .sort((a, b) => b.score - a.score || Date.parse(b.updated_at) - Date.parse(a.updated_at));
    const devCheckedCount = nextIssues.filter((i) => i.devChecked).length;
    return { ...base, issues: nextIssues, devCheckedCount };
  };

  const runVerifyLinkedPrs = async (baseResult: OrgIssuesResult, limit?: number) => {
    const unchecked = baseResult.issues.filter((i) => !i.devChecked && i.linkedOpenPrs.length === 0);
    const batch = typeof limit === 'number' ? unchecked.slice(0, limit) : unchecked;
    if (batch.length === 0) return;

    setVerifying(true);
    setVerifyNote(null);
    setVerifyProgress({ done: 0, total: batch.length });

    try {
      const { updated, stoppedByRateLimit } = await verifyIssuesLinkedPrs(
        batch,
        onRateLimit,
        (done, total) => setVerifyProgress({ done, total })
      );
      if (updated.size > 0) {
        setResult((prev) => (prev && prev.target === baseResult.target ? applyVerifyResult(prev, updated) : prev));
      }
      if (stoppedByRateLimit) {
        setVerifyNote('Paused Dev-tab PR check after hitting GitHub Core API rate limit.');
      }
    } finally {
      setVerifying(false);
      setVerifyProgress(null);
    }
  };

  const runScan = async (raw: string, limit: 100 | 200 = maxItems) => {
    const parsed = normalizeOrgOrRepo(raw);
    if (!parsed) {
      setError(
        new Error('Enter a valid GitHub org (e.g. Submitty) or repo (e.g. facebook/react).')
      );
      return;
    }

    setLoading(true);
    setError(null);
    setVerifyNote(null);
    setJiraNote(null);
    setRepoFilter('all');
    setSourceFilter('all');
    onTargetChange(parsed.value);

    const mappedJira = mapOrgOrRepoToJira(parsed.value);
    setJiraPresets(mappedJira);
    if (mappedJira.length > 0) {
      void loadJiraForPreset(mappedJira[0]);
    } else {
      setActiveJiraPreset(null);
      setJiraIssues([]);
    }

    try {
      const res = await fetchOrgActiveIssues(parsed.value, parsed.isRepo, limit, onRateLimit);
      setResult(res);
      setInput(parsed.value);
      setLoading(false);
      // Automatically verify the top 25 unchecked candidates via GitHub's timeline API when a token is active.
      if (hasToken) {
        void runVerifyLinkedPrs(res, 25);
      }
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load active org issues.'));
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoRanRef.current || !initialTarget.trim()) return;
    autoRanRef.current = true;
    void runScan(initialTarget, maxItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runScan(input, maxItems);
  };

  const summary = useMemo(() => {
    if (!result) return { high: 0, maintainer: 0, noOpenPr: 0, withOpenPr: 0 };
    let high = 0;
    let maintainer = 0;
    let noOpenPr = 0;
    let withOpenPr = 0;
    for (const issue of result.issues) {
      if (issue.likelihood === 'high') high++;
      if (issue.isMaintainerAuthor) maintainer++;
      if (issue.linkedOpenPrs.length > 0) withOpenPr++;
      else noOpenPr++;
    }
    return { high, maintainer, noOpenPr, withOpenPr };
  }, [result]);

  const filteredIssues = useMemo(() => {
    if (!result) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = result.issues.filter((issue) => {
      if (repoFilter !== 'all' && issue.repoFullName !== repoFilter) return false;
      if (hideWithOpenPr && issue.linkedOpenPrs.length > 0) return false;
      if (highOnly && issue.likelihood !== 'high') return false;
      if (maintainerOnly && !issue.isMaintainerAuthor) return false;
      if (unassignedOnly && issue.isAssigned) return false;
      if (
        goodFirstOnly &&
        !issue.signals.includes('Good first issue') &&
        !issue.signals.includes('Help wanted')
      ) {
        return false;
      }
      if (q) {
        const hay = [
          issue.title,
          issue.repoFullName,
          `#${issue.number}`,
          issue.user.login,
          ...issue.labels.map((l) => l.name),
          ...issue.signals,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'updated') {
      sorted.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    } else if (sortBy === 'comments') {
      sorted.sort((a, b) => b.comments - a.comments || b.score - a.score);
    } else {
      sorted.sort(
        (a, b) => b.score - a.score || Date.parse(b.updated_at) - Date.parse(a.updated_at)
      );
    }
    return sorted;
  }, [
    result,
    repoFilter,
    hideWithOpenPr,
    highOnly,
    maintainerOnly,
    goodFirstOnly,
    unassignedOnly,
    searchQuery,
    sortBy,
  ]);

  const filteredJiraIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jiraIssues.filter((ticket) => {
      if (unassignedOnly && ticket.assignee) return false;
      if (q) {
        const hay = [
          ticket.key,
          ticket.summary,
          ticket.status,
          ticket.issueType,
          ticket.assignee ?? 'unassigned',
          ticket.reporter ?? '',
          ...ticket.labels,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jiraIssues, unassignedOnly, searchQuery]);

  const showGithub = sourceFilter === 'all' || sourceFilter === 'github';
  const showJira = (sourceFilter === 'all' || sourceFilter === 'jira') && (jiraPresets.length > 0 || jiraIssues.length > 0);

  const isRateLimit = error instanceof GitHubApiError && error.isRateLimit;
  const isAuthError = error instanceof GitHubApiError && error.isAuthError;

  return (
    <div className="space-y-5">
      {/* Scanner Hero Card */}
      <section
        onPointerMove={handleSpotlightMove}
        style={
          {
            '--glow-color': 'var(--issue)',
            '--glow-color-alt': 'var(--accent)',
          } as CSSProperties
        }
        className="spotlight-card hero-spotlight relative overflow-hidden rounded-3xl border border-border bg-surface/90 p-6 sm:p-8 shadow-xl shadow-black/20"
      >
        <div className="hero-dots pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10">
          <p className="inline-flex items-center gap-2 rounded-full border border-issue/35 bg-issue/12 px-3 py-1 text-xs font-medium text-issue">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Active Issue Finder
          </p>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            Find issues likely to get merged.
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-fg-muted">
            Enter a GitHub organization or <code className="font-mono text-fg">owner/repo</code> to
            rank active open issues from maintainers and contributors, cross-checked against open
            PRs so issues someone already started are filtered out.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="GitHub organization or repository"
                autoComplete="off"
                spellCheck={false}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="e.g. Submitty or openMF/web-app"
                className="h-11 w-full rounded-xl border border-border bg-canvas/90 pl-10 pr-4 text-sm text-fg placeholder:text-fg-subtle focus:border-issue focus:outline-none focus:ring-2 focus:ring-issue/25"
              />
            </div>

            <select
              aria-label="Number of open issues to scan"
              value={maxItems}
              onChange={(e) => setMaxItems(Number(e.target.value) as 100 | 200)}
              className="h-11 cursor-pointer rounded-xl border border-border bg-canvas/90 px-3 text-xs font-medium text-fg focus:border-issue focus:outline-none"
            >
              <option value={100}>Latest 100 issues (2 calls)</option>
              <option value={200}>Latest 200 issues (4 calls)</option>
            </select>

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 text-sm font-semibold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Scan Issues
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-fg-subtle">Try:</span>
            {SAMPLE_TARGETS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setInput(sample);
                  void runScan(sample, maxItems);
                }}
                className="cursor-pointer rounded-lg border border-border bg-canvas/70 px-2.5 py-1 font-mono text-fg-muted transition hover:border-issue/60 hover:text-fg"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Error banner */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pr-closed/35 bg-pr-closed/10 px-4 py-3 text-sm text-pr-closed">
          <span>{error.message}</span>
          {(isRateLimit || isAuthError || !hasToken) && (
            <button
              type="button"
              onClick={onOpenTokenModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-pr-closed/40 bg-surface px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-elevated"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {hasToken ? 'Update Token' : 'Add Free Token'}
            </button>
          )}
        </div>
      )}

      {/* Loading state */}
      {loading && (
        <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface py-16 text-sm text-fg-muted">
          <Loader2 className="h-5 w-5 animate-spin text-issue" />
          Scanning active open issues…
        </div>
      )}

      {/* Results */}
      {!loading && result && (
        <div className="space-y-4">
          {/* Summary strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard label="High chance" value={summary.high} tone="text-emerald-400" />
            <SummaryCard label="No open PR found" value={summary.noOpenPr} tone="text-accent" />
            {jiraPresets.length > 0 ? (
              <SummaryCard label={`Jira (${activeJiraPreset?.project ?? ''})`} value={jiraIssues.length} tone="text-sky-400" />
            ) : (
              <SummaryCard label="Maintainer-authored" value={summary.maintainer} tone="text-pr-merged" />
            )}
            <SummaryCard label="Has open PR" value={summary.withOpenPr} tone="text-pr-closed" />
          </div>

          {/* Source & Jira project bar (shown automatically for Jira-backed orgs like openMF & Apache) */}
          {jiraPresets.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-500/25 bg-surface px-3.5 py-2.5 text-xs">
              <div className="inline-flex rounded-lg border border-border bg-canvas p-0.5 font-medium">
                {([
                  { key: 'all', label: `All (${filteredIssues.length + filteredJiraIssues.length})` },
                  { key: 'github', label: `GitHub (${filteredIssues.length})` },
                  { key: 'jira', label: `Jira (${filteredJiraIssues.length})` },
                ] as const).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSourceFilter(tab.key)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                      sourceFilter === tab.key
                        ? tab.key === 'jira'
                          ? 'bg-sky-500 text-white shadow-xs'
                          : 'bg-accent text-accent-fg shadow-xs'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] text-sky-400">
                  <Ticket className="h-3 w-3" aria-hidden="true" />
                  Jira board:
                </span>
                {jiraPresets.map((preset) => {
                  const isActive =
                    activeJiraPreset?.host === preset.host &&
                    activeJiraPreset?.project === preset.project;
                  return (
                    <button
                      key={`${preset.host}:${preset.project}`}
                      type="button"
                      onClick={() => void loadJiraForPreset(preset)}
                      className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                        isActive
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-400'
                          : 'border-border bg-canvas text-fg-muted hover:border-sky-500/40 hover:text-fg'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                {jiraLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />}
              </div>
              {jiraNote && <p className="w-full text-[11px] text-issue">{jiraNote}</p>}
            </div>
          )}

          {/* Filter & sort bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter title, repo, #number, author, label…"
                className="h-9 w-full rounded-lg border border-border bg-canvas pl-8 pr-3 text-xs text-fg placeholder:text-fg-subtle focus:border-issue focus:outline-none"
              />
            </div>

            {result.repos.length > 1 && (
              <div className="relative inline-flex items-center">
                <FolderGit2 className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-fg-subtle" />
                <select
                  aria-label="Filter by repository"
                  value={repoFilter}
                  onChange={(e) => setRepoFilter(e.target.value)}
                  className="h-9 cursor-pointer rounded-lg border border-border bg-canvas pl-8 pr-2.5 text-xs text-fg focus:border-issue focus:outline-none"
                >
                  <option value="all">All repos ({result.repos.length})</option>
                  {result.repos.map((repo) => (
                    <option key={repo} value={repo}>
                      {repo}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <select
              aria-label="Sort issues"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as IssueSort)}
              className="h-9 cursor-pointer rounded-lg border border-border bg-canvas px-2.5 text-xs text-fg focus:border-issue focus:outline-none"
            >
              <option value="score">Sort: Best chance</option>
              <option value="updated">Sort: Most recent</option>
              <option value="comments">Sort: Most discussed</option>
            </select>

            <div className="flex w-full flex-wrap items-center gap-2 pt-1 text-xs">
              <FilterToggle
                checked={hideWithOpenPr}
                onToggle={() => setHideWithOpenPr((v) => !v)}
                label={`Hide with open PR (${summary.withOpenPr})`}
              />
              <FilterToggle checked={highOnly} onToggle={() => setHighOnly((v) => !v)} label="High chance only" />
              <FilterToggle
                checked={maintainerOnly}
                onToggle={() => setMaintainerOnly((v) => !v)}
                label="Maintainer-authored"
              />
              <FilterToggle
                checked={goodFirstOnly}
                onToggle={() => setGoodFirstOnly((v) => !v)}
                label="Good first issue / Help wanted"
              />
              <FilterToggle
                checked={unassignedOnly}
                onToggle={() => setUnassignedOnly((v) => !v)}
                label="Unassigned only"
              />
              {result.issues.some((i) => !i.devChecked && i.linkedOpenPrs.length === 0) && (
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void runVerifyLinkedPrs(result, hasToken ? undefined : 15)}
                  title="Checks each issue's GitHub timeline (Development sidebar) to catch linked open PRs outside the Search window"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/12 px-2.5 py-1 font-medium text-accent transition hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {verifying ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3 w-3" />
                  )}
                  {verifying && verifyProgress
                    ? `Checking Dev tab ${verifyProgress.done}/${verifyProgress.total}…`
                    : hasToken
                      ? 'Verify all linked PRs'
                      : 'Verify top 15 linked PRs'}
                </button>
              )}
              <span className="ml-auto text-[11px] text-fg-subtle">
                Showing {filteredIssues.length} of {result.scannedCount} issues
                {result.openPrsChecked > 0
                  ? ` · checked ${result.openPrsChecked} open PRs`
                  : ' · open PR check skipped (rate limit)'}
                {result.totalOpenPrsFound > result.openPrsChecked
                  ? ` of ${result.totalOpenPrsFound.toLocaleString()}`
                  : ''}
                {(result.devCheckedCount ?? 0) > 0
                  ? ` · dev-checked ${result.devCheckedCount}`
                  : ''}
              </span>
            </div>
            {verifyNote && (
              <p className="w-full text-[11px] text-issue">{verifyNote}</p>
            )}
          </div>

          {/* Issue & Jira ticket cards */}
          {(!showGithub || filteredIssues.length === 0) &&
          (!showJira || filteredJiraIssues.length === 0) &&
          !jiraLoading ? (
            <div className="rounded-2xl border border-border bg-surface py-12 text-center text-sm text-fg-muted">
              No issues match your current filters.
            </div>
          ) : (
            <div className="space-y-2.5">
              {showGithub &&
                filteredIssues.map((issue) => (
                  <ScoredIssueCard
                    key={issue.id}
                    issue={issue}
                    onSelect={() => onSelectIssue(issue)}
                  />
                ))}

              {showJira && filteredJiraIssues.length > 0 && (
                <>
                  {showGithub && filteredIssues.length > 0 && (
                    <div className="flex items-center gap-2 pt-3 pb-1 text-xs font-semibold text-sky-400">
                      <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                      Jira Tickets ({activeJiraPreset?.project})
                    </div>
                  )}
                  {filteredJiraIssues.map((ticket) => (
                    <JiraTicketRow key={ticket.id} ticket={ticket} />
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface px-4 py-3">
      <p className="text-[11px] font-medium text-fg-subtle">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function FilterToggle({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors select-none ${
        checked
          ? 'border-issue/60 bg-issue/15 text-fg'
          : 'border-border bg-canvas text-fg-muted hover:border-border/80 hover:text-fg'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="h-3.5 w-3.5 accent-amber-500"
      />
      <span>{label}</span>
    </label>
  );
}

function ScoredIssueCard({ issue, onSelect }: { issue: ScoredIssue; onSelect: () => void }) {
  const likelihoodCls =
    issue.likelihood === 'high'
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
      : issue.likelihood === 'medium'
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
        : 'border-border bg-surface-elevated text-fg-subtle';

  const likelihoodLabel =
    issue.likelihood === 'high' ? 'High' : issue.likelihood === 'medium' ? 'Medium' : 'Low';

  return (
    <div
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      role="button"
      tabIndex={0}
      onPointerMove={handleSpotlightMove}
      className="spotlight-card group cursor-pointer rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-issue/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-issue/12 text-issue">
            <CircleDot className="h-4 w-4" aria-hidden="true" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
              <span className="font-mono font-medium text-fg-muted">{issue.repoFullName}</span>
              <span className="font-mono">#{issue.number}</span>
              <span>by @{issue.user.login}</span>
              {issue.isMaintainerAuthor && (
                <span className="rounded-full border border-pr-merged/40 bg-pr-merged/15 px-1.5 py-0.2 text-[10px] font-semibold text-pr-merged">
                  {issue.authorAssociation}
                </span>
              )}
              {!issue.isMaintainerAuthor && issue.isContributorAuthor && (
                <span className="rounded-full border border-accent/35 bg-accent/12 px-1.5 py-0.2 text-[10px] font-semibold text-accent">
                  Contributor
                </span>
              )}
            </div>

            <h3 className="mt-1 text-sm font-semibold leading-snug text-fg group-hover:text-issue transition-colors">
              {issue.title}
            </h3>

            {/* Labels */}
            {issue.labels.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {issue.labels.slice(0, 6).map((label) => (
                  <span
                    key={label.id}
                    style={{
                      backgroundColor: `#${label.color}`,
                      color: getContrastText(label.color),
                    }}
                    className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                  >
                    {label.name}
                  </span>
                ))}
              </div>
            )}

            {/* Signals & meta */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-fg-subtle">
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="h-3 w-3" aria-hidden="true" />
                {issue.comments}
              </span>
              {issue.reactionsCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                  {issue.reactionsCount}
                </span>
              )}
              <span>Updated {timeAgo(issue.updated_at)}</span>

              {issue.signals
                .filter((s) => s !== 'Maintainer' && s !== 'Contributor')
                .map((sig) => (
                  <span
                    key={sig}
                    className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.2 text-[10px] font-medium text-emerald-400"
                  >
                    {sig}
                  </span>
                ))}

              {issue.devChecked && issue.linkedOpenPrs.length === 0 && (
                <span
                  title="Verified against GitHub issue timeline (no open linked PR found)"
                  className="inline-flex items-center gap-0.5 rounded-md border border-accent/30 bg-accent/10 px-1.5 py-0.2 text-[10px] font-medium text-accent"
                >
                  <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                  Verified
                </span>
              )}

              {issue.redFlags
                .filter((flag) => flag !== 'Has open PR')
                .map((flag) => (
                  <span
                    key={flag}
                    className="rounded-md border border-pr-closed/30 bg-pr-closed/10 px-1.5 py-0.2 text-[10px] font-medium text-pr-closed"
                  >
                    {flag}
                  </span>
                ))}

              {issue.linkedOpenPrs.map((pr) => (
                <a
                  key={`${pr.repoFullName}#${pr.number}`}
                  href={pr.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title={`Open PR by @${pr.authorLogin}: ${pr.title}`}
                  className="inline-flex items-center gap-1 rounded-md border border-pr-closed/40 bg-pr-closed/15 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-pr-closed hover:bg-pr-closed/25"
                >
                  <GitPullRequest className="h-2.5 w-2.5" aria-hidden="true" />
                  PR #{pr.number}
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <span
            title={`Merge-likelihood score: ${issue.score}/100`}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${likelihoodCls}`}
          >
            {likelihoodLabel}
            <span className="opacity-75">{issue.score}</span>
          </span>

          <a
            href={issue.html_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Open issue #${issue.number} on GitHub`}
            className="rounded-lg p-1.5 text-fg-subtle hover:bg-surface-elevated hover:text-fg transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}

function JiraTicketRow({ ticket }: { ticket: JiraTicketItem }) {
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

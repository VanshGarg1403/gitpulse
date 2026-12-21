import {
  Bell,
  Bookmark,
  CheckCheck,
  CircleDot,
  ExternalLink,
  FolderGit2,
  GitPullRequest,
  LayoutList,
  Loader2,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityPanel } from './components/ActivityPanel';
import { IssueCard } from './components/IssueCard';
import { IssueDetailDrawer } from './components/IssueDetailDrawer';
import { PrCard } from './components/PrCard';
import { PrDetailDrawer } from './components/PrDetailDrawer';
import { StatsBar, type StatusFilter } from './components/StatsBar';
import { usePrTracker } from './hooks/usePrTracker';
import { GitHubApiError } from './services/github';
import type { IssueSummary, PollIntervalMs, PullRequestSummary } from './types/github';
import { formatCountdown, timeAgo } from './utils/format';
import { loadTheme, saveTheme } from './utils/storage';

type SortOption = 'updated' | 'newest' | 'comments' | 'unread';
type ViewMode = 'list' | 'repos';
type SectionTab = 'prs' | 'issues';
type IssueStateFilter = 'all' | 'open' | 'closed';

export default function App() {
  const tracker = usePrTracker();

  const [inputUser, setInputUser] = useState('');
  const [activeSection, setActiveSection] = useState<SectionTab>('prs');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [issueStateFilter, setIssueStateFilter] = useState<IssueStateFilter>('all');
  const [repoFilter, setRepoFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updated');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedPr, setSelectedPr] = useState<PullRequestSummary | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<IssueSummary | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const initializedFromUrl = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveTheme(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#090d16' : '#f8fafc');
    }
  }, [theme]);

  // Restore ?user= & ?tab= from URL once on initial load
  useEffect(() => {
    if (initializedFromUrl.current) return;
    initializedFromUrl.current = true;
    const params = new URLSearchParams(window.location.search);
    const urlUser = params.get('user')?.trim();
    const urlTab = params.get('tab');
    if (urlTab === 'issues' || urlTab === 'prs') {
      setActiveSection(urlTab);
    }
    if (urlUser) {
      setInputUser(urlUser);
      void tracker.loadProfile(urlUser);
    }
  }, [tracker]);

  // Keep URL synced with active profile & tab for shareable links
  useEffect(() => {
    if (!tracker.user || tracker.isDemo) return;
    const params = new URLSearchParams(window.location.search);
    params.set('user', tracker.user.login);
    params.set('tab', activeSection);
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', nextUrl);
  }, [tracker.user, tracker.isDemo, activeSection]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputUser.trim()) return;
    setActiveSection('prs');
    setStatusFilter('all');
    setIssueStateFilter('all');
    setRepoFilter('all');
    setSearchQuery('');
    void tracker.loadProfile(inputUser);
  };

  const handleSelectPr = (pr: PullRequestSummary) => {
    setSelectedPr(pr);
    tracker.markPrRead(pr.id);
  };

  const handleOpenPrById = (prId: number) => {
    const found = tracker.prs.find((p) => p.id === prId);
    if (found) handleSelectPr(found);
  };

  const stats = useMemo(() => {
    let open = 0;
    let merged = 0;
    let closed = 0;
    let draft = 0;
    const repos = new Set<string>();
    for (const pr of tracker.prs) {
      repos.add(pr.repoFullName);
      if (pr.status === 'open') open++;
      else if (pr.status === 'merged') merged++;
      else if (pr.status === 'closed') closed++;
      else if (pr.status === 'draft') draft++;
    }
    return {
      total: tracker.prs.length,
      open,
      merged,
      closed,
      draft,
      repos: repos.size,
      repoList: Array.from(repos).sort((a, b) => a.localeCompare(b)),
    };
  }, [tracker.prs]);

  const filteredPrs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tracker.prs.filter((pr) => {
      if (statusFilter === 'unread' && !tracker.unreadMap[pr.id]) return false;
      if (statusFilter !== 'all' && statusFilter !== 'unread' && pr.status !== statusFilter) {
        return false;
      }
      if (repoFilter !== 'all' && pr.repoFullName !== repoFilter) return false;
      if (q) {
        const haystack = `${pr.title} ${pr.repoFullName} #${pr.number} ${pr.labels.map((l) => l.name).join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'unread') {
        const au = tracker.unreadMap[a.id] ? 1 : 0;
        const bu = tracker.unreadMap[b.id] ? 1 : 0;
        if (bu !== au) return bu - au;
      }
      if (sortBy === 'comments') return b.comments - a.comments;
      if (sortBy === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [tracker.prs, tracker.unreadMap, statusFilter, repoFilter, searchQuery, sortBy]);

  const issueRepoList = useMemo(() => {
    const repos = new Set<string>();
    for (const issue of tracker.issues) repos.add(issue.repoFullName);
    return Array.from(repos).sort((a, b) => a.localeCompare(b));
  }, [tracker.issues]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tracker.issues.filter((issue) => {
      if (issueStateFilter !== 'all' && issue.state !== issueStateFilter) return false;
      if (repoFilter !== 'all' && issue.repoFullName !== repoFilter) return false;
      if (q) {
        const haystack = `${issue.title} ${issue.repoFullName} #${issue.number} ${issue.labels.map((l) => l.name).join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'comments') return b.comments - a.comments;
      if (sortBy === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [tracker.issues, issueStateFilter, repoFilter, searchQuery, sortBy]);

  const groupedIssuesByRepo = useMemo(() => {
    const map = new Map<string, IssueSummary[]>();
    for (const issue of filteredIssues) {
      const existing = map.get(issue.repoFullName) ?? [];
      existing.push(issue);
      map.set(issue.repoFullName, existing);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredIssues]);

  const activeRepoList = activeSection === 'issues' ? issueRepoList : stats.repoList;

  const groupedByRepo = useMemo(() => {
    const map = new Map<string, PullRequestSummary[]>();
    for (const pr of filteredPrs) {
      const existing = map.get(pr.repoFullName) ?? [];
      existing.push(pr);
      map.set(pr.repoFullName, existing);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const aUnread = a[1].filter((p) => tracker.unreadMap[p.id]).length;
      const bUnread = b[1].filter((p) => tracker.unreadMap[p.id]).length;
      if (bUnread !== aUnread) return bUnread - aUnread;
      return b[1].length - a[1].length;
    });
  }, [filteredPrs, tracker.unreadMap]);

  const rateLimitWarning = tracker.error instanceof GitHubApiError && tracker.error.isRateLimit;

  return (
    <div className="app-canvas min-h-screen bg-canvas text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-fg"
      >
        Skip to content
      </a>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg shadow-xs">
              <GitPullRequest className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h1 translate="no" className="text-sm font-bold tracking-tight text-fg">
                GitPulse
              </h1>
              <p className="text-[11px] text-fg-subtle">PR &amp; Issue Tracker</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex w-full max-w-md flex-1 items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                type="text"
                name="github-username"
                aria-label="GitHub username"
                autoComplete="off"
                spellCheck={false}
                value={inputUser}
                onChange={(e) => setInputUser(e.target.value)}
                placeholder="GitHub username (e.g. torvalds)…"
                className="w-full rounded-lg border border-border bg-canvas py-1.5 pr-3 pl-9 text-sm text-fg placeholder:text-fg-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </div>
            <button
              type="submit"
              disabled={tracker.loading || !inputUser.trim()}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {tracker.loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Track'}
            </button>
          </form>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActivityOpen(true)}
              aria-label="Open updates timeline"
              className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-fg transition-colors duration-150 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Updates Timeline"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Updates</span>
              {tracker.unreadCount > 0 && (
                <span className="rounded-full bg-accent px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums text-accent-fg">
                  {tracker.unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-canvas text-fg-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        {/* Watchlist quick-switch bar */}
        {tracker.watchlist.length > 0 && (
          <section
            aria-label="Watchlist"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5"
          >
            <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
              <Bookmark className="h-3.5 w-3.5 text-accent" />
              Watchlist
            </span>
            {tracker.watchlist.map((entry) => {
              const isActive =
                !tracker.isDemo &&
                tracker.user?.login.toLowerCase() === entry.login.toLowerCase();
              return (
                <div
                  key={entry.login}
                  className={`group inline-flex items-center rounded-full border pl-1 pr-1.5 py-0.5 text-xs transition-colors ${
                    isActive
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-border bg-canvas text-fg-muted hover:border-accent/60 hover:text-fg'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setInputUser(entry.login);
                      setStatusFilter('all');
                      setRepoFilter('all');
                      setSearchQuery('');
                      void tracker.loadProfile(entry.login);
                    }}
                    className="inline-flex items-center gap-1.5 pr-1 font-mono"
                    title={`Check @${entry.login}'s PRs`}
                  >
                    <img
                      src={entry.avatar_url}
                      alt={entry.login}
                      className="h-4.5 w-4.5 rounded-full border border-border-subtle"
                    />
                    <span>@{entry.login}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => tracker.removeWatchlistUser(entry.login)}
                    aria-label={`Remove @${entry.login} from watchlist`}
                    title={`Remove @${entry.login}`}
                    className="rounded-full p-0.5 text-fg-subtle hover:bg-surface-elevated hover:text-pr-closed transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {/* Error Banner */}
        {tracker.error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pr-closed/40 bg-pr-closed/10 px-4 py-3 text-sm text-pr-closed">
            <div>
              <p className="font-medium">{tracker.error.message}</p>
              {rateLimitWarning && tracker.error instanceof GitHubApiError && tracker.error.resetAt && (
                <p className="mt-0.5 text-xs opacity-90">
                  Rate limit resets at{' '}
                  {new Date(tracker.error.resetAt * 1000).toLocaleTimeString()}.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={tracker.loadDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Try Demo Mode
            </button>
          </div>
        )}

        {/* Empty / Welcome state — editorial command-center layout */}
        {!tracker.user && !tracker.loading && (
          <section className="rounded-2xl border border-border bg-surface p-6 sm:p-10">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Live GitHub PR &amp; issue monitor
              </p>

              <h2 className="mt-4 text-3xl font-bold tracking-tight text-fg sm:text-4xl">
                Every pull request and issue from any public GitHub profile.
              </h2>

              <p className="mt-3 max-w-xl text-sm leading-relaxed text-fg-muted sm:text-base">
                Track repositories, review statuses, new comments, and issues raised in one fast
                browser dashboard. Save profiles to your watchlist for one-click checks.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={tracker.loadDemo}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Load Demo Profile
                </button>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-fg-subtle">Quick try:</span>
                  {['torvalds', 'gaearon', 'sindresorhus'].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setInputUser(sample);
                        void tracker.loadProfile(sample);
                      }}
                      className="cursor-pointer rounded-md border border-border bg-canvas px-2.5 py-1.5 font-mono text-fg-muted transition-colors duration-150 hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      @{sample}
                    </button>
                  ))}
                </div>
              </div>

              {tracker.recentUsers.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-4 text-xs">
                  <span className="text-fg-subtle">Recent:</span>
                  {tracker.recentUsers.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setInputUser(u);
                        void tracker.loadProfile(u);
                      }}
                      className="cursor-pointer rounded-md border border-border-subtle bg-canvas px-2.5 py-1 font-mono text-fg-muted transition-colors duration-150 hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      @{u}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Active profile dashboard */}
        {tracker.user && (
          <>
            {/* Profile card & polling bar */}
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
              <div className="flex min-w-0 items-center gap-3.5">
                <img
                  src={tracker.user.avatar_url}
                  alt={tracker.user.login}
                  width={48}
                  height={48}
                  className="h-12 w-12 shrink-0 rounded-full border border-border"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-fg">
                      {tracker.user.name || tracker.user.login}
                    </h2>
                    <a
                      href={tracker.user.html_url}
                      target="_blank"
                      rel="noreferrer"
                      translate="no"
                      className="inline-flex items-center gap-1 font-mono text-xs text-fg-muted hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      @{tracker.user.login}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    {tracker.isDemo && (
                      <span className="rounded-full bg-issue/15 px-2 py-0.5 text-[10px] font-semibold text-issue">
                        DEMO
                      </span>
                    )}
                  </div>
                  {tracker.user.bio && (
                    <p className="mt-0.5 max-w-xl truncate text-xs text-fg-muted">
                      {tracker.user.bio}
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-fg-subtle tabular-nums">
                    <span>{tracker.totalCount} total PRs</span>
                    <span className="inline-flex items-center gap-1 text-issue">
                      <CircleDot className="h-2.5 w-2.5" aria-hidden="true" />
                      {tracker.issuesTotalCount} issues raised
                    </span>
                    {tracker.lastSyncedAt && <span>Synced {timeAgo(tracker.lastSyncedAt)}</span>}
                    {tracker.coreRate && (
                      <span title="GitHub unauthenticated REST API quota">
                        API {tracker.coreRate.remaining}/{tracker.coreRate.limit}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!tracker.isDemo && tracker.user && (
                  <button
                    type="button"
                    onClick={() => tracker.toggleWatchlist(tracker.user!)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      tracker.isWatchlisted(tracker.user.login)
                        ? 'border-accent/50 bg-accent/12 text-accent hover:bg-accent/20'
                        : 'border-border bg-canvas text-fg-muted hover:border-accent/50 hover:text-fg'
                    }`}
                    title={
                      tracker.isWatchlisted(tracker.user.login)
                        ? 'Remove from watchlist'
                        : 'Save profile to watchlist for one-click checks'
                    }
                  >
                    <Bookmark
                      className={`h-3.5 w-3.5 ${
                        tracker.isWatchlisted(tracker.user.login) ? 'fill-current' : ''
                      }`}
                    />
                    {tracker.isWatchlisted(tracker.user.login) ? 'Watchlisted' : 'Watchlist'}
                  </button>
                )}

                {tracker.unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={tracker.markAllRead}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:text-fg transition-colors"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}

                <div className="flex items-center rounded-lg border border-border bg-canvas px-2 py-1 text-xs">
                  <span className="mr-1.5 text-fg-subtle">Auto-poll:</span>
                  <select
                    value={tracker.pollInterval}
                    onChange={(e) => tracker.setPollInterval(Number(e.target.value) as PollIntervalMs)}
                    className="bg-transparent font-medium text-fg focus:outline-none"
                  >
                    <option value={0}>Off</option>
                    <option value={60_000}>1m</option>
                    <option value={120_000}>2m</option>
                    <option value={300_000}>5m</option>
                    <option value={600_000}>10m</option>
                  </select>
                  {tracker.pollInterval > 0 && !tracker.isDemo && tracker.nextPollInSec > 0 && (
                    <span className="ml-2 font-mono text-[11px] text-fg-subtle">
                      ({formatCountdown(tracker.nextPollInSec)})
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={tracker.refresh}
                  disabled={tracker.refreshing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated disabled:opacity-50 transition-colors"
                  title={tracker.isDemo ? 'Simulate a new PR update' : 'Refresh PRs now'}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${tracker.refreshing ? 'animate-spin' : ''}`} />
                  {tracker.isDemo ? 'Simulate Update' : 'Refresh'}
                </button>
              </div>
            </section>

            {/* KPI Summary Bar */}
            <StatsBar
              total={stats.total}
              open={stats.open}
              merged={stats.merged}
              closed={stats.closed}
              draft={stats.draft}
              repos={stats.repos}
              unread={tracker.unreadCount}
              issuesTotal={tracker.issuesTotalCount}
              activeSection={activeSection}
              activeFilter={statusFilter}
              onSelectFilter={(filter) => {
                setActiveSection('prs');
                setStatusFilter(filter);
                setRepoFilter('all');
              }}
              onSelectIssues={() => {
                setActiveSection('issues');
                setRepoFilter('all');
              }}
            />

            {/* Pull Requests / Issues section switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('prs');
                    setRepoFilter('all');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition-colors duration-150 ${
                    activeSection === 'prs'
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  <GitPullRequest className="h-3.5 w-3.5" aria-hidden="true" />
                  Pull Requests
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                      activeSection === 'prs' ? 'bg-black/15 text-accent-fg' : 'bg-surface-elevated text-fg-muted'
                    }`}
                  >
                    {tracker.prs.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('issues');
                    setRepoFilter('all');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition-colors duration-150 ${
                    activeSection === 'issues'
                      ? 'bg-issue text-slate-950 shadow-xs'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
                  Issues Raised
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                      activeSection === 'issues' ? 'bg-black/15 text-slate-950' : 'bg-surface-elevated text-fg-muted'
                    }`}
                  >
                    {tracker.issuesTotalCount}
                  </span>
                </button>
              </div>

              {activeSection === 'issues' && (
                <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs">
                  {(['all', 'open', 'closed'] as IssueStateFilter[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setIssueStateFilter(st)}
                      className={`rounded-md px-2.5 py-1 font-medium capitalize transition-colors ${
                        issueStateFilter === st
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter & View toolbar */}
            <section className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[260px]">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter title, repo, #number, label…"
                    className="w-full rounded-lg border border-border bg-surface py-1.5 pr-3 pl-8 text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <select
                  value={repoFilter}
                  onChange={(e) => setRepoFilter(e.target.value)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-fg focus:border-accent focus:outline-none max-w-[220px]"
                >
                  <option value="all">All repos ({activeRepoList.length})</option>
                  {activeRepoList.map((repo) => (
                    <option key={repo} value={repo}>
                      {repo}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
                >
                  <option value="updated">Sort: Recently updated</option>
                  {activeSection === 'prs' && <option value="unread">Sort: Unread first</option>}
                  <option value="comments">Sort: Most commented</option>
                  <option value="newest">Sort: Newest</option>
                </select>
              </div>

              <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    viewMode === 'list' ? 'bg-accent/15 text-accent' : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  List
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('repos')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    viewMode === 'repos' ? 'bg-accent/15 text-accent' : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  <FolderGit2 className="h-3.5 w-3.5" />
                  By Repo
                </button>
              </div>
            </section>

            {/* PRs or Issues list / repo groups */}
            {activeSection === 'prs' ? (
              <>
                {filteredPrs.length === 0 ? (
                  <div className="rounded-xl border border-border bg-surface py-12 text-center text-sm text-fg-muted">
                    No pull requests match your current filters.
                  </div>
                ) : viewMode === 'list' ? (
                  <div className="space-y-2.5">
                    {filteredPrs.map((pr) => (
                      <PrCard
                        key={pr.id}
                        pr={pr}
                        unread={tracker.unreadMap[pr.id]}
                        onSelect={handleSelectPr}
                        onMarkRead={tracker.markPrRead}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {groupedByRepo.map(([repo, repoPrs]) => {
                      const repoUnread = repoPrs.filter((p) => tracker.unreadMap[p.id]).length;
                      return (
                        <section key={repo} className="space-y-2.5">
                          <div className="flex items-center justify-between border-b border-border pb-2">
                            <div className="flex items-center gap-2">
                              <FolderGit2 className="h-4 w-4 text-fg-muted" />
                              <a
                                href={`https://github.com/${repo}`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-sm font-semibold text-fg hover:text-accent"
                              >
                                {repo}
                              </a>
                              <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                                {repoPrs.length}
                              </span>
                              {repoUnread > 0 && (
                                <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                                  {repoUnread} unread
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="space-y-2">
                            {repoPrs.map((pr) => (
                              <PrCard
                                key={pr.id}
                                pr={pr}
                                unread={tracker.unreadMap[pr.id]}
                                showRepo={false}
                                onSelect={handleSelectPr}
                                onMarkRead={tracker.markPrRead}
                              />
                            ))}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}

                {tracker.hasMore && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => void tracker.loadMore()}
                      disabled={tracker.loadingMore}
                      className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-fg hover:bg-surface-elevated disabled:opacity-50"
                    >
                      {tracker.loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Load more PRs ({tracker.prs.length} / {tracker.totalCount})
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                {filteredIssues.length === 0 ? (
                  <div className="rounded-xl border border-border bg-surface py-12 text-center text-sm text-fg-muted">
                    {tracker.issues.length === 0
                      ? 'No issues found for this profile.'
                      : 'No issues match your current filters.'}
                  </div>
                ) : viewMode === 'list' ? (
                  <div className="space-y-2.5">
                    {filteredIssues.map((issue) => (
                      <IssueCard
                        key={issue.id}
                        issue={issue}
                        onSelect={setSelectedIssue}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {groupedIssuesByRepo.map(([repo, repoIssues]) => (
                      <section key={repo} className="space-y-2.5">
                        <div className="flex items-center justify-between border-b border-border pb-2">
                          <div className="flex items-center gap-2">
                            <FolderGit2 className="h-4 w-4 text-fg-muted" />
                            <a
                              href={`https://github.com/${repo}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-sm font-semibold text-fg hover:text-accent"
                            >
                              {repo}
                            </a>
                            <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                              {repoIssues.length}
                            </span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {repoIssues.map((issue) => (
                            <IssueCard
                              key={issue.id}
                              issue={issue}
                              showRepo={false}
                              onSelect={setSelectedIssue}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}

                {tracker.hasMoreIssues && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => void tracker.loadMoreIssues()}
                      disabled={tracker.loadingMoreIssues}
                      className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-fg hover:bg-surface-elevated disabled:opacity-50"
                    >
                      {tracker.loadingMoreIssues && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Load more issues ({tracker.issues.length} / {tracker.issuesTotalCount})
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>

      <PrDetailDrawer
        pr={selectedPr}
        isDemo={tracker.isDemo}
        onClose={() => setSelectedPr(null)}
        onRateLimit={tracker.handleRateLimit}
      />

      <IssueDetailDrawer
        issue={selectedIssue}
        isDemo={tracker.isDemo}
        onClose={() => setSelectedIssue(null)}
        onRateLimit={tracker.handleRateLimit}
      />

      <ActivityPanel
        open={activityOpen}
        events={tracker.events}
        unreadCount={tracker.unreadCount}
        onClose={() => setActivityOpen(false)}
        onOpenPr={handleOpenPrById}
        onMarkAllRead={tracker.markAllRead}
        onClearEvents={tracker.clearEvents}
      />
    </div>
  );
}

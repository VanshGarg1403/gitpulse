import {
  Bell,
  Bookmark,
  Check,
  CheckCheck,
  ChevronDown,
  CircleDot,
  Download,
  ExternalLink,
  FolderGit2,
  GitPullRequest,
  KeyRound,
  LayoutList,
  Loader2,
  Moon,
  RefreshCw,
  Search,
  Share2,
  Sun,
  Ticket,
  X,
} from 'lucide-react';
import { type CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityPanel } from './components/ActivityPanel';
import { IssueCard } from './components/IssueCard';
import { IssueDetailDrawer } from './components/IssueDetailDrawer';
import { JiraTicketRow } from './components/JiraTicketRow';
import { LeaderboardView } from './components/LeaderboardView';
import { MaintainersView } from './components/MaintainersView';
import { OrgIssuesView } from './components/OrgIssuesView';
import { PrCard } from './components/PrCard';
import { PrDetailDrawer } from './components/PrDetailDrawer';
import { StatsBar, type StatusFilter } from './components/StatsBar';
import { TokenModal } from './components/TokenModal';
import { usePrTracker } from './hooks/usePrTracker';
import { GitHubApiError, setAuthToken } from './services/github';
import type { IssueSummary, PollIntervalMs, PullRequestSummary } from './types/github';
import { buildPrsCsv, computePrInsights, formatCountdown, timeAgo } from './utils/format';
import {
  collectProfileJiraKeyGroups,
  fetchJiraTicketsByKeys,
  type JiraTicketItem,
} from './utils/jira';
import { handleSpotlightMove } from './utils/spotlight';
import { loadTheme, loadToken, saveTheme, saveToken } from './utils/storage';

type SortOption = 'updated' | 'newest' | 'comments' | 'unread';
type ViewMode = 'list' | 'repos';
type SectionTab = 'prs' | 'issues';
type IssueStateFilter = 'all' | 'open' | 'closed';
type AppMode = 'profiles' | 'maintainers' | 'leaderboard' | 'issues';

export default function App() {
  const tracker = usePrTracker();

  const [inputUser, setInputUser] = useState('');
  const [appMode, setAppMode] = useState<AppMode>('profiles');
  const [orgTarget, setOrgTarget] = useState('');
  const [leaderboardTarget, setLeaderboardTarget] = useState('');
  const [issuesTarget, setIssuesTarget] = useState('');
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
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [ghToken, setGhToken] = useState<string>(() => loadToken());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [copiedShare, setCopiedShare] = useState(false);
  const [profileJiraTickets, setProfileJiraTickets] = useState<JiraTicketItem[]>([]);
  const [profileJiraLoading, setProfileJiraLoading] = useState(false);
  const initializedFromUrl = useRef(false);

  const handleSaveToken = (nextToken: string) => {
    setGhToken(nextToken);
    saveToken(nextToken);
    setAuthToken(nextToken);
    const active = tracker.user?.login || inputUser.trim();
    if (active) {
      void tracker.loadProfile(active, { force: true });
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveTheme(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#08070d' : '#f7f5fc');
    }
  }, [theme]);

  // Restore ?mode=, ?org=, ?user=, & ?tab= from URL once on initial load
  useEffect(() => {
    if (initializedFromUrl.current) return;
    initializedFromUrl.current = true;
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    const urlOrg = params.get('org')?.trim();
    const urlUser = params.get('user')?.trim();
    const urlTab = params.get('tab');
    if (urlMode === 'issues') {
      setAppMode('issues');
      if (urlOrg) setIssuesTarget(urlOrg);
      return;
    }
    if (urlMode === 'leaderboard' || params.get('repo')) {
      setAppMode('leaderboard');
      const urlRepo = params.get('repo')?.trim() || urlOrg;
      if (urlRepo) setLeaderboardTarget(urlRepo);
      return;
    }
    if (urlMode === 'maintainers' || urlOrg) {
      setAppMode('maintainers');
      if (urlOrg) setOrgTarget(urlOrg);
      return;
    }
    if (urlTab === 'issues' || urlTab === 'prs') {
      setActiveSection(urlTab);
    }
    if (urlUser) {
      setInputUser(urlUser);
      void tracker.loadProfile(urlUser);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep URL synced with active mode/profile/org for shareable links
  useEffect(() => {
    const params = new URLSearchParams();
    if (appMode === 'issues') {
      params.set('mode', 'issues');
      if (issuesTarget) params.set('org', issuesTarget);
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
      return;
    }
    if (appMode === 'leaderboard') {
      params.set('mode', 'leaderboard');
      if (leaderboardTarget) params.set('repo', leaderboardTarget);
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
      return;
    }
    if (appMode === 'maintainers') {
      params.set('mode', 'maintainers');
      if (orgTarget) params.set('org', orgTarget);
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
      return;
    }
    if (!tracker.user) return;
    params.set('user', tracker.user.login);
    params.set('tab', activeSection);
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [appMode, orgTarget, leaderboardTarget, issuesTarget, tracker.user, activeSection]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputUser.trim()) return;
    setAppMode('profiles');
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

  const handleOpenIssueById = (issueId: number) => {
    const found = tracker.issues.find((i) => i.id === issueId);
    if (found) setSelectedIssue(found);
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

  const combinedIssuesTotal = tracker.issuesTotalCount + profileJiraTickets.length;

  const prInsights = useMemo(() => computePrInsights(tracker.prs, 5), [tracker.prs]);

  const profileJiraGroups = useMemo(
    () => collectProfileJiraKeyGroups([...tracker.prs, ...tracker.issues]),
    [tracker.prs, tracker.issues]
  );

  useEffect(() => {
    if (!tracker.user || profileJiraGroups.length === 0) {
      setProfileJiraTickets([]);
      setProfileJiraLoading(false);
      return;
    }
    let cancelled = false;
    setProfileJiraLoading(true);

    Promise.allSettled(
      profileJiraGroups.map((group) => fetchJiraTicketsByKeys(group.host, group.keys))
    )
      .then((results) => {
        if (cancelled) return;
        const collected: JiraTicketItem[] = [];
        const seen = new Set<string>();
        for (const r of results) {
          if (r.status !== 'fulfilled') continue;
          for (const ticket of r.value.issues) {
            if (!seen.has(ticket.key)) {
              seen.add(ticket.key);
              collected.push(ticket);
            }
          }
        }
        collected.sort((a, b) => Date.parse(b.updated || '0') - Date.parse(a.updated || '0'));
        setProfileJiraTickets(collected);
      })
      .finally(() => {
        if (!cancelled) setProfileJiraLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tracker.user?.login, profileJiraGroups]);

  const handleCopyShareLink = () => {
    if (!tracker.user) return;
    const url = `${window.location.origin}${window.location.pathname}?user=${encodeURIComponent(
      tracker.user.login
    )}&tab=${activeSection}`;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 1800);
    });
  };

  const handleExportCsv = () => {
    if (!tracker.user || tracker.prs.length === 0) return;
    const csv = buildPrsCsv(tracker.prs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gitpulse-${tracker.user.login}-prs.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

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
  const authError = tracker.error instanceof GitHubApiError && tracker.error.isAuthError;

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
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-secondary text-white shadow-md shadow-accent/25">
                <GitPullRequest className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h1 translate="no" className="text-sm font-bold tracking-tight text-fg">
                  GitPulse
                </h1>
                <p className="text-[11px] text-fg-subtle">PR &amp; Issue Tracker</p>
              </div>
            </div>

            <nav
              aria-label="App mode"
              className="inline-flex rounded-lg border border-border bg-canvas p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setAppMode('profiles')}
                className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                  appMode === 'profiles'
                    ? 'bg-accent text-accent-fg shadow-xs'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Profiles
              </button>
              <button
                type="button"
                onClick={() => setAppMode('maintainers')}
                className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                  appMode === 'maintainers'
                    ? 'bg-pr-merged text-slate-950 shadow-xs'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Maintainers
              </button>
              <button
                type="button"
                onClick={() => setAppMode('leaderboard')}
                className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                  appMode === 'leaderboard'
                    ? 'bg-emerald-500 text-slate-950 shadow-xs'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Leaderboard
              </button>
              <button
                type="button"
                onClick={() => setAppMode('issues')}
                className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                  appMode === 'issues'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Issues
              </button>
            </nav>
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
                <span className="inline-flex items-center gap-1 rounded-full bg-accent px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums text-accent-fg">
                  <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                  {tracker.unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTokenModalOpen(true)}
              aria-label="GitHub token settings"
              title={ghToken ? 'GitHub token active (5,000 req/hr)' : 'Add optional GitHub token (5,000 req/hr)'}
              className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                ghToken
                  ? 'border-pr-open/45 bg-pr-open/12 text-pr-open hover:bg-pr-open/20'
                  : 'border-border bg-canvas text-fg-muted hover:bg-surface-elevated hover:text-fg'
              }`}
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {ghToken && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-pr-open"
                />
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
        {appMode === 'issues' ? (
          <OrgIssuesView
            initialTarget={issuesTarget}
            hasToken={Boolean(ghToken)}
            onRateLimit={tracker.handleRateLimit}
            onOpenTokenModal={() => setTokenModalOpen(true)}
            onTargetChange={setIssuesTarget}
            onSelectIssue={setSelectedIssue}
          />
        ) : appMode === 'leaderboard' ? (
          <LeaderboardView
            initialTarget={leaderboardTarget}
            defaultHighlightUser={tracker.user?.login ?? ''}
            onRateLimit={tracker.handleRateLimit}
            onOpenTokenModal={() => setTokenModalOpen(true)}
            onTargetChange={setLeaderboardTarget}
            onTrackUser={(login) => {
              setAppMode('profiles');
              setInputUser(login);
              setActiveSection('prs');
              setStatusFilter('all');
              setRepoFilter('all');
              setSearchQuery('');
              void tracker.loadProfile(login);
            }}
          />
        ) : appMode === 'maintainers' ? (
          <MaintainersView
            initialTarget={orgTarget}
            hasToken={Boolean(ghToken)}
            onRateLimit={tracker.handleRateLimit}
            onOpenTokenModal={() => setTokenModalOpen(true)}
            onTargetChange={setOrgTarget}
            onTrackUser={(login) => {
              setAppMode('profiles');
              setInputUser(login);
              setActiveSection('prs');
              setStatusFilter('all');
              setRepoFilter('all');
              setSearchQuery('');
              void tracker.loadProfile(login);
            }}
          />
        ) : (
        <>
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
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pr-closed/40 bg-pr-closed/10 px-4 py-3 text-sm text-pr-closed"
          >
            <div>
              <p className="font-medium">{tracker.error.message}</p>
              {rateLimitWarning && tracker.error instanceof GitHubApiError && tracker.error.resetAt && (
                <p className="mt-0.5 text-xs opacity-90">
                  Rate limit resets at{' '}
                  {new Date(tracker.error.resetAt * 1000).toLocaleTimeString()}.
                </p>
              )}
            </div>
            {(rateLimitWarning || authError) && (
              <button
                type="button"
                onClick={() => setTokenModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:bg-surface-elevated"
              >
                <KeyRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                {authError ? 'Update / Remove Token' : ghToken ? 'Update Token' : 'Add GitHub Token'}
              </button>
            )}
          </div>
        )}

        {/* Landing page — rich 2-column showcase with live preview stack */}
        {!tracker.user && !tracker.loading && (
          <div className="space-y-6">
            <section
              onPointerMove={handleSpotlightMove}
              style={{ '--glow-color': 'var(--accent)', '--glow-color-alt': 'var(--accent-secondary)' } as CSSProperties}
              className="spotlight-card hero-spotlight relative overflow-hidden rounded-3xl border border-border bg-surface/90 p-6 sm:p-10 shadow-xl shadow-black/20"
            >
              <div className="hero-dots pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
              <div
                className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-accent/20 blur-3xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-accent-secondary/15 blur-3xl"
                aria-hidden="true"
              />

              <div className="relative z-10 grid items-center gap-10 lg:grid-cols-12">
                {/* Left column: copy + inline search + actions */}
                <div className="lg:col-span-7">
                  <p className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/12 px-3 py-1 text-xs font-medium text-accent">
                    <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                    Live GitHub PR, Issue &amp; Repo Monitor
                  </p>

                  <h2
                    onPointerMove={handleSpotlightMove}
                    className="hero-title-interactive animate-fade-up stagger-1 mt-5 text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.08]"
                  >
                    Your GitHub activity,{' '}
                    <span className="hero-title-accent">
                      clearly in focus.
                    </span>
                  </h2>

                  <p className="animate-fade-up stagger-2 mt-4 max-w-xl text-sm leading-relaxed text-fg-muted sm:text-base">
                    Track every pull request, repository, status update, new comment, and issue
                    raised for any public GitHub profile. Works out of the box (60 req/hr), or add
                    an optional token for 5,000 req/hr.
                  </p>

                  <form
                    onSubmit={handleSubmit}
                    className="animate-fade-up stagger-3 mt-6 flex max-w-lg flex-col gap-2.5 sm:flex-row"
                  >
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        name="hero-github-username"
                        aria-label="Enter a GitHub username to track"
                        autoComplete="off"
                        spellCheck={false}
                        value={inputUser}
                        onChange={(e) => setInputUser(e.target.value)}
                        placeholder="Enter username (e.g. torvalds)…"
                        className="h-11 w-full rounded-xl border border-border bg-canvas/90 pr-3 pl-10 text-sm text-fg placeholder:text-fg-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={tracker.loading || !inputUser.trim()}
                      className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-accent-secondary px-5 text-sm font-semibold text-white shadow-lg shadow-accent/25 transition-[opacity,transform] duration-150 hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                    >
                      Explore Profile
                    </button>
                  </form>

                  <div className="animate-fade-up stagger-4 mt-4 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-fg-subtle">Try:</span>
                    {['torvalds', 'gaearon', 'sindresorhus'].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setInputUser(sample);
                          void tracker.loadProfile(sample);
                        }}
                        className="cursor-pointer rounded-lg border border-border-subtle bg-canvas/70 px-2.5 py-1.5 font-mono text-fg-muted transition-colors duration-150 hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        @{sample}
                      </button>
                    ))}
                  </div>

                  {tracker.recentUsers.length > 0 && (
                    <div className="animate-fade-up stagger-4 mt-5 flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-4 text-xs">
                      <span className="text-fg-subtle">Recent:</span>
                      {tracker.recentUsers.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => {
                            setInputUser(u);
                            void tracker.loadProfile(u);
                          }}
                          className="cursor-pointer rounded-md border border-border-subtle bg-canvas/70 px-2.5 py-1 font-mono text-fg-muted transition-colors duration-150 hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          @{u}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right column: floating live preview card stack */}
                <div className="relative hidden lg:col-span-5 lg:block" aria-hidden="true">
                  <div className="animate-float space-y-3">
                    <div
                      onPointerMove={handleSpotlightMove}
                      style={{ '--glow-color': 'var(--pr-open)', '--glow-color-alt': 'var(--accent)' } as CSSProperties}
                      className="spotlight-card rounded-2xl border border-accent/35 bg-surface-elevated/85 p-4 shadow-2xl shadow-black/40 backdrop-blur-md"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-fg-muted">prod/probably-fine #420</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-issue/15 px-2.5 py-0.5 text-[11px] font-semibold text-issue">
                          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-issue" />
                          +42 comments
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-semibold text-fg">
                        fix: remove console.log(&ldquo;here 3&rdquo;) before manager sees
                      </p>
                      <div className="mt-3 flex items-center justify-between text-[11px] text-fg-subtle">
                        <span className="rounded-md bg-pr-open/15 px-2 py-0.5 font-medium text-pr-open">
                          Open
                        </span>
                        <span className="font-mono">Updated 3m ago</span>
                      </div>
                    </div>

                    <div
                      onPointerMove={handleSpotlightMove}
                      style={{ '--glow-color': 'var(--pr-merged)', '--glow-color-alt': 'var(--accent-secondary)' } as CSSProperties}
                      className="spotlight-card ml-6 rounded-2xl border border-pr-merged/35 bg-surface/90 p-4 shadow-xl shadow-black/30 backdrop-blur-md"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-fg-muted">startup/monorepo #69</span>
                        <span className="rounded-full bg-pr-merged/15 px-2.5 py-0.5 text-[11px] font-semibold text-pr-merged">
                          Merged
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-fg">
                        refactor: works on my machine, shipping Friday 4:59 PM
                      </p>
                    </div>

                    <div
                      onPointerMove={handleSpotlightMove}
                      style={{ '--glow-color': 'var(--issue)', '--glow-color-alt': 'var(--accent-secondary)' } as CSSProperties}
                      className="spotlight-card mr-6 flex items-center justify-between rounded-2xl border border-border bg-surface/90 px-4 py-3 shadow-lg shadow-black/25 backdrop-blur-md"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-issue/15 text-issue">
                          <CircleDot className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-fg">Skill Issues Raised</p>
                          <p className="text-[11px] text-fg-subtle">Blaming CSS since 2019</p>
                        </div>
                      </div>
                      <span className="font-mono text-lg font-bold tabular-nums text-issue">404</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 3-card feature row */}
            <section className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  Icon: GitPullRequest,
                  tone: 'bg-accent/15 text-accent',
                  glow: 'var(--accent)',
                  title: 'PRs & Reviews',
                  desc: 'Open, merged, closed, and draft pull requests with inline comments and diff stats.',
                },
                {
                  Icon: CircleDot,
                  tone: 'bg-issue/15 text-issue',
                  glow: 'var(--issue)',
                  title: 'Issues In-App',
                  desc: 'Browse every issue someone raised without leaving the page — filterable by repo and state.',
                },
                {
                  Icon: Bookmark,
                  tone: 'bg-accent-secondary/15 text-accent-secondary',
                  glow: 'var(--accent-secondary)',
                  title: 'One-Click Watchlist',
                  desc: 'Save favorite GitHub profiles and jump back to check unread updates anytime.',
                },
              ].map((feat, idx) => {
                const Icon = feat.Icon;
                return (
                  <div
                    key={feat.title}
                    onPointerMove={handleSpotlightMove}
                    style={{ '--glow-color': feat.glow } as CSSProperties}
                    className={`spotlight-card animate-fade-up stagger-${idx + 1} rounded-2xl border border-border bg-surface/85 p-5 transition-[border-color,background-color] duration-150 hover:border-accent/40 hover:bg-surface-elevated/50`}
                  >
                    <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${feat.tone}`}>
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-3.5 text-sm font-semibold text-fg">{feat.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">{feat.desc}</p>
                  </div>
                );
              })}
            </section>
          </div>
        )}

        {/* Active profile dashboard */}
        {tracker.user && (
          <>
            {/* Profile card & polling bar */}
            <section
              onPointerMove={handleSpotlightMove}
              style={{ '--glow-color': 'var(--accent)', '--glow-color-alt': 'var(--accent-secondary)' } as CSSProperties}
              className="spotlight-card hero-spotlight relative overflow-hidden rounded-2xl border border-border bg-surface/95 p-5 sm:p-6 shadow-lg shadow-black/15"
            >
              <div className="hero-dots pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
              <div className="relative z-10 flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="relative shrink-0 rounded-2xl bg-gradient-to-br from-accent/70 via-pr-merged/60 to-accent-secondary/70 p-[2px] shadow-md shadow-accent/20">
                      <img
                        src={tracker.user.avatar_url}
                        alt={tracker.user.login}
                        width={60}
                        height={60}
                        className="h-14 w-14 sm:h-15 sm:w-15 rounded-[14px] bg-canvas object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-lg font-bold tracking-tight text-fg">
                          {tracker.user.name || tracker.user.login}
                        </h2>
                        <a
                          href={tracker.user.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          translate="no"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas/70 px-1.5 py-0.5 font-mono text-[11px] text-fg-muted hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          @{tracker.user.login}
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      </div>
                      {tracker.user.bio && (
                        <p className="mt-1 max-w-xl truncate text-xs text-fg-muted">
                          {tracker.user.bio}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fg-subtle tabular-nums">
                        <span className="font-medium text-fg-muted">{tracker.totalCount} total PRs</span>
                        <span
                          className="inline-flex items-center gap-1 text-issue"
                          title={
                            profileJiraTickets.length > 0
                              ? `${tracker.issuesTotalCount} GitHub issues + ${profileJiraTickets.length} Jira tickets`
                              : undefined
                          }
                        >
                          <CircleDot className="h-2.5 w-2.5" aria-hidden="true" />
                          {combinedIssuesTotal} issues
                        </span>
                        <span>{tracker.user.followers.toLocaleString()} followers</span>
                        <span>{tracker.user.public_repos.toLocaleString()} repos</span>
                        {tracker.lastSyncedAt && <span>Synced {timeAgo(tracker.lastSyncedAt)}</span>}
                        {tracker.coreRate && (
                          <span
                            title={
                              ghToken
                                ? 'Authenticated GitHub Core REST API quota (resets hourly)'
                                : 'Unauthenticated GitHub Core REST API quota (resets hourly)'
                            }
                          >
                            Core {tracker.coreRate.remaining}/{tracker.coreRate.limit}
                          </span>
                        )}
                        {tracker.searchRate && (
                          <span
                            title={
                              ghToken
                                ? 'Authenticated GitHub Search API quota (resets every minute)'
                                : 'Unauthenticated GitHub Search API quota (resets every minute)'
                            }
                          >
                            Search {tracker.searchRate.remaining}/{tracker.searchRate.limit}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Merge Rate Ring + Action buttons */}
                  <div className="flex flex-wrap items-center gap-3">
                    {stats.total > 0 && (
                      <div
                        title={
                          prInsights.mergeRate !== null
                            ? `${stats.merged} merged out of ${prInsights.decidedCount} decided PRs (${stats.merged} merged + ${stats.closed} closed) · ${prInsights.overallMergeRate}% of all ${stats.total} loaded PRs`
                            : 'No merged or closed PRs yet to calculate merge rate'
                        }
                        className="flex items-center gap-2.5 rounded-xl border border-pr-merged/30 bg-canvas/75 px-3 py-2"
                      >
                        <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90 shrink-0" aria-hidden="true">
                          <defs>
                            <linearGradient id="gp-merge-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="var(--pr-merged)" />
                              <stop offset="100%" stopColor="var(--pr-open)" />
                            </linearGradient>
                          </defs>
                          <circle
                            cx="22"
                            cy="22"
                            r="17"
                            fill="none"
                            stroke="var(--border-color)"
                            strokeWidth="4"
                          />
                          <circle
                            cx="22"
                            cy="22"
                            r="17"
                            fill="none"
                            stroke="url(#gp-merge-ring)"
                            strokeWidth="4"
                            strokeLinecap="round"
                            strokeDasharray={2 * Math.PI * 17}
                            strokeDashoffset={
                              2 * Math.PI * 17 * (1 - (prInsights.mergeRate ?? 0) / 100)
                            }
                            style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.23, 1, 0.32, 1)' }}
                          />
                        </svg>
                        <div className="leading-tight">
                          <div className="font-mono text-base font-bold tabular-nums text-fg">
                            {prInsights.mergeRate !== null ? `${prInsights.mergeRate}%` : '—'}
                          </div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-fg-subtle">
                            Merge rate
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {tracker.user && (
                        <button
                          type="button"
                          onClick={() => tracker.toggleWatchlist(tracker.user!)}
                          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium leading-none transition-colors duration-150 ${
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
                            className={`h-3.5 w-3.5 shrink-0 ${
                              tracker.isWatchlisted(tracker.user.login) ? 'fill-current' : ''
                            }`}
                            aria-hidden="true"
                          />
                          {tracker.isWatchlisted(tracker.user.login) ? 'Watchlisted' : 'Watchlist'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleCopyShareLink}
                        title="Copy shareable link to this profile"
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium leading-none text-fg-muted transition-colors duration-150 hover:border-accent/50 hover:text-fg"
                      >
                        {copiedShare ? (
                          <>
                            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Share
                          </>
                        )}
                      </button>

                      {tracker.prs.length > 0 && (
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          title="Export loaded PRs as CSV"
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium leading-none text-fg-muted transition-colors duration-150 hover:border-accent/50 hover:text-fg"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          CSV
                        </button>
                      )}

                      {tracker.unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={tracker.markAllRead}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 text-xs font-medium leading-none text-fg-muted transition-colors duration-150 hover:text-fg"
                        >
                          <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Mark all read
                        </button>
                      )}

                      <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs leading-none">
                        <span className="text-fg-subtle">Auto-poll</span>
                        <div className="relative inline-flex items-center">
                          <select
                            aria-label="Auto-poll interval"
                            value={tracker.pollInterval}
                            onChange={(e) => tracker.setPollInterval(Number(e.target.value) as PollIntervalMs)}
                            className="h-8 cursor-pointer appearance-none bg-transparent pl-0.5 pr-4 font-mono text-xs font-medium leading-8 text-fg focus:outline-none"
                          >
                            <option value={0}>Off</option>
                            <option value={60_000}>1m</option>
                            <option value={120_000}>2m</option>
                            <option value={300_000}>5m</option>
                            <option value={600_000}>10m</option>
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-0 h-3 w-3 text-fg-subtle"
                            aria-hidden="true"
                          />
                        </div>
                        {tracker.pollInterval > 0 && tracker.nextPollInSec > 0 && (
                          <span className="border-l border-border-subtle pl-2 font-mono text-[11px] tabular-nums text-fg-subtle">
                            {formatCountdown(tracker.nextPollInSec)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={tracker.refresh}
                        disabled={tracker.refreshing}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 text-xs font-medium leading-none text-fg transition-colors duration-150 hover:bg-surface-elevated disabled:opacity-50"
                        title="Refresh PRs now"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${tracker.refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Refresh
                      </button>
                    </div>
                  </div>
                </div>

                {/* Stacked PR Outcome Breakdown Bar */}
                {stats.total > 0 && (
                  <div className="space-y-2 border-t border-border-subtle pt-3.5">
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-canvas">
                      {stats.merged > 0 && (
                        <div
                          style={{ width: `${(stats.merged / stats.total) * 100}%` }}
                          className="h-full bg-pr-merged transition-[width] duration-500"
                          title={`Merged: ${stats.merged} (${Math.round((stats.merged / stats.total) * 100)}%)`}
                        />
                      )}
                      {stats.open > 0 && (
                        <div
                          style={{ width: `${(stats.open / stats.total) * 100}%` }}
                          className="h-full bg-pr-open transition-[width] duration-500"
                          title={`Open: ${stats.open} (${Math.round((stats.open / stats.total) * 100)}%)`}
                        />
                      )}
                      {stats.closed > 0 && (
                        <div
                          style={{ width: `${(stats.closed / stats.total) * 100}%` }}
                          className="h-full bg-pr-closed transition-[width] duration-500"
                          title={`Closed: ${stats.closed} (${Math.round((stats.closed / stats.total) * 100)}%)`}
                        />
                      )}
                      {stats.draft > 0 && (
                        <div
                          style={{ width: `${(stats.draft / stats.total) * 100}%` }}
                          className="h-full bg-pr-draft transition-[width] duration-500"
                          title={`Draft: ${stats.draft} (${Math.round((stats.draft / stats.total) * 100)}%)`}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-subtle tabular-nums">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-pr-merged" />
                          Merged <strong className="font-mono text-fg-muted">{Math.round((stats.merged / stats.total) * 100)}%</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-pr-open" />
                          Open <strong className="font-mono text-fg-muted">{Math.round((stats.open / stats.total) * 100)}%</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-pr-closed" />
                          Closed <strong className="font-mono text-fg-muted">{Math.round((stats.closed / stats.total) * 100)}%</strong>
                        </span>
                        {stats.draft > 0 && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-pr-draft" />
                            Draft <strong className="font-mono text-fg-muted">{Math.round((stats.draft / stats.total) * 100)}%</strong>
                          </span>
                        )}
                      </div>
                      <span>
                        Avg <strong className="font-mono text-fg-muted">{prInsights.avgComments}</strong> comments/PR
                        {prInsights.decidedCount > 0 && (
                          <> · <strong className="font-mono text-pr-merged">{stats.merged}/{prInsights.decidedCount}</strong> decided PRs merged</>
                        )}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* KPI Summary Bar */}
            <StatsBar
              total={stats.total}
              open={stats.open}
              merged={stats.merged}
              closed={stats.closed}
              draft={stats.draft}
              repos={activeSection === 'issues' ? issueRepoList.length : stats.repos}
              unread={tracker.unreadCount}
              issuesTotal={combinedIssuesTotal}
              mergeRate={prInsights.mergeRate}
              activeSection={activeSection}
              activeFilter={statusFilter}
              viewMode={viewMode}
              onSelectFilter={(filter) => {
                setActiveSection('prs');
                setViewMode('list');
                setStatusFilter(filter);
                setRepoFilter('all');
              }}
              onSelectIssues={() => {
                setActiveSection('issues');
                setViewMode('list');
                setRepoFilter('all');
                if (sortBy === 'unread') setSortBy('updated');
              }}
              onSelectRepos={() => {
                setViewMode((prev) => (prev === 'repos' ? 'list' : 'repos'));
              }}
            />

            {/* Top Repositories quick-filter strip */}
            {activeSection === 'prs' && prInsights.topRepos.length > 1 && (
              <section
                aria-label="Top repositories"
                className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface/75 px-3.5 py-2.5"
              >
                <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
                  <FolderGit2 className="h-3.5 w-3.5 text-accent-secondary" aria-hidden="true" />
                  Top Repos
                </span>
                {prInsights.topRepos.map((repo) => {
                  const isActive = repoFilter === repo.repoFullName;
                  return (
                    <button
                      key={repo.repoFullName}
                      type="button"
                      onClick={() => {
                        setViewMode('list');
                        setRepoFilter((prev) => (prev === repo.repoFullName ? 'all' : repo.repoFullName));
                      }}
                      title={`${repo.merged} merged · ${repo.open} open · ${repo.closed} closed`}
                      className={`group inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                        isActive
                          ? 'border-accent-secondary bg-accent-secondary/15 text-fg'
                          : 'border-border bg-canvas/80 text-fg-muted hover:border-accent-secondary/50 hover:text-fg'
                      }`}
                    >
                      <span className="font-mono">{repo.repoFullName}</span>
                      <span className="flex h-1.5 w-10 overflow-hidden rounded-full bg-surface-elevated">
                        {repo.merged > 0 && (
                          <span
                            style={{ width: `${(repo.merged / repo.total) * 100}%` }}
                            className="h-full bg-pr-merged"
                          />
                        )}
                        {repo.open > 0 && (
                          <span
                            style={{ width: `${(repo.open / repo.total) * 100}%` }}
                            className="h-full bg-pr-open"
                          />
                        )}
                        {repo.closed > 0 && (
                          <span
                            style={{ width: `${(repo.closed / repo.total) * 100}%` }}
                            className="h-full bg-pr-closed"
                          />
                        )}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-fg-subtle">
                        {repo.total}
                      </span>
                    </button>
                  );
                })}
              </section>
            )}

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
                    if (sortBy === 'unread') setSortBy('updated');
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
                    {combinedIssuesTotal}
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
            <div key={`${activeSection}-${viewMode}`} className="animate-view-swap space-y-2.5">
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
                                rel="noopener noreferrer"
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

                {(tracker.hasMore || tracker.isPrsCapped) && (
                  <div className="flex flex-col items-center gap-1.5 pt-2">
                    {tracker.hasMore && (
                      <button
                        type="button"
                        onClick={() => void tracker.loadMore()}
                        disabled={tracker.loadingMore}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-fg hover:bg-surface-elevated disabled:opacity-50"
                      >
                        {tracker.loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Load more PRs ({tracker.prs.length} / {tracker.effectiveTotalCount})
                      </button>
                    )}
                    {tracker.isPrsCapped && tracker.prs.length >= tracker.effectiveTotalCount && (
                      <p className="text-[11px] text-fg-subtle">
                        Showing the latest 1,000 of {tracker.totalCount.toLocaleString()} PRs (GitHub Search API limit).
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                {profileJiraTickets.length > 0 && (
                  <section className="space-y-2.5 pb-4">
                    <div className="flex items-center gap-2 border-b border-sky-500/25 pb-2 text-xs font-semibold text-sky-400">
                      <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                      Jira Tickets Linked by @{tracker.user.login} ({profileJiraTickets.length})
                      {profileJiraLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                    </div>
                    <div className="space-y-2.5">
                      {profileJiraTickets.map((ticket) => (
                        <JiraTicketRow key={ticket.key} ticket={ticket} />
                      ))}
                    </div>
                  </section>
                )}

                {filteredIssues.length === 0 && profileJiraTickets.length === 0 ? (
                  <div className="rounded-xl border border-border bg-surface py-12 text-center text-sm text-fg-muted">
                    {tracker.issues.length === 0
                      ? 'No issues found for this profile.'
                      : 'No issues match your current filters.'}
                  </div>
                ) : filteredIssues.length === 0 ? null : viewMode === 'list' ? (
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
                              rel="noopener noreferrer"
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

                {(tracker.hasMoreIssues || tracker.isIssuesCapped) && (
                  <div className="flex flex-col items-center gap-1.5 pt-2">
                    {tracker.hasMoreIssues && (
                      <button
                        type="button"
                        onClick={() => void tracker.loadMoreIssues()}
                        disabled={tracker.loadingMoreIssues}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-fg hover:bg-surface-elevated disabled:opacity-50"
                      >
                        {tracker.loadingMoreIssues && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Load more issues ({tracker.issues.length} / {tracker.effectiveIssuesTotalCount})
                      </button>
                    )}
                    {tracker.isIssuesCapped && tracker.issues.length >= tracker.effectiveIssuesTotalCount && (
                      <p className="text-[11px] text-fg-subtle">
                        Showing the latest 1,000 of {tracker.issuesTotalCount.toLocaleString()} issues (GitHub Search API limit).
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
            </div>
          </>
        )}
        </>
        )}
      </main>

      <PrDetailDrawer
        pr={selectedPr}
        onClose={() => setSelectedPr(null)}
        onRateLimit={tracker.handleRateLimit}
      />

      <IssueDetailDrawer
        issue={selectedIssue}
        onClose={() => setSelectedIssue(null)}
        onRateLimit={tracker.handleRateLimit}
      />

      <ActivityPanel
        open={activityOpen}
        events={tracker.events}
        unreadCount={tracker.unreadCount}
        onClose={() => setActivityOpen(false)}
        onOpenPr={handleOpenPrById}
        onOpenIssue={handleOpenIssueById}
        onMarkAllRead={tracker.markAllRead}
        onClearEvents={tracker.clearEvents}
      />

      <TokenModal
        open={tokenModalOpen}
        currentToken={ghToken}
        onClose={() => setTokenModalOpen(false)}
        onSave={handleSaveToken}
      />
    </div>
  );
}

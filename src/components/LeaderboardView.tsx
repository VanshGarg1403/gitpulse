import {
  BarChart3,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Search,
  X,
} from 'lucide-react';
import { type CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  deepAnalyzeLeaderboard,
  type DeepAnalysisProgress,
  fetchRepoLeaderboard,
  GitHubApiError,
  type LeaderboardProgress,
} from '../services/github';
import type { ContributorStat, LeaderboardResult, RateLimitInfo } from '../types/github';
import { normalizeOrgOrRepo, timeAgo } from '../utils/format';
import { handleSpotlightMove } from '../utils/spotlight';

interface LeaderboardViewProps {
  initialTarget?: string;
  defaultHighlightUser?: string;
  onRateLimit: (info: RateLimitInfo) => void;
  onTrackUser: (login: string) => void;
  onOpenTokenModal: () => void;
  onTargetChange: (target: string) => void;
}

const SAMPLE_TARGETS = [
  'Submitty/Submitty',
  'AlgoUniversity-Elevate/AlgoQuest',
  'openMF/mifos-x-field-officer-app',
  'rapid7/metasploit-framework',
];

function computeNiceAxis(maxValue: number): { max: number; ticks: number[] } {
  const rawMax = Math.max(maxValue, 3);
  const stepCandidates = [1, 2, 3, 5, 10, 15, 20, 25, 50, 100];
  let step = stepCandidates[stepCandidates.length - 1];
  for (const s of stepCandidates) {
    if (Math.ceil(rawMax / s) <= 8) {
      step = s;
      break;
    }
  }
  const niceMax = Math.ceil(rawMax / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= niceMax; v += step) ticks.push(v);
  return { max: niceMax, ticks };
}

function getReasonBadges(c: ContributorStat): Array<{ label: string; className: string }> {
  const badges: Array<{ label: string; className: string }> = [];
  if (c.isBot) {
    badges.push({
      label: 'BOT',
      className: 'border-fg-subtle/30 bg-fg-subtle/10 text-fg-subtle',
    });
  }
  if (c.isPrevGsoc) {
    badges.push({
      label: 'PREV GSoC',
      className: 'border-fuchsia-500/35 bg-fuchsia-500/12 text-fuchsia-500 dark:text-fuchsia-400',
    });
  }
  if (c.isEmployee) {
    badges.push({
      label: 'EMPLOYEE',
      className: 'border-orange-500/35 bg-orange-500/12 text-orange-600 dark:text-orange-400',
    });
  }
  if (
    c.authorAssociation === 'OWNER' ||
    c.authorAssociation === 'MEMBER' ||
    c.authorAssociation === 'COLLABORATOR'
  ) {
    badges.push({
      label: c.authorAssociation === 'COLLABORATOR' ? 'COLLAB' : c.authorAssociation,
      className: 'border-rose-500/35 bg-rose-500/12 text-rose-500 dark:text-rose-400',
    });
  } else if (c.isPublicOrgMember) {
    badges.push({
      label: 'ORG',
      className: 'border-rose-500/35 bg-rose-500/12 text-rose-500 dark:text-rose-400',
    });
  }
  if (c.isKnownMerger) {
    badges.push({
      label: 'MERGER',
      className: 'border-violet-500/35 bg-violet-500/12 text-violet-500 dark:text-violet-400',
    });
  }
  if (c.excludeReasons.includes('veteran')) {
    badges.push({
      label: 'PRE-2026',
      className: 'border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-400',
    });
  }
  return badges;
}

export function LeaderboardView({
  initialTarget = '',
  defaultHighlightUser = '',
  onRateLimit,
  onTrackUser,
  onOpenTokenModal,
  onTargetChange,
}: LeaderboardViewProps) {
  const [input, setInput] = useState(initialTarget);
  const [highlightUser, setHighlightUser] = useState(defaultHighlightUser);
  const [hideBots, setHideBots] = useState(true);
  const [hideOrgAndMaintainers, setHideOrgAndMaintainers] = useState(true);
  const [hidePrevGsoc, setHidePrevGsoc] = useState(true);
  const [hideEmployees, setHideEmployees] = useState(true);
  const [hideVeterans, setHideVeterans] = useState(true);
  const [manuallyHidden, setManuallyHidden] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<LeaderboardProgress | null>(null);
  const [analyzeProgress, setAnalyzeProgress] = useState<DeepAnalysisProgress | null>(null);
  const [error, setError] = useState<GitHubApiError | Error | null>(null);
  const [result, setResult] = useState<LeaderboardResult | null>(null);
  const autoRanRef = useRef(false);

  const gsocOnly =
    hideBots && hideOrgAndMaintainers && hidePrevGsoc && hideEmployees && hideVeterans;

  const toggleGsocOnly = (checked: boolean) => {
    setHideBots(checked);
    setHideOrgAndMaintainers(checked);
    setHidePrevGsoc(checked);
    setHideEmployees(checked);
    setHideVeterans(checked);
  };

  const runDeepAnalyze = async (baseResult: LeaderboardResult) => {
    setAnalyzing(true);
    setAnalyzeProgress(null);
    setError(null);
    try {
      const enriched = await deepAnalyzeLeaderboard(baseResult, onRateLimit, (p) =>
        setAnalyzeProgress(p)
      );
      setResult(enriched);
      // Automatically remove all sorted-out IDs to focus on potential GSoC 2027 contributors
      toggleGsocOnly(true);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to deep-analyze contributors.'));
    } finally {
      setAnalyzing(false);
      setAnalyzeProgress(null);
    }
  };

  const runLoad = async (raw: string) => {
    const parsed = normalizeOrgOrRepo(raw);
    if (!parsed) {
      setError(
        new Error('Enter a valid GitHub repo (e.g. Submitty/Submitty) or org (e.g. openMF).')
      );
      return;
    }

    setLoading(true);
    setProgress(null);
    setError(null);
    onTargetChange(parsed.value);

    try {
      const data = await fetchRepoLeaderboard(
        parsed.value,
        parsed.isRepo,
        onRateLimit,
        (p) => setProgress(p)
      );
      setResult(data);
      setInput(parsed.value);
      setManuallyHidden([]);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load contributor chart.'));
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  useEffect(() => {
    if (autoRanRef.current || !initialTarget.trim()) return;
    autoRanRef.current = true;
    void runLoad(initialTarget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runLoad(input);
  };

  const manuallyHiddenSet = useMemo(
    () => new Set(manuallyHidden.map((s) => s.toLowerCase())),
    [manuallyHidden]
  );

  const highlightLower = highlightUser.trim().replace(/^@/, '').toLowerCase();

  const { visibleContributors, excludedStats } = useMemo(() => {
    if (!result) {
      return {
        visibleContributors: [] as ContributorStat[],
        excludedStats: { total: 0, bots: 0, gsoc: 0, employees: 0, org: 0, veterans: 0, manual: 0 },
      };
    }

    let bots = 0;
    let gsoc = 0;
    let employees = 0;
    let org = 0;
    let veterans = 0;
    let manual = 0;
    const visible: ContributorStat[] = [];

    for (const c of result.contributors) {
      const isManual = manuallyHiddenSet.has(c.login.toLowerCase());
      const isOrgFlag =
        c.isOrgRelated ||
        c.authorAssociation === 'OWNER' ||
        c.authorAssociation === 'MEMBER' ||
        c.authorAssociation === 'COLLABORATOR' ||
        c.isKnownMerger ||
        c.isPublicOrgMember;
      const isVet = c.excludeReasons.includes('veteran');

      if (hideBots && c.isBot) {
        bots += 1;
        continue;
      }
      if (hidePrevGsoc && c.isPrevGsoc) {
        gsoc += 1;
        continue;
      }
      if (hideEmployees && c.isEmployee) {
        employees += 1;
        continue;
      }
      if (hideOrgAndMaintainers && isOrgFlag) {
        org += 1;
        continue;
      }
      if (hideVeterans && isVet) {
        veterans += 1;
        continue;
      }
      if (isManual) {
        manual += 1;
        continue;
      }
      visible.push(c);
    }

    return {
      visibleContributors: visible,
      excludedStats: {
        total: bots + gsoc + employees + org + veterans + manual,
        bots,
        gsoc,
        employees,
        org,
        veterans,
        manual,
      },
    };
  }, [
    result,
    hideBots,
    hidePrevGsoc,
    hideEmployees,
    hideOrgAndMaintainers,
    hideVeterans,
    manuallyHiddenSet,
  ]);

  const withMerged = useMemo(
    () => visibleContributors.filter((c) => c.merged > 0),
    [visibleContributors]
  );
  const openOnly = useMemo(
    () => visibleContributors.filter((c) => c.merged === 0 && c.open > 0),
    [visibleContributors]
  );

  const maxBarTotal = useMemo(() => {
    let m = 0;
    for (const c of visibleContributors) {
      const sum = c.merged + c.open;
      if (sum > m) m = sum;
    }
    return m;
  }, [visibleContributors]);

  const axis = useMemo(() => computeNiceAxis(maxBarTotal), [maxBarTotal]);

  const isRateLimit = error instanceof GitHubApiError && error.isRateLimit;
  const isAuthError = error instanceof GitHubApiError && error.isAuthError;

  const formattedDate = useMemo(() => {
    if (!result) return '';
    return new Date(result.scannedAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [result]);

  const earliestDateLabel = useMemo(() => {
    if (!result?.earliestPrAt) return null;
    return new Date(result.earliestPrAt).toLocaleDateString(undefined, {
      month: 'short',
      year: 'numeric',
    });
  }, [result]);

  const progressText = useMemo(() => {
    if (!loading) return null;
    if (!progress) return 'Starting scan…';
    if (progress.phase === 'members') return 'Checking public org members…';
    if (progress.phase === 'open') {
      return progress.estimatedTotal > 0
        ? `Scanning open PRs… ${progress.scanned.toLocaleString()} / ${progress.estimatedTotal.toLocaleString()}`
        : `Scanning open PRs… ${progress.scanned.toLocaleString()}`;
    }
    return progress.estimatedTotal > 0
      ? `Scanning merged PRs… ${progress.scanned.toLocaleString()} / ${progress.estimatedTotal.toLocaleString()}`
      : `Scanning merged PRs… ${progress.scanned.toLocaleString()}`;
  }, [loading, progress]);

  const analyzeProgressText = useMemo(() => {
    if (!analyzing) return null;
    if (!analyzeProgress) return 'Starting deep analysis…';
    if (analyzeProgress.phase === 'org') return 'Fetching org metadata & domains…';
    if (analyzeProgress.phase === 'gsoc-search') return 'Searching historical GSoC merged PRs…';
    return `Analyzing profiles & orgs… ${analyzeProgress.done}/${analyzeProgress.total}`;
  }, [analyzing, analyzeProgress]);

  const renderRow = (c: ContributorStat, rank: number, isOpenOnly: boolean) => {
    const isYou = highlightLower !== '' && c.login.toLowerCase() === highlightLower;
    const total = c.merged + c.open;
    const mergedPct = (c.merged / axis.max) * 100;
    const openPct = (c.open / axis.max) * 100;
    const totalPct = isOpenOnly ? openPct : mergedPct + openPct;
    const summary = isOpenOnly
      ? `0 merged · ${c.open} open`
      : c.open > 0
        ? `${c.merged} merged · ${c.open} open`
        : `${c.merged} merged`;
    const badges = getReasonBadges(c);
    const rankClass =
      rank === 1
        ? 'border-amber-400/50 bg-amber-400/15 text-amber-500 dark:text-amber-300'
        : rank === 2
          ? 'border-slate-300/45 bg-slate-300/15 text-slate-500 dark:text-slate-300'
          : rank === 3
            ? 'border-orange-500/45 bg-orange-500/15 text-orange-600 dark:text-orange-400'
            : 'border-border-subtle bg-canvas/70 text-fg-subtle';

    return (
      <div
        key={c.login}
        title={c.analysisEvidence.length > 0 ? c.analysisEvidence.join(' · ') : undefined}
        className={`group flex w-full items-center rounded-lg px-2 py-1.5 transition-colors ${
          isYou
            ? 'border border-sky-500/60 bg-sky-500/12 ring-1 ring-sky-500/25'
            : 'border border-transparent hover:bg-surface-elevated/60'
        }`}
      >
        {/* Rank badge + Contributor identity: avatar, @login, GitHub ID, external link */}
        <div className="flex w-[280px] shrink-0 items-center justify-end gap-2 pr-4">
          <span
            className={`inline-flex h-5 min-w-[28px] shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-[10px] font-bold tabular-nums ${rankClass}`}
            title={`Rank #${rank}`}
          >
            #{rank}
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-end">
            <div className="flex max-w-full items-center gap-1.5">
              {badges.slice(0, 2).map((b) => (
                <span
                  key={b.label}
                  className={`shrink-0 rounded border px-1 py-0 text-[9px] font-semibold tracking-wide ${b.className}`}
                >
                  {b.label}
                </span>
              ))}
              <button
                type="button"
                onClick={() => onTrackUser(c.login)}
                translate="no"
                title={`Track @${c.login} in GitPulse`}
                className={`cursor-pointer truncate font-mono text-xs font-medium hover:underline ${
                  isYou
                    ? 'font-semibold text-sky-600 dark:text-sky-400'
                    : 'text-fg group-hover:text-accent'
                }`}
              >
                {c.login}
                {isYou ? ' (you)' : ''}
              </button>
              <a
                href={c.html_url}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open github.com/${c.login}`}
                aria-label={`Open ${c.login} on GitHub`}
                className="shrink-0 text-fg-subtle opacity-70 transition-opacity hover:text-fg hover:opacity-100"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <span className="font-mono text-[10px] text-fg-subtle tabular-nums">
              {c.githubId !== undefined ? `ID #${c.githubId}` : `@${c.login}`}
            </span>
          </div>
          <img
            src={c.avatar_url}
            alt=""
            className="h-6 w-6 shrink-0 rounded-full border border-border-subtle bg-canvas object-cover"
            loading="lazy"
          />
        </div>

        {/* Horizontal bar + summary label */}
        <button
          type="button"
          onClick={() => onTrackUser(c.login)}
          className="relative mr-[140px] h-5 flex-1 cursor-pointer text-left"
          title={`Open @${c.login} in GitPulse (${summary})`}
        >
          {isOpenOnly ? (
            <div
              className="h-full rounded-[4px] bg-amber-500 transition-[width] duration-500 ease-out"
              style={{ width: `${Math.max(totalPct, 1)}%` }}
            />
          ) : (
            <div
              className="flex h-full overflow-hidden rounded-[4px] transition-[width] duration-500 ease-out"
              style={{ width: `${Math.max(totalPct, 1)}%` }}
            >
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${(c.merged / total) * 100}%` }}
              />
              {c.open > 0 && (
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${(c.open / total) * 100}%` }}
                />
              )}
            </div>
          )}
          <span
            style={{ left: `calc(${Math.max(totalPct, 1)}% + 10px)` }}
            className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-xs tabular-nums ${
              isYou ? 'font-semibold text-sky-600 dark:text-sky-400' : 'text-fg-muted'
            }`}
          >
            {summary}
          </span>
        </button>

        {/* One-click hide button (no typing required) */}
        <button
          type="button"
          onClick={() => setManuallyHidden((prev) => [...prev, c.login])}
          title={`Hide @${c.login} from chart`}
          aria-label={`Hide ${c.login}`}
          className="ml-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-subtle opacity-0 transition-[opacity,color,background-color] hover:bg-canvas hover:text-rose-400 group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Controls Hero */}
      <section
        onPointerMove={handleSpotlightMove}
        style={
          {
            '--glow-color': '#22c55e',
            '--glow-color-alt': '#eab308',
          } as CSSProperties
        }
        className="spotlight-card hero-spotlight relative overflow-hidden rounded-3xl border border-border bg-surface/90 p-6 shadow-xl shadow-black/20 sm:p-7"
      >
        <div
          className="hero-dots pointer-events-none absolute inset-0 opacity-60"
          aria-hidden="true"
        />
        <div className="relative z-10">
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-medium text-emerald-500 dark:text-emerald-400">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            All-Time Active PRs · Up to 2,000 PRs Scanned
          </p>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            Merged vs. Open PRs Leaderboard
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">
            Scans all open and merged pull requests (up to GitHub&apos;s 1,000-PR cap per query),
            shows each contributor&apos;s GitHub ID, and filters out bots, maintainers, org members,
            and pre-2026 veterans with one click.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] max-w-md flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="GitHub repository or organization"
                autoComplete="off"
                spellCheck={false}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="owner/repo or org (e.g. Submitty/Submitty)…"
                className="h-10 w-full rounded-xl border border-border bg-canvas/90 pr-3 pl-10 text-sm text-fg placeholder:text-fg-subtle focus-visible:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 px-5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/20 transition-[opacity,transform] duration-150 hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              )}
              {loading ? 'Scanning…' : 'Load All-Time Chart'}
            </button>

            {progressText && (
              <span className="font-mono text-xs text-fg-muted">{progressText}</span>
            )}
          </form>

          {/* One-click filter checkboxes (no typing needed) */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-border-subtle bg-canvas/60 px-4 py-3 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-fg select-none">
              <input
                type="checkbox"
                checked={gsocOnly}
                onChange={(e) => toggleGsocOnly(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-500"
              />
              Only GSoC 2027 potential competitors
            </label>

            <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted select-none">
              <input
                type="checkbox"
                checked={hideBots}
                onChange={(e) => setHideBots(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              Exclude bots
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted select-none">
              <input
                type="checkbox"
                checked={hidePrevGsoc}
                onChange={(e) => setHidePrevGsoc(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              Exclude prev GSoC
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted select-none">
              <input
                type="checkbox"
                checked={hideEmployees}
                onChange={(e) => setHideEmployees(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              Exclude employees
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted select-none">
              <input
                type="checkbox"
                checked={hideOrgAndMaintainers}
                onChange={(e) => setHideOrgAndMaintainers(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              Exclude maintainers &amp; org
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted select-none">
              <input
                type="checkbox"
                checked={hideVeterans}
                onChange={(e) => setHideVeterans(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              Exclude pre-2026
            </label>

            <label className="ml-auto inline-flex items-center gap-1.5 text-fg-muted">
              <span className="text-fg-subtle">Highlight:</span>
              <input
                type="text"
                value={highlightUser}
                onChange={(e) => setHighlightUser(e.target.value)}
                placeholder="@you"
                autoComplete="off"
                spellCheck={false}
                className="h-7 w-28 rounded-lg border border-border bg-canvas/80 px-2 font-mono text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
              />
            </label>
          </div>

          <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-fg-subtle">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Auto-detects bots, GitHub <code className="font-mono">OWNER</code>/
              <code className="font-mono">MEMBER</code>/
              <code className="font-mono">COLLABORATOR</code> roles, public org members, cached{' '}
              <code className="font-mono">merged_by</code> maintainers, and pre-2026 contributors.
              GitHub&apos;s public API does not expose past employment, private org memberships, or
              official GSoC rosters — hover any row and click <strong>×</strong> to hide edge cases.
            </span>
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-fg-subtle">Try:</span>
            {SAMPLE_TARGETS.map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={loading}
                onClick={() => {
                  setInput(sample);
                  void runLoad(sample);
                }}
                className="cursor-pointer rounded-lg border border-border-subtle bg-canvas/70 px-2.5 py-1 font-mono text-fg-muted transition-colors hover:border-emerald-500/60 hover:text-emerald-500 disabled:opacity-50 dark:hover:text-emerald-400"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pr-closed/40 bg-pr-closed/10 px-4 py-3 text-sm text-pr-closed"
        >
          <p className="font-medium">{error.message}</p>
          {(isRateLimit || isAuthError) && (
            <button
              type="button"
              onClick={onOpenTokenModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:bg-surface-elevated"
            >
              <KeyRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {isAuthError ? 'Update / Remove Token' : 'Add GitHub Token'}
            </button>
          )}
        </div>
      )}

      {/* Truncation Notice */}
      {result?.isTruncated && result.truncationReason && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-300">
          <p>{result.truncationReason}</p>
          {result.truncationReason.includes('limit') && (
            <button
              type="button"
              onClick={onOpenTokenModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/40 bg-surface px-2.5 py-1 text-xs font-medium text-fg hover:bg-surface-elevated"
            >
              <KeyRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Add GitHub Token
            </button>
          )}
        </div>
      )}

      {/* Stacked Horizontal Bar Chart Card */}
      {result && (
        <section className="animate-view-swap rounded-3xl border border-border bg-surface p-6 shadow-xl shadow-black/20 sm:p-8">
          {/* Chart Header + Legend */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5">
            <div>
              <h3 className="text-xl font-bold tracking-tight text-fg sm:text-2xl">
                {result.target} — {gsocOnly ? 'Potential GSoC 2027 Contributors' : 'Active Contributors'}
              </h3>
              <p className="mt-1 text-sm text-fg-muted">
                Merged vs. Open PRs on {result.target} · {formattedDate}
                {earliestDateLabel ? ` · PRs since ${earliestDateLabel}` : ''}
              </p>
              <p className="mt-0.5 text-xs text-fg-subtle">
                {excludedStats.total > 0
                  ? `Removed ${excludedStats.total} excluded account${excludedStats.total === 1 ? '' : 's'}: ${[
                      excludedStats.bots > 0 ? `${excludedStats.bots} bots` : null,
                      excludedStats.gsoc > 0 ? `${excludedStats.gsoc} prev GSoC` : null,
                      excludedStats.employees > 0 ? `${excludedStats.employees} employees` : null,
                      excludedStats.org > 0 ? `${excludedStats.org} org/maintainers` : null,
                      excludedStats.veterans > 0 ? `${excludedStats.veterans} pre-2026` : null,
                      excludedStats.manual > 0 ? `${excludedStats.manual} hidden` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}`
                  : 'Showing all active contributors'}
                {' · '}Ranked {visibleContributors.length} potential contributor{visibleContributors.length === 1 ? '' : 's'}
                {result.deepAnalyzedAt
                  ? ` · Deep-analyzed ${result.deepAnalyzedCount ?? 0} profiles (${result.gsocPrsFound ?? 0} past GSoC PRs checked)`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-fg">
              {manuallyHidden.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManuallyHidden([])}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-fg-muted transition-colors hover:text-fg"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Restore hidden ({manuallyHidden.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => void runDeepAnalyze(result)}
                disabled={analyzing || loading}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-fuchsia-500/45 bg-fuchsia-500/12 px-3 text-xs font-semibold text-fuchsia-600 transition-colors hover:bg-fuchsia-500/20 disabled:opacity-50 dark:text-fuchsia-300"
                title="Search historical GSoC PRs and inspect every candidate's GitHub bio, company, email domain, and public org memberships"
              >
                {analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {analyzing
                  ? analyzeProgressText ?? 'Analyzing…'
                  : result.deepAnalyzedAt
                    ? 'Re-analyze GSoC & Employees'
                    : 'Deep Analyze GSoC & Employees'}
              </button>
              <span className="inline-flex items-center gap-2">
                <span className="h-3 w-3 rounded-[3px] bg-emerald-500" aria-hidden="true" />
                Merged PRs
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-3 w-3 rounded-[3px] bg-amber-500" aria-hidden="true" />
                Open PRs
              </span>
              <button
                type="button"
                onClick={() => void runLoad(result.target)}
                disabled={loading}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-fg-muted transition-colors hover:text-fg disabled:opacity-50"
                title="Refresh chart"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>
            </div>
          </div>

          {visibleContributors.length === 0 ? (
            <div className="py-12 text-center text-sm text-fg-muted">
              No contributors match the current filters across {result.scannedCount.toLocaleString()}{' '}
              scanned PRs. Try unchecking a filter above.
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <div className="min-w-[700px]">
                {/* Rows + vertical gridlines */}
                <div className="relative">
                  {/* Gridlines positioned over the bar column */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-[288px] right-[168px]"
                  >
                    {axis.ticks.map((tick) => {
                      const leftPct = (tick / axis.max) * 100;
                      return (
                        <div
                          key={tick}
                          style={{ left: `${leftPct}%` }}
                          className="absolute inset-y-0 w-px bg-border-subtle"
                        />
                      );
                    })}
                  </div>

                  {/* Top section: Merged >= 1 */}
                  <div className="relative z-10 space-y-1.5">
                    {withMerged.map((c, idx) => renderRow(c, idx + 1, false))}
                  </div>

                  {/* Subtle divider between merged contributors and open-only contributors */}
                  {withMerged.length > 0 && openOnly.length > 0 && (
                    <div className="relative z-10 my-3 border-t border-border-subtle" />
                  )}

                  {/* Bottom section: Open PRs only */}
                  <div className="relative z-10 space-y-1.5">
                    {openOnly.map((c, idx) => renderRow(c, withMerged.length + idx + 1, true))}
                  </div>

                  {/* X-axis line & ticks */}
                  <div className="relative mt-4 h-6 border-t border-border">
                    <div className="absolute inset-x-0 top-1.5 left-[288px] right-[168px]">
                      {axis.ticks.map((tick) => {
                        const leftPct = (tick / axis.max) * 100;
                        return (
                          <span
                            key={tick}
                            style={{ left: `${leftPct}%` }}
                            className="absolute -translate-x-1/2 font-mono text-[11px] text-fg-subtle tabular-nums"
                          >
                            {tick}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer metadata */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-subtle">
            <div>
              <p>
                Source: GitHub Search API · Scanned {result.scannedCount.toLocaleString()} active
                PRs ({result.totalOpenFound.toLocaleString()} open,{' '}
                {result.totalMergedFound.toLocaleString()} merged) on {result.target}.
              </p>
              <p className="mt-0.5">
                Top section: contributors with merged PRs | Bottom section: contributors with open
                PRs only | Tip: run Maintainer Finder on this repo first to enrich known{' '}
                <code className="font-mono">MERGER</code> badges.
              </p>
            </div>
            <span className="font-mono">Updated {timeAgo(result.scannedAt)}</span>
          </div>
        </section>
      )}
    </div>
  );
}

import { BarChart3, KeyRound, Loader2, RefreshCw, Search } from 'lucide-react';
import { type CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { fetchRepoLeaderboard, GitHubApiError } from '../services/github';
import type { LeaderboardResult, RateLimitInfo } from '../types/github';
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
  const stepCandidates = [1, 2, 3, 5, 10, 15, 20, 25, 50];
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
  const [excludeInput, setExcludeInput] = useState('');
  const [hideBots, setHideBots] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<GitHubApiError | Error | null>(null);
  const [result, setResult] = useState<LeaderboardResult | null>(null);
  const autoRanRef = useRef(false);

  const runLoad = async (raw: string) => {
    const parsed = normalizeOrgOrRepo(raw);
    if (!parsed) {
      setError(
        new Error('Enter a valid GitHub repo (e.g. Submitty/Submitty) or org (e.g. openMF).')
      );
      return;
    }

    setLoading(true);
    setError(null);
    onTargetChange(parsed.value);

    try {
      const data = await fetchRepoLeaderboard(parsed.value, parsed.isRepo, onRateLimit);
      setResult(data);
      setInput(parsed.value);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load contributor chart.'));
    } finally {
      setLoading(false);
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

  const excludedSet = useMemo(() => {
    return new Set(
      excludeInput
        .split(/[,\s]+/)
        .map((s) => s.trim().replace(/^@/, '').toLowerCase())
        .filter(Boolean)
    );
  }, [excludeInput]);

  const highlightLower = highlightUser.trim().replace(/^@/, '').toLowerCase();

  const visibleContributors = useMemo(() => {
    if (!result) return [];
    return result.contributors.filter((c) => {
      if (hideBots && c.isBot) return false;
      if (excludedSet.has(c.login.toLowerCase())) return false;
      return true;
    });
  }, [result, hideBots, excludedSet]);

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
        className="spotlight-card hero-spotlight relative overflow-hidden rounded-3xl border border-border bg-surface/90 p-6 sm:p-7 shadow-xl shadow-black/20"
      >
        <div className="hero-dots pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10">
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-medium text-emerald-500 dark:text-emerald-400">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            Live Contributor Chart · 1 Search Call
          </p>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            Merged vs. Open PRs Leaderboard
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">
            Compare active contributors on any GitHub repo or organization using the latest 100 PRs
            — zero Core API quota used.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1 max-w-md">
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
                className="h-10 w-full rounded-xl border border-border bg-canvas/90 pr-3 pl-10 text-sm text-fg placeholder:text-fg-subtle focus-visible:border-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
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
              {loading ? 'Loading…' : 'Load Chart'}
            </button>
          </form>

          {/* Optional filters */}
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-fg-muted">
              <span className="text-fg-subtle">Highlight:</span>
              <input
                type="text"
                value={highlightUser}
                onChange={(e) => setHighlightUser(e.target.value)}
                placeholder="@your-handle"
                autoComplete="off"
                spellCheck={false}
                className="h-7 w-32 rounded-lg border border-border bg-canvas/80 px-2 font-mono text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-fg-muted">
              <span className="text-fg-subtle">Exclude:</span>
              <input
                type="text"
                value={excludeInput}
                onChange={(e) => setExcludeInput(e.target.value)}
                placeholder="bot1, maintainer2"
                autoComplete="off"
                spellCheck={false}
                className="h-7 w-40 rounded-lg border border-border bg-canvas/80 px-2 font-mono text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted select-none">
              <input
                type="checkbox"
                checked={hideBots}
                onChange={(e) => setHideBots(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              Hide bots
            </label>
          </div>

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
                className="cursor-pointer rounded-lg border border-border-subtle bg-canvas/70 px-2.5 py-1 font-mono text-fg-muted transition-colors hover:border-emerald-500/60 hover:text-emerald-500 dark:hover:text-emerald-400 disabled:opacity-50"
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

      {/* Stacked Horizontal Bar Chart Card */}
      {result && (
        <section className="animate-view-swap rounded-3xl border border-border bg-surface p-6 sm:p-8 shadow-xl shadow-black/20">
          {/* Chart Header + Legend */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5">
            <div>
              <h3 className="text-xl font-bold tracking-tight text-fg sm:text-2xl">
                {result.target} — Active Contributors
              </h3>
              <p className="mt-1 text-sm text-fg-muted">
                Merged vs. Open PRs on {result.target} · {formattedDate}
              </p>
              <p className="mt-0.5 text-xs text-fg-subtle">
                {hideBots ? 'Excludes known bots' : 'Includes bots'}
                {excludedSet.size > 0
                  ? ` and ${Array.from(excludedSet).join(', ')}`
                  : ''}
                {' · '}Click any contributor to open their GitPulse profile
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-fg">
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
              No merged or open PRs found in the latest {result.scannedCount} pull requests.
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <div className="min-w-[600px]">
                {/* Rows + vertical gridlines */}
                <div className="relative">
                  {/* Gridlines positioned over the bar column */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-[190px] right-[140px]"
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
                    {withMerged.map((c) => {
                      const isYou = highlightLower !== '' && c.login.toLowerCase() === highlightLower;
                      const mergedPct = (c.merged / axis.max) * 100;
                      const openPct = (c.open / axis.max) * 100;
                      const totalPct = mergedPct + openPct;
                      const summary =
                        c.open > 0
                          ? `${c.merged} merged · ${c.open} open`
                          : `${c.merged} merged`;

                      return (
                        <button
                          key={c.login}
                          type="button"
                          onClick={() => onTrackUser(c.login)}
                          className={`group flex w-full cursor-pointer items-center rounded-lg px-2 py-1.5 text-left transition-colors ${
                            isYou
                              ? 'border border-sky-500/60 bg-sky-500/12 ring-1 ring-sky-500/25'
                              : 'border border-transparent hover:bg-surface-elevated/60'
                          }`}
                        >
                          <span
                            translate="no"
                            className={`w-[182px] shrink-0 truncate pr-4 text-right font-mono text-xs font-medium ${
                              isYou
                                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                                : 'text-fg group-hover:text-accent'
                            }`}
                          >
                            {c.login}
                            {isYou ? ' (you)' : ''}
                          </span>

                          <div className="relative mr-[132px] h-5 flex-1">
                            <div
                              className="flex h-full overflow-hidden rounded-[4px] transition-[width] duration-500 ease-out"
                              style={{ width: `${Math.max(totalPct, 1)}%` }}
                            >
                              <div
                                className="h-full bg-emerald-500"
                                style={{
                                  width: `${(c.merged / (c.merged + c.open)) * 100}%`,
                                }}
                              />
                              {c.open > 0 && (
                                <div
                                  className="h-full bg-amber-500"
                                  style={{
                                    width: `${(c.open / (c.merged + c.open)) * 100}%`,
                                  }}
                                />
                              )}
                            </div>
                            <span
                              style={{ left: `calc(${Math.max(totalPct, 1)}% + 10px)` }}
                              className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-xs tabular-nums ${
                                isYou
                                  ? 'text-sky-600 dark:text-sky-400 font-semibold'
                                  : 'text-fg-muted'
                              }`}
                            >
                              {summary}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Subtle divider between merged contributors and open-only contributors */}
                  {withMerged.length > 0 && openOnly.length > 0 && (
                    <div className="relative z-10 my-3 border-t border-border-subtle" />
                  )}

                  {/* Bottom section: Open PRs only */}
                  <div className="relative z-10 space-y-1.5">
                    {openOnly.map((c) => {
                      const isYou = highlightLower !== '' && c.login.toLowerCase() === highlightLower;
                      const openPct = (c.open / axis.max) * 100;
                      const summary = `0 merged · ${c.open} open`;

                      return (
                        <button
                          key={c.login}
                          type="button"
                          onClick={() => onTrackUser(c.login)}
                          className={`group flex w-full cursor-pointer items-center rounded-lg px-2 py-1.5 text-left transition-colors ${
                            isYou
                              ? 'border border-sky-500/60 bg-sky-500/12 ring-1 ring-sky-500/25'
                              : 'border border-transparent hover:bg-surface-elevated/60'
                          }`}
                        >
                          <span
                            translate="no"
                            className={`w-[182px] shrink-0 truncate pr-4 text-right font-mono text-xs font-medium ${
                              isYou
                                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                                : 'text-fg group-hover:text-accent'
                            }`}
                          >
                            {c.login}
                            {isYou ? ' (you)' : ''}
                          </span>

                          <div className="relative mr-[132px] h-5 flex-1">
                            <div
                              className="h-full rounded-[4px] bg-amber-500 transition-[width] duration-500 ease-out"
                              style={{ width: `${Math.max(openPct, 1)}%` }}
                            />
                            <span
                              style={{ left: `calc(${Math.max(openPct, 1)}% + 10px)` }}
                              className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-xs tabular-nums ${
                                isYou
                                  ? 'text-sky-600 dark:text-sky-400 font-semibold'
                                  : 'text-fg-muted'
                              }`}
                            >
                              {summary}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* X-axis line & ticks */}
                  <div className="relative mt-4 h-6 border-t border-border">
                    <div className="absolute inset-x-0 top-1.5 left-[190px] right-[140px]">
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

          {/* Footer metadata matching screenshot */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-subtle">
            <div>
              <p>
                Source: GitHub Search API &amp; last {result.scannedCount} PRs on {result.target}{' '}
                ({result.totalFound.toLocaleString()} total).
              </p>
              <p className="mt-0.5">
                Top section: contributors with merged PRs | Bottom section: contributors with open
                PRs only
              </p>
            </div>
            <span className="font-mono">Updated {timeAgo(result.scannedAt)}</span>
          </div>
        </section>
      )}
    </div>
  );
}

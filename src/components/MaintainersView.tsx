import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderGit2,
  GitMerge,
  KeyRound,
  Loader2,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { type CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { fetchOrgMaintainers, GitHubApiError } from '../services/github';
import type { OrgScanResult, RateLimitInfo } from '../types/github';
import { normalizeOrgOrRepo, timeAgo } from '../utils/format';
import { handleSpotlightMove } from '../utils/spotlight';

interface MaintainersViewProps {
  initialTarget?: string;
  hasToken: boolean;
  onRateLimit: (info: RateLimitInfo) => void;
  onTrackUser: (login: string) => void;
  onOpenTokenModal: () => void;
  onTargetChange: (target: string) => void;
}

const SAMPLE_ORGS = ['AlgoUniversity-Elevate', 'openMF', 'rapid7', 'facebook/react'];

export function MaintainersView({
  initialTarget = '',
  hasToken,
  onRateLimit,
  onTrackUser,
  onOpenTokenModal,
  onTargetChange,
}: MaintainersViewProps) {
  const [input, setInput] = useState(initialTarget);
  const [sampleSize, setSampleSize] = useState<number>(15);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<GitHubApiError | Error | null>(null);
  const [result, setResult] = useState<OrgScanResult | null>(null);
  const [repoFilter, setRepoFilter] = useState<string>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const autoRanRef = useRef(false);

  const runScan = async (raw: string, size = sampleSize) => {
    const parsed = normalizeOrgOrRepo(raw);
    if (!parsed) {
      setError(
        new Error('Enter a valid GitHub org (e.g. openMF) or repo (e.g. facebook/react).')
      );
      return;
    }

    setLoading(true);
    setError(null);
    setProgress({ done: 0, total: size });
    setRepoFilter('all');
    setExpanded({});
    onTargetChange(parsed.value);

    try {
      const scan = await fetchOrgMaintainers(
        parsed.value,
        parsed.isRepo,
        size,
        onRateLimit,
        (done, total) => setProgress({ done, total })
      );
      setResult(scan);
      setInput(parsed.value);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to scan merged PRs.'));
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  useEffect(() => {
    if (autoRanRef.current || !initialTarget.trim()) return;
    autoRanRef.current = true;
    void runScan(initialTarget, sampleSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runScan(input, sampleSize);
  };

  const filteredMaintainers = useMemo(() => {
    if (!result) return [];
    if (repoFilter === 'all') return result.maintainers;
    return result.maintainers
      .map((m) => {
        const prsInRepo = m.recentPrs.filter((p) => p.repoFullName === repoFilter);
        if (prsInRepo.length === 0) return null;
        return {
          ...m,
          mergedCount: prsInRepo.length,
          recentPrs: prsInRepo,
          lastMergedAt: prsInRepo[0].merged_at,
        };
      })
      .filter((m): m is NonNullable<typeof m> => m !== null)
      .sort((a, b) => b.mergedCount - a.mergedCount);
  }, [result, repoFilter]);

  const totalDisplayedMerges = useMemo(
    () => filteredMaintainers.reduce((acc, m) => acc + m.mergedCount, 0),
    [filteredMaintainers]
  );

  const isRateLimit = error instanceof GitHubApiError && error.isRateLimit;
  const isAuthError = error instanceof GitHubApiError && error.isAuthError;

  return (
    <div className="space-y-5">
      {/* Scanner Hero Card */}
      <section
        onPointerMove={handleSpotlightMove}
        style={
          {
            '--glow-color': 'var(--pr-merged)',
            '--glow-color-alt': 'var(--accent-secondary)',
          } as CSSProperties
        }
        className="spotlight-card hero-spotlight relative overflow-hidden rounded-3xl border border-border bg-surface/90 p-6 sm:p-8 shadow-xl shadow-black/20"
      >
        <div className="hero-dots pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative z-10">
          <p className="inline-flex items-center gap-2 rounded-full border border-pr-merged/35 bg-pr-merged/12 px-3 py-1 text-xs font-medium text-pr-merged">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Maintainer Finder
          </p>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            See who actually merges PRs.
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-fg-muted">
            Enter a GitHub organization or <code className="font-mono text-fg">owner/repo</code> to
            scan recent merged pull requests and uncover active maintainers — ranked by merges, with
            direct profile links.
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
                placeholder="org or owner/repo (e.g. openMF)…"
                className="h-10 w-full rounded-xl border border-border bg-canvas/90 pr-3 pl-10 text-sm text-fg placeholder:text-fg-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </div>

            <label className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-canvas/90 px-3 text-xs">
              <span className="text-fg-subtle">Scan last</span>
              <select
                aria-label="Number of merged PRs to scan"
                value={sampleSize}
                onChange={(e) => setSampleSize(Number(e.target.value))}
                className="h-full cursor-pointer bg-transparent font-mono font-semibold text-fg focus:outline-none"
              >
                <option value={15}>15 PRs</option>
                <option value={25}>25 PRs</option>
                <option value={40}>40 PRs</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-pr-merged to-accent-secondary px-5 text-sm font-semibold text-white shadow-lg shadow-pr-merged/20 transition-[opacity,transform] duration-150 hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <GitMerge className="h-4 w-4" aria-hidden="true" />}
              {loading ? 'Scanning…' : 'Find Maintainers'}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-fg-subtle">Try:</span>
            {SAMPLE_ORGS.map((org) => (
              <button
                key={org}
                type="button"
                disabled={loading}
                onClick={() => {
                  setInput(org);
                  void runScan(org, sampleSize);
                }}
                className="cursor-pointer rounded-lg border border-border-subtle bg-canvas/70 px-2.5 py-1 font-mono text-fg-muted transition-colors hover:border-pr-merged/60 hover:text-pr-merged disabled:opacity-50"
              >
                {org}
              </button>
            ))}
          </div>

          {!hasToken && (
            <p className="mt-3 text-[11px] text-fg-subtle">
              Tip: Each uncached PR uses 1 Core API call (cached permanently after first scan).{' '}
              <button
                type="button"
                onClick={onOpenTokenModal}
                className="cursor-pointer font-medium text-accent hover:text-accent-hover underline underline-offset-2"
              >
                Add a free token
              </button>{' '}
              for 5,000 req/hr.
            </p>
          )}
        </div>
      </section>

      {/* Progress Bar */}
      {loading && progress && (
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-fg-muted">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-pr-merged" aria-hidden="true" />
              Checking who merged each PR…
            </span>
            <span className="font-mono tabular-nums text-fg">
              {progress.done} / {progress.total}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pr-merged to-accent-secondary transition-[width] duration-200"
              style={{
                width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
      )}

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

      {/* Results */}
      {result && !loading && (
        <div className="animate-view-swap space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
              <span className="font-mono font-semibold text-fg">{result.target}</span>
              <span>
                <strong className="text-pr-merged tabular-nums">{filteredMaintainers.length}</strong>{' '}
                maintainer{filteredMaintainers.length === 1 ? '' : 's'}
              </span>
              <span>
                <strong className="text-fg tabular-nums">{totalDisplayedMerges}</strong> merged PR
                {totalDisplayedMerges === 1 ? '' : 's'} resolved
              </span>
              <span className="text-fg-subtle tabular-nums">
                ({result.cacheHits} from cache)
              </span>
            </div>

            {result.repos.length > 1 && (
              <select
                aria-label="Filter by repository"
                value={repoFilter}
                onChange={(e) => setRepoFilter(e.target.value)}
                className="max-w-[240px] rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
              >
                <option value="all">All repos ({result.repos.length})</option>
                {result.repos.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            )}
          </div>

          {filteredMaintainers.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface py-12 text-center text-sm text-fg-muted">
              No merged PRs found for <code className="font-mono text-fg">{result.target}</code>.
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredMaintainers.map((m, idx) => {
                const share =
                  totalDisplayedMerges > 0
                    ? Math.round((m.mergedCount / totalDisplayedMerges) * 100)
                    : 0;
                const isOpen = Boolean(expanded[m.login]);

                return (
                  <article
                    key={m.login}
                    onPointerMove={handleSpotlightMove}
                    style={
                      {
                        '--glow-color': idx === 0 ? 'var(--pr-merged)' : 'var(--accent)',
                      } as CSSProperties
                    }
                    className="spotlight-card rounded-2xl border border-border bg-surface p-4 transition-[border-color,background-color] duration-150 hover:border-pr-merged/55"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="w-6 shrink-0 text-center font-mono text-xs font-bold text-fg-subtle tabular-nums">
                          #{idx + 1}
                        </span>
                        <img
                          src={m.avatar_url}
                          alt={m.login}
                          width={44}
                          height={44}
                          loading="lazy"
                          className="h-11 w-11 shrink-0 rounded-full border border-border"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={m.html_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              translate="no"
                              className="inline-flex items-center gap-1 font-mono text-sm font-bold text-fg hover:text-pr-merged"
                            >
                              @{m.login}
                              <ExternalLink className="h-3 w-3 text-fg-subtle" aria-hidden="true" />
                            </a>
                            <span className="rounded-full bg-pr-merged/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-pr-merged tabular-nums">
                              {m.mergedCount} merged ({share}%)
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fg-subtle">
                            <span className="inline-flex items-center gap-1">
                              <FolderGit2 className="h-3 w-3" aria-hidden="true" />
                              {m.repos.length} repo{m.repos.length === 1 ? '' : 's'}
                            </span>
                            <span>Last merged {timeAgo(m.lastMergedAt)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onTrackUser(m.login)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent"
                          title={`Track @${m.login}'s PRs & issues in GitPulse`}
                        >
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Track Profile
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpanded((prev) => ({ ...prev, [m.login]: !prev[m.login] }))
                          }
                          aria-expanded={isOpen}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-fg-muted transition-colors hover:text-fg"
                        >
                          PRs
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Visual merge share bar */}
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-pr-merged to-accent-secondary"
                        style={{ width: `${Math.max(share, 3)}%` }}
                      />
                    </div>

                    {isOpen && (
                      <div className="mt-3 space-y-1.5 border-t border-border-subtle pt-3">
                        {m.recentPrs.map((pr) => (
                          <a
                            key={pr.id}
                            href={pr.html_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas/60 px-3 py-2 text-xs transition-colors hover:bg-surface-elevated"
                          >
                            <div className="min-w-0 flex-1 truncate">
                              <span className="font-mono text-fg-subtle">
                                {pr.repoFullName} #{pr.number}
                              </span>{' '}
                              <span className="font-medium text-fg">{pr.title}</span>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-fg-subtle">
                              by @{pr.authorLogin} · {timeAgo(pr.merged_at)}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchGitHubUser,
  fetchUserIssues,
  fetchUserPullRequests,
  GitHubApiError,
} from '../services/github';
import type {
  GitHubUser,
  IssueSummary,
  PollIntervalMs,
  PrUpdateEvent,
  PullRequestSummary,
  RateLimitInfo,
  UnreadInfo,
  WatchlistEntry,
} from '../types/github';
import {
  DEMO_EVENTS,
  DEMO_ISSUES,
  DEMO_PRS,
  DEMO_UNREAD,
  DEMO_USER,
} from '../utils/demoData';
import {
  diffPullRequests,
  loadCachedProfile,
  loadEvents,
  loadRecentUsers,
  loadSnapshots,
  loadWatchlist,
  saveCachedProfile,
  saveEvents,
  saveRecentUser,
  saveSnapshots,
  saveWatchlist,
} from '../utils/storage';

const PROFILE_CACHE_TTL_MS = 120_000; // 2 minutes

export function usePrTracker() {
  const [username, setUsername] = useState('');
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [prs, setPrs] = useState<PullRequestSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [issues, setIssues] = useState<IssueSummary[]>([]);
  const [issuesTotalCount, setIssuesTotalCount] = useState(0);
  const [issuesPage, setIssuesPage] = useState(1);
  const [loadingMoreIssues, setLoadingMoreIssues] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<GitHubApiError | Error | null>(null);
  const [isDemo, setIsDemo] = useState(false);

  const [unreadMap, setUnreadMap] = useState<Record<number, UnreadInfo>>({});
  const [events, setEvents] = useState<PrUpdateEvent[]>([]);
  const [recentUsers, setRecentUsers] = useState<string[]>(() => loadRecentUsers());
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => loadWatchlist());

  const [coreRate, setCoreRate] = useState<RateLimitInfo | null>(null);
  const [searchRate, setSearchRate] = useState<RateLimitInfo | null>(null);

  const [pollInterval, setPollInterval] = useState<PollIntervalMs>(300_000); // 5m default
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [nextPollInSec, setNextPollInSec] = useState<number>(0);

  const activeUserRef = useRef('');
  const isDemoRef = useRef(false);

  const handleRateLimit = useCallback((info: RateLimitInfo) => {
    if (info.bucket === 'core') setCoreRate(info);
    else setSearchRate(info);
  }, []);

  const loadProfile = useCallback(
    async (rawUsername: string, opts: { silent?: boolean; force?: boolean } = {}) => {
      const target = rawUsername.trim().replace(/^@/, '');
      if (!target) return;

      const isSameUser = activeUserRef.current.toLowerCase() === target.toLowerCase() && !isDemoRef.current;
      const cached = loadCachedProfile(target);

      // Serve fresh cache on normal loads (prevents burning 10/min Search quota on page refreshes)
      if (!opts.silent && !opts.force && cached) {
        const ageMs = Date.now() - new Date(cached.cachedAt).getTime();
        if (ageMs < PROFILE_CACHE_TTL_MS) {
          setUser(cached.user);
          setPrs(cached.prs);
          setTotalCount(cached.totalCount);
          setIssues(cached.issues);
          setIssuesTotalCount(cached.issuesTotalCount);
          setIssuesPage(1);
          setPage(1);
          setUsername(target);
          activeUserRef.current = target;
          isDemoRef.current = false;
          setIsDemo(false);
          setEvents(loadEvents(target));
          setLastSyncedAt(cached.cachedAt);
          setRecentUsers(saveRecentUser(target));
          setError(null);
          return;
        }
      }

      if (opts.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const [profile, prRes, issuesRes] = await Promise.all([
          isSameUser && opts.silent ? Promise.resolve(null) : fetchGitHubUser(target, handleRateLimit),
          fetchUserPullRequests(target, 1, 100, handleRateLimit),
          isSameUser && opts.silent
            ? Promise.resolve(null)
            : fetchUserIssues(target, 1, 100, handleRateLimit).catch(() => null),
        ]);

        const prevSnap = loadSnapshots(target);
        if (prevSnap) {
          const diff = diffPullRequests(prevSnap, prRes.items);
          if (Object.keys(diff.unreadMap).length > 0) {
            setUnreadMap((prev) => (isSameUser ? { ...prev, ...diff.unreadMap } : diff.unreadMap));
          } else if (!isSameUser) {
            setUnreadMap({});
          }

          if (diff.events.length > 0) {
            setEvents((prev) => {
              const base = isSameUser ? prev : loadEvents(target);
              const merged = [...diff.events, ...base].slice(0, 100);
              saveEvents(target, merged);
              return merged;
            });
          } else if (!isSameUser) {
            setEvents(loadEvents(target));
          }
        } else {
          // First time tracking this user — establish baseline snapshot
          saveSnapshots(target, prRes.items);
          setUnreadMap({});
          setEvents([]);
        }

        if (profile) {
          setUser(profile);
          setWatchlist((prev) => {
            const idx = prev.findIndex(
              (entry) => entry.login.toLowerCase() === profile.login.toLowerCase()
            );
            if (idx === -1) return prev;
            const next = [...prev];
            next[idx] = {
              ...next[idx],
              login: profile.login,
              name: profile.name,
              avatar_url: profile.avatar_url,
            };
            return saveWatchlist(next);
          });
        }
        setPrs(prRes.items);
        setTotalCount(prRes.totalCount);
        if (issuesRes !== null) {
          setIssues(issuesRes.items);
          setIssuesTotalCount(issuesRes.totalCount);
          setIssuesPage(1);
        } else if (!isSameUser) {
          setIssues([]);
          setIssuesTotalCount(0);
          setIssuesPage(1);
        }
        setPage(1);
        setUsername(target);
        activeUserRef.current = target;
        isDemoRef.current = false;
        setIsDemo(false);
        const nowIso = new Date().toISOString();
        setLastSyncedAt(nowIso);
        setRecentUsers(saveRecentUser(target));
        setError(null);

        const resolvedUser = profile ?? cached?.user ?? null;
        if (resolvedUser) {
          saveCachedProfile(target, {
            user: resolvedUser,
            prs: prRes.items,
            totalCount: prRes.totalCount,
            issues: issuesRes !== null ? issuesRes.items : cached?.issues ?? [],
            issuesTotalCount:
              issuesRes !== null ? issuesRes.totalCount : cached?.issuesTotalCount ?? 0,
            cachedAt: nowIso,
          });
        }
      } catch (err) {
        const apiErr = err instanceof Error ? err : new Error('Failed to fetch GitHub data');
        // Fall back to cached data on rate limit so users still see the dashboard
        if (apiErr instanceof GitHubApiError && apiErr.isRateLimit && cached) {
          setUser(cached.user);
          setPrs(cached.prs);
          setTotalCount(cached.totalCount);
          setIssues(cached.issues);
          setIssuesTotalCount(cached.issuesTotalCount);
          setUsername(target);
          activeUserRef.current = target;
          isDemoRef.current = false;
          setIsDemo(false);
          setEvents(loadEvents(target));
          setLastSyncedAt(cached.cachedAt);
        }
        setError(apiErr);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [handleRateLimit]
  );

  const loadMore = useCallback(async () => {
    if (!activeUserRef.current || isDemoRef.current || loadingMore) return;
    if (prs.length >= totalCount) return;

    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const prRes = await fetchUserPullRequests(activeUserRef.current, nextPage, 100, handleRateLimit);
      setPrs((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const unique = prRes.items.filter((p) => !seen.has(p.id));
        return [...prev, ...unique];
      });
      setPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load more PRs'));
    } finally {
      setLoadingMore(false);
    }
  }, [handleRateLimit, loadingMore, page, prs.length, totalCount]);

  const loadMoreIssues = useCallback(async () => {
    if (!activeUserRef.current || isDemoRef.current || loadingMoreIssues) return;
    if (issues.length >= issuesTotalCount) return;

    setLoadingMoreIssues(true);
    try {
      const nextPage = issuesPage + 1;
      const res = await fetchUserIssues(activeUserRef.current, nextPage, 100, handleRateLimit);
      setIssues((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const unique = res.items.filter((i) => !seen.has(i.id));
        return [...prev, ...unique];
      });
      setIssuesPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load more issues'));
    } finally {
      setLoadingMoreIssues(false);
    }
  }, [handleRateLimit, issues.length, issuesPage, issuesTotalCount, loadingMoreIssues]);

  const loadDemo = useCallback(() => {
    setError(null);
    setUser(DEMO_USER);
    setPrs(DEMO_PRS);
    setTotalCount(DEMO_PRS.length);
    setIssues(DEMO_ISSUES);
    setIssuesTotalCount(DEMO_ISSUES.length);
    setIssuesPage(1);
    setPage(1);
    setUsername(DEMO_USER.login);
    activeUserRef.current = DEMO_USER.login;
    isDemoRef.current = true;
    setIsDemo(true);
    setUnreadMap(DEMO_UNREAD);
    setEvents(DEMO_EVENTS);
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const refresh = useCallback(() => {
    if (!activeUserRef.current) return;
    if (isDemoRef.current) {
      // Simulate a fresh comment arriving on an open PR in demo mode
      setRefreshing(true);
      setTimeout(() => {
        setPrs((prev) => {
          const updated = prev.map((p) =>
            p.id === 1003
              ? { ...p, comments: p.comments + 1, updated_at: new Date().toISOString(), status: 'open' as const, draft: false }
              : p
          );
          return updated;
        });
        const target = prs.find((p) => p.id === 1003);
        if (target) {
          const now = new Date().toISOString();
          setUnreadMap((prev) => ({
            ...prev,
            1003: {
              commentDelta: (prev[1003]?.commentDelta ?? 0) + 1,
              statusChanged: target.status === 'draft' ? true : prev[1003]?.statusChanged ?? false,
              previousStatus: target.status === 'draft' ? 'draft' : prev[1003]?.previousStatus,
              isNewPr: false,
              updatedSinceSeen: true,
              detectedAt: now,
            },
          }));
          setEvents((prev) => [
            {
              id: `demo-sim-${Date.now()}`,
              prId: target.id,
              prNumber: target.number,
              prTitle: target.title,
              repoFullName: target.repoFullName,
              prUrl: target.html_url,
              kind: 'new_comments',
              summary: target.status === 'draft' ? 'Marked ready for review & +1 comment' : '+1 new comment',
              detectedAt: now,
              commentDelta: 1,
            },
            ...prev,
          ]);
        }
        setLastSyncedAt(new Date().toISOString());
        setRefreshing(false);
      }, 450);
      return;
    }
    void loadProfile(activeUserRef.current, { silent: true, force: true });
  }, [loadProfile, prs]);

  const markPrRead = useCallback(
    (prId: number) => {
      setUnreadMap((prev) => {
        if (!prev[prId]) return prev;
        const next = { ...prev };
        delete next[prId];
        return next;
      });
      if (!isDemoRef.current && activeUserRef.current) {
        const pr = prs.find((p) => p.id === prId);
        if (pr) {
          const snap = loadSnapshots(activeUserRef.current) ?? {};
          snap[prId] = { updated_at: pr.updated_at, comments: pr.comments, status: pr.status };
          try {
            localStorage.setItem(
              `pr-pulse:snapshot:${activeUserRef.current.toLowerCase()}`,
              JSON.stringify(snap)
            );
          } catch {
            // ignore
          }
        }
      }
    },
    [prs]
  );

  const markAllRead = useCallback(() => {
    setUnreadMap({});
    if (!isDemoRef.current && activeUserRef.current) {
      saveSnapshots(activeUserRef.current, prs);
    }
  }, [prs]);

  const clearEvents = useCallback(() => {
    setEvents([]);
    if (!isDemoRef.current && activeUserRef.current) {
      saveEvents(activeUserRef.current, []);
    }
  }, []);

  const isWatchlisted = useCallback(
    (login: string) => watchlist.some((e) => e.login.toLowerCase() === login.toLowerCase()),
    [watchlist]
  );

  const toggleWatchlist = useCallback((profile: GitHubUser) => {
    if (isDemoRef.current) return;
    setWatchlist((prev) => {
      const exists = prev.some((e) => e.login.toLowerCase() === profile.login.toLowerCase());
      const next = exists
        ? prev.filter((e) => e.login.toLowerCase() !== profile.login.toLowerCase())
        : [
            {
              login: profile.login,
              name: profile.name,
              avatar_url: profile.avatar_url,
              savedAt: new Date().toISOString(),
            },
            ...prev,
          ];
      return saveWatchlist(next);
    });
  }, []);

  const removeWatchlistUser = useCallback((login: string) => {
    setWatchlist((prev) =>
      saveWatchlist(prev.filter((e) => e.login.toLowerCase() !== login.toLowerCase()))
    );
  }, []);

  // Auto-polling timer + countdown
  useEffect(() => {
    if (!user || pollInterval === 0 || isDemo) {
      setNextPollInSec(0);
      return;
    }

    let remaining = Math.floor(pollInterval / 1000);
    setNextPollInSec(remaining);

    const tick = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        remaining = Math.floor(pollInterval / 1000);
        void loadProfile(activeUserRef.current, { silent: true, force: true });
      }
      setNextPollInSec(remaining);
    }, 1000);

    return () => window.clearInterval(tick);
  }, [user, pollInterval, isDemo, loadProfile, lastSyncedAt]);

  return {
    username,
    user,
    prs,
    totalCount,
    issues,
    issuesTotalCount,
    hasMoreIssues: issues.length < issuesTotalCount,
    loadingMoreIssues,
    hasMore: prs.length < totalCount,
    loading,
    refreshing,
    loadingMore,
    error,
    isDemo,
    unreadMap,
    unreadCount: Object.keys(unreadMap).length,
    events,
    recentUsers,
    watchlist,
    isWatchlisted,
    toggleWatchlist,
    removeWatchlistUser,
    coreRate,
    searchRate,
    pollInterval,
    setPollInterval,
    lastSyncedAt,
    nextPollInSec,
    handleRateLimit,
    loadProfile,
    loadMore,
    loadMoreIssues,
    loadDemo,
    refresh,
    markPrRead,
    markAllRead,
    clearEvents,
  };
}

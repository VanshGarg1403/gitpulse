import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchGitHubUser,
  fetchUserIssues,
  fetchUserPullRequests,
  GitHubApiError,
  SEARCH_API_MAX_ITEMS,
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
import { normalizeGitHubUsername } from '../utils/format';
import {
  dedupeEvents,
  diffIssues,
  diffPullRequests,
  loadCachedProfile,
  loadEvents,
  loadIssueSnapshots,
  loadRecentUsers,
  loadSnapshots,
  loadUnreadMap,
  loadWatchlist,
  mergeById,
  saveCachedProfile,
  saveEvents,
  saveIssueSnapshots,
  saveRecentUser,
  saveSingleSnapshot,
  saveSnapshots,
  saveUnreadMap,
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
  const lastPollAtRef = useRef(0);

  const handleRateLimit = useCallback((info: RateLimitInfo) => {
    if (info.bucket === 'core') setCoreRate(info);
    else setSearchRate(info);
  }, []);

  const loadProfile = useCallback(
    async (rawUsername: string, opts: { silent?: boolean; force?: boolean } = {}) => {
      const target = normalizeGitHubUsername(rawUsername);
      if (!target) {
        if (!opts.silent) {
          setError(
            new Error(
              'Enter a valid GitHub username (e.g. torvalds) or profile URL — no spaces or invalid characters.'
            )
          );
        }
        return;
      }

      const isSameUser = activeUserRef.current.toLowerCase() === target.toLowerCase();
      const cached = loadCachedProfile(target);

      // Serve fresh cache on normal loads (prevents burning Search quota on page refreshes)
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
          setUnreadMap(loadUnreadMap(target));
          setEvents(loadEvents(target));
          setLastSyncedAt(cached.cachedAt);
          lastPollAtRef.current = new Date(cached.cachedAt).getTime();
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
          fetchUserIssues(target, 1, 100, handleRateLimit).catch(() => null),
        ]);

        // Diff PRs against saved snapshot, persist unread badges & advance baseline snapshot
        const prevSnap = loadSnapshots(target);
        const persistedUnread = loadUnreadMap(target);
        let nextUnread: Record<number, UnreadInfo> = persistedUnread;
        let incomingEvents: PrUpdateEvent[] = [];

        if (prevSnap) {
          const diff = diffPullRequests(prevSnap, prRes.items);
          nextUnread = { ...persistedUnread, ...diff.unreadMap };
          incomingEvents = [...incomingEvents, ...diff.events];
          saveSnapshots(target, prRes.items);
          saveUnreadMap(target, nextUnread);
        } else {
          nextUnread = {};
          saveSnapshots(target, prRes.items);
          saveUnreadMap(target, {});
        }
        setUnreadMap(nextUnread);

        // Diff Issues against saved issue snapshot when available
        if (issuesRes !== null) {
          const prevIssueSnap = loadIssueSnapshots(target);
          if (prevIssueSnap) {
            incomingEvents = [...incomingEvents, ...diffIssues(prevIssueSnap, issuesRes.items)];
          }
          saveIssueSnapshots(target, issuesRes.items);
        }

        if (incomingEvents.length > 0) {
          const merged = dedupeEvents(incomingEvents, loadEvents(target));
          saveEvents(target, merged);
          setEvents(merged);
        } else if (!isSameUser) {
          setEvents(loadEvents(target));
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

        // Preserve loaded pagination during silent refreshes
        setPrs((prev) => mergeById(prRes.items, prev, isSameUser && Boolean(opts.silent)));
        setTotalCount(prRes.totalCount);
        if (issuesRes !== null) {
          setIssues((prev) => mergeById(issuesRes.items, prev, isSameUser && Boolean(opts.silent)));
          setIssuesTotalCount(issuesRes.totalCount);
          if (!(isSameUser && opts.silent)) setIssuesPage(1);
        } else if (!isSameUser) {
          setIssues([]);
          setIssuesTotalCount(0);
          setIssuesPage(1);
        }
        if (!(isSameUser && opts.silent)) setPage(1);

        setUsername(target);
        activeUserRef.current = target;
        const nowIso = new Date().toISOString();
        setLastSyncedAt(nowIso);
        lastPollAtRef.current = Date.now();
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
        if (apiErr instanceof GitHubApiError && apiErr.isRateLimit && cached) {
          setUser(cached.user);
          setPrs(cached.prs);
          setTotalCount(cached.totalCount);
          setIssues(cached.issues);
          setIssuesTotalCount(cached.issuesTotalCount);
          setUsername(target);
          activeUserRef.current = target;
          setUnreadMap(loadUnreadMap(target));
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

  const effectiveTotalCount = Math.min(totalCount, SEARCH_API_MAX_ITEMS);
  const effectiveIssuesTotalCount = Math.min(issuesTotalCount, SEARCH_API_MAX_ITEMS);

  const loadMore = useCallback(async () => {
    if (!activeUserRef.current || loadingMore) return;
    if (prs.length >= effectiveTotalCount) return;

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
  }, [effectiveTotalCount, handleRateLimit, loadingMore, page, prs.length]);

  const loadMoreIssues = useCallback(async () => {
    if (!activeUserRef.current || loadingMoreIssues) return;
    if (issues.length >= effectiveIssuesTotalCount) return;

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
  }, [effectiveIssuesTotalCount, handleRateLimit, issues.length, issuesPage, loadingMoreIssues]);

  const refresh = useCallback(() => {
    if (!activeUserRef.current) return;
    void loadProfile(activeUserRef.current, { silent: true, force: true });
  }, [loadProfile]);

  const markPrRead = useCallback(
    (prId: number) => {
      setUnreadMap((prev) => {
        if (!prev[prId]) return prev;
        const next = { ...prev };
        delete next[prId];
        if (activeUserRef.current) saveUnreadMap(activeUserRef.current, next);
        return next;
      });
      if (activeUserRef.current) {
        const pr = prs.find((p) => p.id === prId);
        if (pr) saveSingleSnapshot(activeUserRef.current, pr);
      }
    },
    [prs]
  );

  const markAllRead = useCallback(() => {
    setUnreadMap({});
    if (activeUserRef.current) {
      saveUnreadMap(activeUserRef.current, {});
      saveSnapshots(activeUserRef.current, prs);
    }
  }, [prs]);

  const clearEvents = useCallback(() => {
    setEvents([]);
    if (activeUserRef.current) {
      saveEvents(activeUserRef.current, []);
    }
  }, []);

  const isWatchlisted = useCallback(
    (login: string) => watchlist.some((e) => e.login.toLowerCase() === login.toLowerCase()),
    [watchlist]
  );

  const toggleWatchlist = useCallback((profile: GitHubUser) => {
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

  // Auto-polling timer + countdown (pauses while tab is hidden)
  useEffect(() => {
    if (!user || pollInterval === 0) {
      setNextPollInSec(0);
      return;
    }

    let remaining = Math.floor(pollInterval / 1000);
    setNextPollInSec(remaining);

    const tick = window.setInterval(() => {
      if (document.hidden) return;
      remaining -= 1;
      if (remaining <= 0) {
        remaining = Math.floor(pollInterval / 1000);
        void loadProfile(activeUserRef.current, { silent: true, force: true });
      }
      setNextPollInSec(remaining);
    }, 1000);

    const onVisibility = () => {
      if (document.hidden || !activeUserRef.current) return;
      if (Date.now() - lastPollAtRef.current >= pollInterval) {
        remaining = Math.floor(pollInterval / 1000);
        setNextPollInSec(remaining);
        void loadProfile(activeUserRef.current, { silent: true, force: true });
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, pollInterval, loadProfile, lastSyncedAt]);

  return {
    username,
    user,
    prs,
    totalCount,
    effectiveTotalCount,
    isPrsCapped: totalCount > SEARCH_API_MAX_ITEMS,
    issues,
    issuesTotalCount,
    effectiveIssuesTotalCount,
    isIssuesCapped: issuesTotalCount > SEARCH_API_MAX_ITEMS,
    hasMoreIssues: issues.length < effectiveIssuesTotalCount,
    loadingMoreIssues,
    hasMore: prs.length < effectiveTotalCount,
    loading,
    refreshing,
    loadingMore,
    error,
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
    refresh,
    markPrRead,
    markAllRead,
    clearEvents,
  };
}

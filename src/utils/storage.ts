import type {
  GitHubUser,
  IssueSummary,
  PrSnapshot,
  PrUpdateEvent,
  PullRequestSummary,
  UnreadInfo,
  WatchlistEntry,
} from '../types/github';

const RECENT_KEY = 'pr-pulse:recent-users';
const WATCHLIST_KEY = 'pr-pulse:watchlist';
const SNAPSHOT_PREFIX = 'pr-pulse:snapshot:';
const EVENTS_PREFIX = 'pr-pulse:events:';
const CACHE_PREFIX = 'pr-pulse:cache:';
const THEME_KEY = 'pr-pulse:theme';
const TOKEN_KEY = 'pr-pulse:github-token';

export function loadToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveToken(token: string): void {
  const clean = token.trim();
  try {
    if (clean) localStorage.setItem(TOKEN_KEY, clean);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface CachedProfileData {
  user: GitHubUser;
  prs: PullRequestSummary[];
  totalCount: number;
  issues: IssueSummary[];
  issuesTotalCount: number;
  cachedAt: string;
}

export function loadCachedProfile(username: string): CachedProfileData | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + username.toLowerCase());
    return raw ? (JSON.parse(raw) as CachedProfileData) : null;
  } catch {
    return null;
  }
}

export function saveCachedProfile(username: string, data: CachedProfileData): void {
  try {
    localStorage.setItem(CACHE_PREFIX + username.toLowerCase(), JSON.stringify(data));
  } catch {
    // ignore quota exceeded
  }
}

export function loadWatchlist(): WatchlistEntry[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    return raw ? (JSON.parse(raw) as WatchlistEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveWatchlist(entries: WatchlistEntry[]): WatchlistEntry[] {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
  return entries;
}

export function loadRecentUsers(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveRecentUser(username: string): string[] {
  const clean = username.trim();
  if (!clean) return loadRecentUsers();
  const next = [clean, ...loadRecentUsers().filter((u) => u.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadSnapshots(username: string): Record<number, PrSnapshot> | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_PREFIX + username.toLowerCase());
    return raw ? (JSON.parse(raw) as Record<number, PrSnapshot>) : null;
  } catch {
    return null;
  }
}

export function saveSnapshots(username: string, prs: PullRequestSummary[]): void {
  const map: Record<number, PrSnapshot> = {};
  for (const pr of prs) {
    map[pr.id] = {
      updated_at: pr.updated_at,
      comments: pr.comments,
      status: pr.status,
    };
  }
  try {
    localStorage.setItem(SNAPSHOT_PREFIX + username.toLowerCase(), JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadEvents(username: string): PrUpdateEvent[] {
  try {
    const raw = localStorage.getItem(EVENTS_PREFIX + username.toLowerCase());
    return raw ? (JSON.parse(raw) as PrUpdateEvent[]) : [];
  } catch {
    return [];
  }
}

export function saveEvents(username: string, events: PrUpdateEvent[]): void {
  try {
    localStorage.setItem(EVENTS_PREFIX + username.toLowerCase(), JSON.stringify(events.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadTheme(): 'dark' | 'light' {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function diffPullRequests(
  prev: Record<number, PrSnapshot>,
  current: PullRequestSummary[]
): { unreadMap: Record<number, UnreadInfo>; events: PrUpdateEvent[] } {
  const unreadMap: Record<number, UnreadInfo> = {};
  const events: PrUpdateEvent[] = [];
  const now = new Date().toISOString();

  for (const pr of current) {
    const old = prev[pr.id];
    if (!old) {
      unreadMap[pr.id] = {
        commentDelta: 0,
        statusChanged: false,
        isNewPr: true,
        updatedSinceSeen: true,
        detectedAt: now,
      };
      events.push({
        id: `evt-${pr.id}-new-${Date.now()}`,
        prId: pr.id,
        prNumber: pr.number,
        prTitle: pr.title,
        repoFullName: pr.repoFullName,
        prUrl: pr.html_url,
        kind: 'new_pr',
        summary: 'New pull request opened',
        detectedAt: pr.created_at,
      });
      continue;
    }

    const commentDelta = Math.max(0, pr.comments - old.comments);
    const statusChanged = pr.status !== old.status;
    const updatedSinceSeen =
      new Date(pr.updated_at).getTime() > new Date(old.updated_at).getTime() ||
      commentDelta > 0 ||
      statusChanged;

    if (!updatedSinceSeen) continue;

    unreadMap[pr.id] = {
      commentDelta,
      statusChanged,
      previousStatus: statusChanged ? old.status : undefined,
      isNewPr: false,
      updatedSinceSeen: true,
      detectedAt: now,
    };

    if (statusChanged) {
      events.push({
        id: `evt-${pr.id}-status-${Date.now()}`,
        prId: pr.id,
        prNumber: pr.number,
        prTitle: pr.title,
        repoFullName: pr.repoFullName,
        prUrl: pr.html_url,
        kind: 'status_changed',
        summary: `Status changed from ${old.status} → ${pr.status}`,
        detectedAt: pr.updated_at,
        fromStatus: old.status,
        toStatus: pr.status,
      });
    }

    if (commentDelta > 0) {
      events.push({
        id: `evt-${pr.id}-comments-${Date.now()}`,
        prId: pr.id,
        prNumber: pr.number,
        prTitle: pr.title,
        repoFullName: pr.repoFullName,
        prUrl: pr.html_url,
        kind: 'new_comments',
        summary: `+${commentDelta} new comment${commentDelta === 1 ? '' : 's'}`,
        detectedAt: pr.updated_at,
        commentDelta,
      });
    }

    if (!statusChanged && commentDelta === 0) {
      events.push({
        id: `evt-${pr.id}-upd-${Date.now()}`,
        prId: pr.id,
        prNumber: pr.number,
        prTitle: pr.title,
        repoFullName: pr.repoFullName,
        prUrl: pr.html_url,
        kind: 'updated',
        summary: 'PR updated (new commits, labels, or description)',
        detectedAt: pr.updated_at,
      });
    }
  }

  return { unreadMap, events };
}

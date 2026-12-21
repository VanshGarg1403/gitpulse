import type {
  ContributorProfileCheck,
  GitHubUser,
  IssueSnapshot,
  IssueSummary,
  PrSnapshot,
  PrUpdateEvent,
  PullRequestSummary,
  UnreadInfo,
  WatchlistEntry,
} from '../types/github';

const LEGACY_PREFIX = 'pr-pulse:';
const PREFIX = 'gitpulse:';

const RECENT_KEY = `${PREFIX}recent-users`;
const WATCHLIST_KEY = `${PREFIX}watchlist`;
const SNAPSHOT_PREFIX = `${PREFIX}snapshot:`;
const ISSUE_SNAPSHOT_PREFIX = `${PREFIX}issue-snapshot:`;
const UNREAD_PREFIX = `${PREFIX}unread:`;
const EVENTS_PREFIX = `${PREFIX}events:`;
const CACHE_PREFIX = `${PREFIX}cache:`;
const THEME_KEY = `${PREFIX}theme`;
const TOKEN_KEY = `${PREFIX}github-token`;
const MERGED_BY_KEY = `${PREFIX}merged-by-cache`;
const PROFILE_CHECK_KEY = `${PREFIX}profile-check-cache-v3`;
const PROFILE_CHECK_TTL_MS = 24 * 60 * 60 * 1000;

export function loadProfileSignalCache(): Record<string, ContributorProfileCheck> {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(PROFILE_CHECK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const fresh: Record<string, ContributorProfileCheck> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, ContributorProfileCheck>)) {
      if (v && v.checkedAt && now - Date.parse(v.checkedAt) < PROFILE_CHECK_TTL_MS) {
        fresh[k] = v;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

export function saveProfileSignalCache(entries: Record<string, ContributorProfileCheck>): void {
  migrateLegacyStorageKeys();
  try {
    const keys = Object.keys(entries);
    if (keys.length > 300) {
      const trimmed: Record<string, ContributorProfileCheck> = {};
      for (const k of keys.slice(keys.length - 300)) {
        trimmed[k] = entries[k];
      }
      localStorage.setItem(PROFILE_CHECK_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(PROFILE_CHECK_KEY, JSON.stringify(entries));
  } catch {
    // ignore quota exceeded
  }
}

export interface MergedByCacheEntry {
  login: string;
  avatar_url: string;
  html_url: string;
  merged_at: string | null;
}

export function loadMergedByCache(): Record<number, MergedByCacheEntry> {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(MERGED_BY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<number, MergedByCacheEntry>) : {};
  } catch {
    return {};
  }
}

export function saveMergedByCache(entries: Record<number, MergedByCacheEntry>): void {
  migrateLegacyStorageKeys();
  try {
    // Keep cache bounded to most recent 500 PRs to avoid bloating localStorage
    const keys = Object.keys(entries);
    if (keys.length > 500) {
      const trimmed: Record<number, MergedByCacheEntry> = {};
      for (const k of keys.slice(keys.length - 500)) {
        trimmed[Number(k)] = entries[Number(k)];
      }
      localStorage.setItem(MERGED_BY_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(MERGED_BY_KEY, JSON.stringify(entries));
  } catch {
    // ignore quota exceeded
  }
}

let migrated = false;

/** One-time lossless migration from legacy `pr-pulse:*` keys to `gitpulse:*`. */
function migrateLegacyStorageKeys(): void {
  if (migrated || typeof localStorage === 'undefined') return;
  migrated = true;
  try {
    const keysToMigrate: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LEGACY_PREFIX)) keysToMigrate.push(k);
    }
    for (const oldKey of keysToMigrate) {
      const newKey = PREFIX + oldKey.slice(LEGACY_PREFIX.length);
      if (localStorage.getItem(newKey) === null) {
        const val = localStorage.getItem(oldKey);
        if (val !== null) localStorage.setItem(newKey, val);
      }
      localStorage.removeItem(oldKey);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadToken(): string {
  migrateLegacyStorageKeys();
  try {
    return localStorage.getItem(TOKEN_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveToken(token: string): void {
  migrateLegacyStorageKeys();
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
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + username.toLowerCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedProfileData>;
    if (!parsed || !parsed.user || !Array.isArray(parsed.prs) || !parsed.cachedAt) return null;
    return {
      user: parsed.user,
      prs: parsed.prs,
      totalCount: typeof parsed.totalCount === 'number' ? parsed.totalCount : parsed.prs.length,
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
      issuesTotalCount:
        typeof parsed.issuesTotalCount === 'number'
          ? parsed.issuesTotalCount
          : Array.isArray(parsed.issues)
            ? parsed.issues.length
            : 0,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedProfile(username: string, data: CachedProfileData): void {
  migrateLegacyStorageKeys();
  try {
    localStorage.setItem(CACHE_PREFIX + username.toLowerCase(), JSON.stringify(data));
  } catch {
    // ignore quota exceeded
  }
}

export function loadWatchlist(): WatchlistEntry[] {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchlistEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveWatchlist(entries: WatchlistEntry[]): WatchlistEntry[] {
  migrateLegacyStorageKeys();
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
  return entries;
}

export function loadRecentUsers(): string[] {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveRecentUser(username: string): string[] {
  migrateLegacyStorageKeys();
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
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(SNAPSHOT_PREFIX + username.toLowerCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<number, PrSnapshot>) : null;
  } catch {
    return null;
  }
}

export function saveSnapshots(username: string, prs: PullRequestSummary[]): void {
  migrateLegacyStorageKeys();
  const existing = loadSnapshots(username) ?? {};
  const map: Record<number, PrSnapshot> = { ...existing };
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

export function saveSingleSnapshot(username: string, pr: PullRequestSummary): void {
  migrateLegacyStorageKeys();
  const snap = loadSnapshots(username) ?? {};
  snap[pr.id] = { updated_at: pr.updated_at, comments: pr.comments, status: pr.status };
  try {
    localStorage.setItem(SNAPSHOT_PREFIX + username.toLowerCase(), JSON.stringify(snap));
  } catch {
    // ignore
  }
}

export function loadIssueSnapshots(username: string): Record<number, IssueSnapshot> | null {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(ISSUE_SNAPSHOT_PREFIX + username.toLowerCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<number, IssueSnapshot>) : null;
  } catch {
    return null;
  }
}

export function saveIssueSnapshots(username: string, issues: IssueSummary[]): void {
  migrateLegacyStorageKeys();
  const existing = loadIssueSnapshots(username) ?? {};
  const map: Record<number, IssueSnapshot> = { ...existing };
  for (const issue of issues) {
    map[issue.id] = {
      updated_at: issue.updated_at,
      comments: issue.comments,
      state: issue.state,
    };
  }
  try {
    localStorage.setItem(ISSUE_SNAPSHOT_PREFIX + username.toLowerCase(), JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadUnreadMap(username: string): Record<number, UnreadInfo> {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(UNREAD_PREFIX + username.toLowerCase());
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<number, UnreadInfo>) : {};
  } catch {
    return {};
  }
}

export function saveUnreadMap(username: string, map: Record<number, UnreadInfo>): void {
  migrateLegacyStorageKeys();
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(UNREAD_PREFIX + username.toLowerCase());
    } else {
      localStorage.setItem(UNREAD_PREFIX + username.toLowerCase(), JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

export function loadEvents(username: string): PrUpdateEvent[] {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(EVENTS_PREFIX + username.toLowerCase());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrUpdateEvent[]) : [];
  } catch {
    return [];
  }
}

export function saveEvents(username: string, events: PrUpdateEvent[]): void {
  migrateLegacyStorageKeys();
  try {
    localStorage.setItem(EVENTS_PREFIX + username.toLowerCase(), JSON.stringify(events.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadTheme(): 'dark' | 'light' {
  migrateLegacyStorageKeys();
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'dark' | 'light'): void {
  migrateLegacyStorageKeys();
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

/** Deduplicate events by deterministic id, preserving newest order. */
export function dedupeEvents(incoming: PrUpdateEvent[], existing: PrUpdateEvent[]): PrUpdateEvent[] {
  const seen = new Set<string>();
  const merged: PrUpdateEvent[] = [];
  for (const evt of [...incoming, ...existing]) {
    if (seen.has(evt.id)) continue;
    seen.add(evt.id);
    merged.push(evt);
  }
  return merged.slice(0, 100);
}

/** Merge freshly fetched page-1 items with previously loaded pages without wiping pagination. */
export function mergeById<T extends { id: number; updated_at: string }>(
  freshPage: T[],
  existing: T[],
  preservePagination: boolean
): T[] {
  if (!preservePagination || existing.length <= freshPage.length) {
    return freshPage;
  }
  const byId = new Map<number, T>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of freshPage) byId.set(item.id, item);
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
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
        id: `evt-pr-${pr.id}-new-${pr.created_at}`,
        itemType: 'pr',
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
        id: `evt-pr-${pr.id}-status-${pr.updated_at}-${pr.status}`,
        itemType: 'pr',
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
        id: `evt-pr-${pr.id}-comments-${pr.updated_at}-${pr.comments}`,
        itemType: 'pr',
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
        id: `evt-pr-${pr.id}-upd-${pr.updated_at}`,
        itemType: 'pr',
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

export function diffIssues(
  prev: Record<number, IssueSnapshot>,
  current: IssueSummary[]
): PrUpdateEvent[] {
  const events: PrUpdateEvent[] = [];

  for (const issue of current) {
    const old = prev[issue.id];
    if (!old) {
      events.push({
        id: `evt-issue-${issue.id}-new-${issue.created_at}`,
        itemType: 'issue',
        prId: issue.id,
        prNumber: issue.number,
        prTitle: issue.title,
        repoFullName: issue.repoFullName,
        prUrl: issue.html_url,
        kind: 'new_issue',
        summary: 'New issue raised',
        detectedAt: issue.created_at,
      });
      continue;
    }

    const commentDelta = Math.max(0, issue.comments - old.comments);
    const stateChanged = issue.state !== old.state;

    if (stateChanged) {
      events.push({
        id: `evt-issue-${issue.id}-state-${issue.updated_at}-${issue.state}`,
        itemType: 'issue',
        prId: issue.id,
        prNumber: issue.number,
        prTitle: issue.title,
        repoFullName: issue.repoFullName,
        prUrl: issue.html_url,
        kind: 'status_changed',
        summary: `Issue ${old.state} → ${issue.state}`,
        detectedAt: issue.updated_at,
        fromStatus: old.state,
        toStatus: issue.state,
      });
    }

    if (commentDelta > 0) {
      events.push({
        id: `evt-issue-${issue.id}-comments-${issue.updated_at}-${issue.comments}`,
        itemType: 'issue',
        prId: issue.id,
        prNumber: issue.number,
        prTitle: issue.title,
        repoFullName: issue.repoFullName,
        prUrl: issue.html_url,
        kind: 'new_comments',
        summary: `+${commentDelta} new comment${commentDelta === 1 ? '' : 's'} on issue`,
        detectedAt: issue.updated_at,
        commentDelta,
      });
    }
  }

  return events;
}

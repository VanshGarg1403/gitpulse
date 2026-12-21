import type {
  ContributorStat,
  GitHubUser,
  IssueSummary,
  LeaderboardResult,
  MaintainerEntry,
  MergedPrRef,
  OrgScanResult,
  PrLabel,
  PrStatus,
  PullRequestDetail,
  PullRequestSummary,
  RateLimitInfo,
  TimelineItem,
} from '../types/github';

import { loadMergedByCache, loadToken, saveMergedByCache } from '../utils/storage.ts';

const API_BASE = 'https://api.github.com';

/** GitHub Search API hard-caps results at 1,000 items (10 pages × 100). */
export const SEARCH_API_MAX_ITEMS = 1000;

let authToken: string = loadToken();

export function setAuthToken(token: string): void {
  authToken = token.trim();
}

export class GitHubApiError extends Error {
  status: number;
  resetAt?: number;
  isRateLimit: boolean;
  isAuthError: boolean;

  constructor(
    message: string,
    status: number,
    resetAt?: number,
    isRateLimit = false,
    isAuthError = false
  ) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.resetAt = resetAt;
    this.isRateLimit = isRateLimit;
    this.isAuthError = isAuthError;
  }
}

function extractRateLimit(res: Response, bucket: 'core' | 'search'): RateLimitInfo | null {
  const remaining = res.headers.get('X-RateLimit-Remaining');
  const limit = res.headers.get('X-RateLimit-Limit');
  const reset = res.headers.get('X-RateLimit-Reset');
  if (remaining === null || limit === null || reset === null) return null;
  return {
    remaining: Number(remaining),
    limit: Number(limit),
    reset: Number(reset),
    bucket,
  };
}

async function ghFetch<T>(
  path: string,
  bucket: 'core' | 'search',
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    headers,
  });

  const rate = extractRateLimit(res, bucket);
  if (rate && onRateLimit) onRateLimit(rate);

  if (!res.ok) {
    if (res.status === 401) {
      throw new GitHubApiError(
        'Your GitHub token is invalid or expired. Update or remove it in Token Settings.',
        401,
        undefined,
        false,
        true
      );
    }

    const isRateLimit =
      (res.status === 403 || res.status === 429) &&
      (rate?.remaining === 0 || res.headers.get('Retry-After') !== null);

    if (res.status === 404) {
      throw new GitHubApiError('Not found on GitHub. Check the username and try again.', 404);
    }

    if (isRateLimit) {
      const resetAt = rate?.reset;
      throw new GitHubApiError(
        authToken
          ? `GitHub ${bucket === 'search' ? 'Search' : 'API'} rate limit reached for your token. Please wait for it to reset.`
          : bucket === 'search'
            ? 'GitHub public Search API limit reached (10/min). Wait a minute or add a free token (30/min).'
            : 'GitHub public API rate limit reached (60/hr). Add a free GitHub token for 5,000 req/hr or wait for reset.',
        res.status,
        resetAt,
        true
      );
    }

    let message = `GitHub API error (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      // ignore json parse failure
    }
    throw new GitHubApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export interface RawSearchItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  repository_url?: string;
  state: 'open' | 'closed';
  draft?: boolean;
  pull_request?: {
    merged_at?: string | null;
  };
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  comments?: number;
  labels?: PrLabel[];
  user: {
    login: string;
    avatar_url: string;
    html_url: string;
  } | null;
}

interface RawSearchResponse {
  total_count: number;
  items: RawSearchItem[];
}

export function deriveStatus(item: Pick<RawSearchItem, 'state' | 'draft' | 'pull_request'>): PrStatus {
  if (item.pull_request?.merged_at) return 'merged';
  if (item.state === 'closed') return 'closed';
  if (item.draft) return 'draft';
  return 'open';
}

export function parseRepoFullName(repositoryUrl?: string): {
  repoFullName: string;
  repoOwner: string;
  repoName: string;
} {
  if (!repositoryUrl || typeof repositoryUrl !== 'string') {
    return { repoFullName: 'unknown/unknown', repoOwner: 'unknown', repoName: 'unknown' };
  }
  const afterRepos = repositoryUrl.split('/repos/')[1];
  const parts = afterRepos ? afterRepos.split('/').filter(Boolean) : [];
  const repoOwner = parts[0] ?? 'unknown';
  const repoName = parts[1] ?? 'unknown';
  return {
    repoFullName: `${repoOwner}/${repoName}`,
    repoOwner,
    repoName,
  };
}

export function encodeRepoPath(repoFullName: string): string {
  const [owner = '', repo = ''] = repoFullName.split('/');
  return `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

const FALLBACK_AUTHOR = {
  login: 'ghost',
  avatar_url: 'https://avatars.githubusercontent.com/u/10137?v=4',
  html_url: 'https://github.com/ghost',
};

function mapSearchItem(item: RawSearchItem): PullRequestSummary {
  const { repoFullName, repoOwner, repoName } = parseRepoFullName(item.repository_url);
  return {
    id: item.id,
    number: item.number,
    title: item.title,
    body: item.body ?? null,
    html_url: item.html_url,
    repository_url: item.repository_url ?? '',
    repoFullName,
    repoOwner,
    repoName,
    state: item.state,
    draft: Boolean(item.draft),
    merged_at: item.pull_request?.merged_at ?? null,
    status: deriveStatus(item),
    created_at: item.created_at,
    updated_at: item.updated_at,
    closed_at: item.closed_at ?? null,
    comments: typeof item.comments === 'number' ? item.comments : 0,
    labels: Array.isArray(item.labels) ? item.labels : [],
    user: item.user ?? FALLBACK_AUTHOR,
  };
}

export async function fetchGitHubUser(
  username: string,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<GitHubUser> {
  return ghFetch<GitHubUser>(`/users/${encodeURIComponent(username)}`, 'core', onRateLimit);
}

export async function fetchUserPullRequests(
  username: string,
  page = 1,
  perPage = 100,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<{ items: PullRequestSummary[]; totalCount: number }> {
  const maxPage = Math.ceil(SEARCH_API_MAX_ITEMS / perPage);
  if (page > maxPage) {
    return { items: [], totalCount: SEARCH_API_MAX_ITEMS };
  }
  const q = encodeURIComponent(`is:pr author:${username}`);
  const data = await ghFetch<RawSearchResponse>(
    `/search/issues?q=${q}&sort=updated&order=desc&per_page=${perPage}&page=${page}`,
    'search',
    onRateLimit
  );
  const items = Array.isArray(data.items) ? data.items.map(mapSearchItem) : [];
  return {
    items,
    totalCount: typeof data.total_count === 'number' ? data.total_count : items.length,
  };
}

export async function fetchUserIssues(
  username: string,
  page = 1,
  perPage = 100,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<{ items: IssueSummary[]; totalCount: number }> {
  const maxPage = Math.ceil(SEARCH_API_MAX_ITEMS / perPage);
  if (page > maxPage) {
    return { items: [], totalCount: SEARCH_API_MAX_ITEMS };
  }
  const q = encodeURIComponent(`is:issue author:${username}`);
  const data = await ghFetch<RawSearchResponse>(
    `/search/issues?q=${q}&sort=updated&order=desc&per_page=${perPage}&page=${page}`,
    'search',
    onRateLimit
  );
  const items = Array.isArray(data.items)
    ? data.items.map((item) => {
        const { repoFullName, repoOwner, repoName } = parseRepoFullName(item.repository_url);
        return {
          id: item.id,
          number: item.number,
          title: item.title,
          body: item.body ?? null,
          html_url: item.html_url,
          repository_url: item.repository_url ?? '',
          repoFullName,
          repoOwner,
          repoName,
          state: item.state,
          created_at: item.created_at,
          updated_at: item.updated_at,
          closed_at: item.closed_at ?? null,
          comments: typeof item.comments === 'number' ? item.comments : 0,
          labels: Array.isArray(item.labels) ? item.labels : [],
          user: item.user ?? FALLBACK_AUTHOR,
        };
      })
    : [];
  return {
    items,
    totalCount: typeof data.total_count === 'number' ? data.total_count : items.length,
  };
}

export async function fetchIssueComments(
  repoFullName: string,
  number: number,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<TimelineItem[]> {
  const comments = await ghFetch<RawIssueComment[]>(
    `/repos/${encodeRepoPath(repoFullName)}/issues/${number}/comments?per_page=100`,
    'core',
    onRateLimit
  );
  return (Array.isArray(comments) ? comments : [])
    .map((c) => ({
      id: `issue-comment-${c.id}`,
      kind: 'comment' as const,
      author: c.user ?? FALLBACK_AUTHOR,
      body: c.body ?? '',
      created_at: c.created_at,
      html_url: c.html_url,
    }))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

interface RawPrDetail {
  additions: number;
  deletions: number;
  changed_files: number;
  commits: number;
  head: { ref: string };
  base: { ref: string };
  mergeable_state?: string;
  requested_reviewers?: Array<{ login: string; avatar_url: string }>;
  merged_by?: { login: string; avatar_url: string } | null;
}

interface RawIssueComment {
  id: number;
  body: string | null;
  created_at: string;
  html_url: string;
  user: { login: string; avatar_url: string; html_url: string } | null;
}

interface RawReview {
  id: number;
  body: string | null;
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING';
  submitted_at?: string;
  html_url: string;
  user: { login: string; avatar_url: string; html_url: string } | null;
}

interface RawReviewComment {
  id: number;
  body: string | null;
  created_at: string;
  html_url: string;
  path?: string;
  diff_hunk?: string;
  user: { login: string; avatar_url: string; html_url: string } | null;
}

export async function fetchPullRequestActivity(
  repoFullName: string,
  number: number,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<{
  detail: PullRequestDetail | null;
  timeline: TimelineItem[];
  partialErrors: string[];
}> {
  const base = `/repos/${encodeRepoPath(repoFullName)}`;
  const [detailRes, commentsRes, reviewsRes, reviewCommentsRes] = await Promise.allSettled([
    ghFetch<RawPrDetail>(`${base}/pulls/${number}`, 'core', onRateLimit),
    ghFetch<RawIssueComment[]>(`${base}/issues/${number}/comments?per_page=100`, 'core', onRateLimit),
    ghFetch<RawReview[]>(`${base}/pulls/${number}/reviews?per_page=100`, 'core', onRateLimit),
    ghFetch<RawReviewComment[]>(`${base}/pulls/${number}/comments?per_page=100`, 'core', onRateLimit),
  ]);

  const partialErrors: string[] = [];
  if (detailRes.status === 'rejected') partialErrors.push('PR diff stats');
  if (commentsRes.status === 'rejected') partialErrors.push('comments');
  if (reviewsRes.status === 'rejected') partialErrors.push('reviews');
  if (reviewCommentsRes.status === 'rejected') partialErrors.push('inline comments');

  // If every single request failed, surface the first error directly
  if (partialErrors.length === 4 && detailRes.status === 'rejected') {
    throw detailRes.reason;
  }

  let detail: PullRequestDetail | null = null;
  if (detailRes.status === 'fulfilled') {
    const rawDetail = detailRes.value;
    detail = {
      additions: rawDetail.additions,
      deletions: rawDetail.deletions,
      changed_files: rawDetail.changed_files,
      commits: rawDetail.commits,
      headRef: rawDetail.head?.ref ?? 'unknown',
      baseRef: rawDetail.base?.ref ?? 'unknown',
      mergeable_state: rawDetail.mergeable_state,
      requested_reviewers: Array.isArray(rawDetail.requested_reviewers)
        ? rawDetail.requested_reviewers
        : [],
      merged_by: rawDetail.merged_by ?? null,
    };
  }

  const comments =
    commentsRes.status === 'fulfilled' && Array.isArray(commentsRes.value)
      ? commentsRes.value
      : [];
  const reviews =
    reviewsRes.status === 'fulfilled' && Array.isArray(reviewsRes.value)
      ? reviewsRes.value
      : [];
  const reviewComments =
    reviewCommentsRes.status === 'fulfilled' && Array.isArray(reviewCommentsRes.value)
      ? reviewCommentsRes.value
      : [];

  const timeline: TimelineItem[] = [
    ...comments.map((c) => ({
      id: `comment-${c.id}`,
      kind: 'comment' as const,
      author: c.user ?? FALLBACK_AUTHOR,
      body: c.body ?? '',
      created_at: c.created_at,
      html_url: c.html_url,
    })),
    ...reviews
      .filter((r) => r.submitted_at && (r.state !== 'COMMENTED' || (r.body && r.body.trim().length > 0)))
      .map((r) => ({
        id: `review-${r.id}`,
        kind: 'review' as const,
        author: r.user ?? FALLBACK_AUTHOR,
        body: r.body ?? '',
        created_at: r.submitted_at ?? new Date().toISOString(),
        html_url: r.html_url,
        reviewState: r.state,
      })),
    ...reviewComments.map((rc) => ({
      id: `rcomment-${rc.id}`,
      kind: 'review_comment' as const,
      author: rc.user ?? FALLBACK_AUTHOR,
      body: rc.body ?? '',
      created_at: rc.created_at,
      html_url: rc.html_url,
      filePath: rc.path,
      diffHunk: rc.diff_hunk,
    })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return { detail, timeline, partialErrors };
}

interface RawPrMergerDetail {
  merged_at: string | null;
  merged_by: { login: string; avatar_url: string; html_url: string } | null;
}

/**
 * Pure aggregator so maintainer leaderboard logic is easily unit-tested.
 */
export function aggregateMaintainers(
  records: Array<{
    merger: { login: string; avatar_url: string; html_url: string };
    pr: MergedPrRef;
  }>
): { maintainers: MaintainerEntry[]; repos: string[] } {
  const byLogin = new Map<string, MaintainerEntry>();
  const repoSet = new Set<string>();

  for (const { merger, pr } of records) {
    repoSet.add(pr.repoFullName);
    const existing = byLogin.get(merger.login);
    if (!existing) {
      byLogin.set(merger.login, {
        login: merger.login,
        avatar_url: merger.avatar_url,
        html_url: merger.html_url,
        mergedCount: 1,
        repos: [pr.repoFullName],
        lastMergedAt: pr.merged_at,
        recentPrs: [pr],
      });
    } else {
      existing.mergedCount += 1;
      if (!existing.repos.includes(pr.repoFullName)) {
        existing.repos.push(pr.repoFullName);
      }
      if (new Date(pr.merged_at).getTime() > new Date(existing.lastMergedAt).getTime()) {
        existing.lastMergedAt = pr.merged_at;
      }
      existing.recentPrs.push(pr);
    }
  }

  const maintainers = Array.from(byLogin.values())
    .map((m) => ({
      ...m,
      repos: m.repos.sort((a, b) => a.localeCompare(b)),
      recentPrs: m.recentPrs.sort(
        (a, b) => new Date(b.merged_at).getTime() - new Date(a.merged_at).getTime()
      ),
    }))
    .sort((a, b) => {
      if (b.mergedCount !== a.mergedCount) return b.mergedCount - a.mergedCount;
      return new Date(b.lastMergedAt).getTime() - new Date(a.lastMergedAt).getTime();
    });

  return {
    maintainers,
    repos: Array.from(repoSet).sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Scans the latest merged PRs for a GitHub organization or repository and
 * resolves who actually clicked "Merge" (`merged_by`). Uses a permanent
 * localStorage cache because `merged_by` is immutable once merged.
 */
export async function fetchOrgMaintainers(
  target: string,
  isRepo: boolean,
  sampleSize: number,
  onRateLimit?: (info: RateLimitInfo) => void,
  onProgress?: (done: number, total: number) => void
): Promise<OrgScanResult> {
  const qualifier = isRepo ? `repo:${target}` : `org:${target}`;
  const q = encodeURIComponent(`is:pr is:merged ${qualifier}`);
  const searchRes = await ghFetch<RawSearchResponse>(
    `/search/issues?q=${q}&sort=updated&order=desc&per_page=${sampleSize}&page=1`,
    'search',
    onRateLimit
  );

  const items = Array.isArray(searchRes.items) ? searchRes.items : [];
  const cache = loadMergedByCache();
  let cacheHits = 0;
  let done = 0;

  const records: Array<{
    merger: { login: string; avatar_url: string; html_url: string };
    pr: MergedPrRef;
  }> = [];

  const concurrency = 5;
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      batch.map(async (item) => {
        const { repoFullName } = parseRepoFullName(item.repository_url);
        const cached = cache[item.id];
        if (cached) {
          cacheHits += 1;
          return {
            merger: {
              login: cached.login,
              avatar_url: cached.avatar_url,
              html_url: cached.html_url,
            },
            pr: {
              id: item.id,
              number: item.number,
              title: item.title,
              repoFullName,
              html_url: item.html_url,
              merged_at: cached.merged_at ?? item.pull_request?.merged_at ?? item.updated_at,
              authorLogin: item.user?.login ?? 'ghost',
            },
          };
        }

        const detail = await ghFetch<RawPrMergerDetail>(
          `/repos/${encodeRepoPath(repoFullName)}/pulls/${item.number}`,
          'core',
          onRateLimit
        );

        if (!detail.merged_by) return null;

        const entry = {
          login: detail.merged_by.login,
          avatar_url: detail.merged_by.avatar_url,
          html_url: detail.merged_by.html_url,
          merged_at: detail.merged_at,
        };
        cache[item.id] = entry;

        return {
          merger: {
            login: entry.login,
            avatar_url: entry.avatar_url,
            html_url: entry.html_url,
          },
          pr: {
            id: item.id,
            number: item.number,
            title: item.title,
            repoFullName,
            html_url: item.html_url,
            merged_at: detail.merged_at ?? item.pull_request?.merged_at ?? item.updated_at,
            authorLogin: item.user?.login ?? 'ghost',
          },
        };
      })
    );

    for (const res of results) {
      done += 1;
      if (res.status === 'fulfilled' && res.value) {
        records.push(res.value);
      } else if (res.status === 'rejected' && res.reason instanceof GitHubApiError) {
        // Bubble up rate-limit / auth errors immediately after persisting partial cache
        if (res.reason.isRateLimit || res.reason.isAuthError) {
          saveMergedByCache(cache);
          throw res.reason;
        }
      }
    }
    onProgress?.(done, items.length);
  }

  saveMergedByCache(cache);

  const { maintainers, repos } = aggregateMaintainers(records);

  return {
    target,
    isRepo,
    scannedCount: items.length,
    totalMergedFound: typeof searchRes.total_count === 'number' ? searchRes.total_count : items.length,
    cacheHits,
    maintainers,
    repos,
    scannedAt: new Date().toISOString(),
  };
}

const KNOWN_BOT_LOGINS = new Set([
  'dependabot',
  'dependabot[bot]',
  'renovate',
  'renovate[bot]',
  'github-actions[bot]',
  'codecov[bot]',
  'snyk-bot',
  'allcontributors[bot]',
  'pre-commit-ci[bot]',
  'greenkeeper[bot]',
  'submittybot',
  'mergify[bot]',
  'copilot-swe-agent[bot]',
]);

export function isBotLogin(login: string): boolean {
  const lower = login.toLowerCase();
  return lower.endsWith('[bot]') || lower.endsWith('-bot') || KNOWN_BOT_LOGINS.has(lower);
}

/**
 * Pure aggregator for Merged vs. Open PR contributor leaderboard.
 */
export function aggregateContributors(items: RawSearchItem[]): ContributorStat[] {
  const byLogin = new Map<string, ContributorStat>();

  for (const item of items) {
    const author = item.user ?? FALLBACK_AUTHOR;
    const status = deriveStatus(item);
    let stat = byLogin.get(author.login);
    if (!stat) {
      stat = {
        login: author.login,
        avatar_url: author.avatar_url,
        html_url: author.html_url,
        merged: 0,
        open: 0,
        closed: 0,
        total: 0,
        isBot: isBotLogin(author.login),
      };
      byLogin.set(author.login, stat);
    }

    if (status === 'merged') stat.merged += 1;
    else if (status === 'open' || status === 'draft') stat.open += 1;
    else stat.closed += 1;
    stat.total += 1;
  }

  return Array.from(byLogin.values())
    .filter((s) => s.merged > 0 || s.open > 0)
    .sort((a, b) => {
      if (b.merged !== a.merged) return b.merged - a.merged;
      if (b.open !== a.open) return b.open - a.open;
      return a.login.localeCompare(b.login);
    });
}

/**
 * Fetches the latest 100 PRs for a GitHub repo or org (1 Search API call!)
 * and computes a live Merged vs. Open contributor leaderboard.
 */
export async function fetchRepoLeaderboard(
  target: string,
  isRepo: boolean,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<LeaderboardResult> {
  const qualifier = isRepo ? `repo:${target}` : `org:${target}`;
  const q = encodeURIComponent(`is:pr ${qualifier}`);
  const data = await ghFetch<RawSearchResponse>(
    `/search/issues?q=${q}&sort=updated&order=desc&per_page=100&page=1`,
    'search',
    onRateLimit
  );

  const items = Array.isArray(data.items) ? data.items : [];
  return {
    target,
    isRepo,
    scannedCount: items.length,
    totalFound: typeof data.total_count === 'number' ? data.total_count : items.length,
    contributors: aggregateContributors(items),
    scannedAt: new Date().toISOString(),
  };
}

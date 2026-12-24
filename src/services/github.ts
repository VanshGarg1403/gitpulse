import type {
  AuthorAssociation,
  ContributorProfileCheck,
  ContributorStat,
  GitHubUser,
  IssueLikelihood,
  IssueSummary,
  LeaderboardResult,
  LinkedPrRef,
  MaintainerEntry,
  MergedPrRef,
  OrgIssuesResult,
  OrgScanResult,
  PrLabel,
  PrStatus,
  PullRequestDetail,
  PullRequestSummary,
  RateLimitInfo,
  ScoredIssue,
  TimelineItem,
} from '../types/github';

import {
  loadMergedByCache,
  loadProfileSignalCache,
  loadToken,
  saveMergedByCache,
  saveProfileSignalCache,
} from '../utils/storage.ts';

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
  author_association?: AuthorAssociation;
  assignee?: { login: string } | null;
  assignees?: Array<{ login: string }>;
  reactions?: { total_count?: number };
  user: {
    id?: number;
    type?: string;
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

const ORG_RELATED_ASSOCIATIONS = new Set<AuthorAssociation>(['OWNER', 'MEMBER', 'COLLABORATOR']);

const ASSOCIATION_RANK: Record<AuthorAssociation, number> = {
  OWNER: 6,
  MEMBER: 5,
  COLLABORATOR: 4,
  CONTRIBUTOR: 3,
  FIRST_TIME_CONTRIBUTOR: 2,
  FIRST_TIMER: 1,
  NONE: 0,
};

/** Default cutoff before which a contributor is considered a prior-year / veteran contributor (not new for GSoC 2027). */
export const GSOC_2027_VETERAN_CUTOFF = '2026-01-01T00:00:00Z';

export function isBotLogin(login: string, userType?: string): boolean {
  if (userType && userType.toLowerCase() === 'bot') return true;
  const lower = login.toLowerCase();
  return lower.endsWith('[bot]') || lower.endsWith('-bot') || KNOWN_BOT_LOGINS.has(lower);
}

export interface AggregateContributorsOptions {
  knownMergers?: Set<string>;
  publicOrgMembers?: Set<string>;
  veteranCutoffIso?: string;
}

/**
 * Pure aggregator for Merged vs. Open PR contributor leaderboard.
 */
export function aggregateContributors(
  items: RawSearchItem[],
  options: AggregateContributorsOptions = {}
): ContributorStat[] {
  const knownMergers = new Set(
    Array.from(options.knownMergers ?? []).map((s) => s.toLowerCase())
  );
  const publicOrgMembers = new Set(
    Array.from(options.publicOrgMembers ?? []).map((s) => s.toLowerCase())
  );
  const veteranCutoffMs = Date.parse(options.veteranCutoffIso ?? GSOC_2027_VETERAN_CUTOFF);

  const byLogin = new Map<string, ContributorStat>();

  for (const item of items) {
    const author = item.user ?? FALLBACK_AUTHOR;
    const status = deriveStatus(item);
    const association: AuthorAssociation = item.author_association ?? 'NONE';
    const createdAt = item.created_at;
    const lowerLogin = author.login.toLowerCase();

    let stat = byLogin.get(author.login);
    if (!stat) {
      const isBot = isBotLogin(author.login, item.user?.type);
      const isKnownMerger = knownMergers.has(lowerLogin);
      const isPublicOrgMember = publicOrgMembers.has(lowerLogin);
      const isOrgRelated =
        ORG_RELATED_ASSOCIATIONS.has(association) || isKnownMerger || isPublicOrgMember;

      stat = {
        login: author.login,
        githubId: typeof item.user?.id === 'number' ? item.user.id : undefined,
        avatar_url: author.avatar_url,
        html_url: author.html_url,
        merged: 0,
        open: 0,
        closed: 0,
        total: 0,
        isBot,
        isOrgRelated,
        isKnownMerger,
        isPublicOrgMember,
        isPrevGsoc: false,
        isEmployee: false,
        profileChecked: false,
        analysisEvidence: [],
        authorAssociation: association,
        firstPrAt: createdAt,
        lastPrAt: createdAt,
        excludeReasons: [],
      };
      byLogin.set(author.login, stat);
    } else {
      if (stat.githubId === undefined && typeof item.user?.id === 'number') {
        stat.githubId = item.user.id;
      }
      if (ASSOCIATION_RANK[association] > ASSOCIATION_RANK[stat.authorAssociation]) {
        stat.authorAssociation = association;
      }
      if (ORG_RELATED_ASSOCIATIONS.has(association)) {
        stat.isOrgRelated = true;
      }
      if (Date.parse(createdAt) < Date.parse(stat.firstPrAt)) {
        stat.firstPrAt = createdAt;
      }
      if (Date.parse(createdAt) > Date.parse(stat.lastPrAt)) {
        stat.lastPrAt = createdAt;
      }
    }

    if (status === 'merged') stat.merged += 1;
    else if (status === 'open' || status === 'draft') stat.open += 1;
    else stat.closed += 1;
    stat.total += 1;
  }

  return Array.from(byLogin.values())
    .map((stat) => {
      const reasons: ContributorStat['excludeReasons'] = [];
      if (stat.isBot) reasons.push('bot');
      if (stat.isKnownMerger) reasons.push('maintainer');
      if (
        ORG_RELATED_ASSOCIATIONS.has(stat.authorAssociation) ||
        stat.isPublicOrgMember
      ) {
        reasons.push('org');
      }
      if (Date.parse(stat.firstPrAt) < veteranCutoffMs) {
        reasons.push('veteran');
      }
      return { ...stat, excludeReasons: reasons };
    })
    .filter((s) => s.merged > 0 || s.open > 0)
    .sort((a, b) => {
      if (b.merged !== a.merged) return b.merged - a.merged;
      if (b.open !== a.open) return b.open - a.open;
      return a.login.localeCompare(b.login);
    });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractDomain(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    const domain = trimmed.split('@').pop()?.trim() ?? '';
    return domain.includes('.') ? domain : null;
  }
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    return url.hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

const GENERIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'users.noreply.github.com',
  'github.io',
]);

/**
 * Detects mentions of *previous* GSoC participation (2015–2026) or mentor/alumni status
 * in a GitHub bio, while ignoring aspiring phrases like "GSoC 2027 aspirant".
 */
export function detectPastGsocMention(text?: string | null): string | null {
  if (!text) return null;
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;

  // Past-year GSoC pattern: e.g. GSoC'24, GSoC 2025, Google Summer of Code 2023, GSoC'26
  const pastYearMatch = normalized.match(
    /\b(?:g\.?s\.?o\.?c\.?|google summer of code)\s*(?:['’-]?\s*(?:20(?:1[5-9]|2[0-6])|1[5-9]|2[0-6])\b)/i
  );
  if (pastYearMatch) return pastYearMatch[0];

  // Explicit former/mentor/alumni phrasing
  const roleMatch = normalized.match(
    /\b(?:ex[- ]?g\.?s\.?o\.?c\.?|former\s+g\.?s\.?o\.?c\.?|g\.?s\.?o\.?c\.?\s+(?:mentor|alumni|alumnus|selected|contributor|fellow|admin|org\s+admin))\b/i
  );
  if (roleMatch) return roleMatch[0];

  return null;
}

export interface OrgAnalysisContext {
  orgLogin: string;
  orgName?: string | null;
  orgLocation?: string | null;
  orgDomains: string[];
  affiliatedTokens?: string[];
  /** Normalized full names (lowercase) -> archive file label, extracted from org's GSoC docs repo */
  gsocArchiveNames?: Record<string, string>;
}

/**
 * Pure parser that scans file paths from an org's docs/website repo (e.g.
 * `Submitty/submitty.github.io`) for GSoC participant pages such as
 * `_docs/developer/google_summer_of_code/2026_Garvit_Khandelwal.md` or
 * `gsoc/2025/ansh-jindal.md`, returning normalized names mapped to their source path.
 */
export function extractGsocArchiveEntries(paths: string[]): Record<string, string> {
  const entries: Record<string, string> = {};
  const ignoredWords = new Set([
    'index',
    'readme',
    'template',
    'applicant',
    'application',
    'proposal',
    'ideas',
    'project',
    'projects',
    'guide',
    'getting',
    'started',
    'overview',
    'gsoc',
    'google',
    'summer',
    'code',
    'report',
    'final',
    'midterm',
    'mentor',
    'mentors',
  ]);

  for (const rawPath of paths) {
    const lowerPath = rawPath.toLowerCase();
    if (!/(?:google[_-]?summer[_-]?of[_-]?code|gsoc)/i.test(lowerPath)) continue;
    if (!/\.(?:md|mdx|html|rst|txt)$/i.test(lowerPath)) continue;

    const fileName = rawPath.split('/').pop() ?? '';
    const baseName = fileName.replace(/\.(?:md|mdx|html|rst|txt)$/i, '');

    // Must contain a GSoC year (2015–2026) in filename or parent path
    const hasYear =
      /\b20(?:1[5-9]|2[0-6])\b/.test(lowerPath) ||
      /(?:^|[_/-])20(?:1[5-9]|2[0-6])(?:[_/-]|$)/.test(lowerPath);
    if (!hasYear) continue;

    // Strip leading/trailing year and separators, split CamelCase (e.g. "FonNoel" -> "Fon Noel")
    const stripped = baseName
      .replace(/(?:^|[_-])20(?:1[5-9]|2[0-6])(?:[_-]|$)/g, ' ')
      .replace(/[_-]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    const words = stripped.split(' ').filter((w) => w.length >= 2 && !/^\d+$/.test(w));
    if (words.length < 1 || words.length > 4) continue;
    if (words.every((w) => ignoredWords.has(w))) continue;
    // Require at least 2 words for a real full name (e.g. "ansh jindal", "garvit khandelwal")
    // or a single PascalCase compound token split above into 2+ words
    if (words.length < 2) continue;

    const normalizedName = words.join(' ');
    entries[normalizedName] = rawPath;
  }

  return entries;
}

function decodeBase64Utf8(base64: string): string {
  try {
    const clean = base64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

const GENERIC_AFFILIATED_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'open',
  'source',
  'software',
  'project',
  'org',
  'center',
  'department',
  'computer',
  'science',
  'institute',
  'university',
  'college',
  'foundation',
  'association',
  'corporation',
  'company',
  'research',
  'labs',
  'lab',
  'mit', // avoid matching "submit", "permit" etc. unless word-bounded (handled by regex)
]);

/**
 * Extracts affiliated institution names, acronyms, and academic domains from a
 * repository README (e.g. "Rensselaer Polytechnic Institute", "RCOS", "rpi.edu").
 * Zero hardcoding — works for any university-backed or foundation-backed repo.
 */
export function extractAffiliatedFromReadme(markdown: string): {
  tokens: string[];
  domains: string[];
} {
  const tokens = new Set<string>();
  const domains = new Set<string>();
  if (!markdown) return { tokens: [], domains: [] };

  // 1. Academic (.edu / .ac.*) domains and their primary label (e.g. rpi.edu -> rpi)
  const eduMatches = markdown.match(/\b(?:[a-z0-9-]+\.)+edu\b|\b(?:[a-z0-9-]+\.)+ac\.[a-z]{2}\b/gi) ?? [];
  for (const raw of eduMatches) {
    const domain = raw.toLowerCase();
    // Keep root domain (e.g. compsci.rpi.edu -> rpi.edu)
    const parts = domain.split('.');
    const rootDomain =
      parts[parts.length - 1] === 'edu' && parts.length >= 2
        ? parts.slice(-2).join('.')
        : parts.length >= 3
          ? parts.slice(-3).join('.')
          : domain;
    domains.add(rootDomain);
    const label = rootDomain.split('.')[0];
    if (label && label.length >= 3 && !GENERIC_AFFILIATED_STOPWORDS.has(label)) {
      tokens.add(label);
    }
  }

  // 2. Institution phrases like "Rensselaer Polytechnic Institute" or "Rensselaer Center for Open Source Software (RCOS)"
  const instRe =
    /\b([A-Z][A-Za-z&'-]+(?:\s+(?:of|for|and|[A-Z][A-Za-z&'-]+)){0,5}\s+(?:University|Polytechnic\s+Institute|Institute|College|Foundation|Center\s+for\s+Open\s+Source(?:\s+Software)?))(?:\s*\(([A-Z]{2,8})\))?/g;
  let match: RegExpExecArray | null;
  while ((match = instRe.exec(markdown)) !== null) {
    const phrase = match[1]?.trim().toLowerCase();
    const acronym = match[2]?.trim().toLowerCase();
    if (phrase && phrase.length >= 8) tokens.add(phrase);
    if (acronym && acronym.length >= 3) tokens.add(acronym);
  }

  return { tokens: Array.from(tokens), domains: Array.from(domains) };
}

export interface ProfileSignalEvaluation {
  isPrevGsoc: boolean;
  isEmployee: boolean;
  isPublicOrgMember: boolean;
  evidence: string[];
}

/**
 * Pure evaluator that checks a contributor's GitHub profile (`bio`, `company`,
 * `location`, `email`, `blog`, `readmeSnippet`, `publicOrgs`) for prior GSoC
 * participation or employee/org/institution affiliation.
 */
export function analyzeProfileSignals(
  profile: ContributorProfileCheck,
  orgContext: OrgAnalysisContext
): ProfileSignalEvaluation {
  const evidence: string[] = [];
  let isPrevGsoc = false;
  let isEmployee = false;
  let isPublicOrgMember = false;

  const orgLower = orgContext.orgLogin.toLowerCase();
  const orgTokens = new Set<string>([orgLower]);
  if (orgContext.orgName) {
    const cleanName = orgContext.orgName.trim().toLowerCase();
    if (cleanName.length >= 3) orgTokens.add(cleanName);
    for (const part of cleanName.split(/[\s\-_/]+/)) {
      if (part.length >= 4 && !GENERIC_AFFILIATED_STOPWORDS.has(part)) {
        orgTokens.add(part);
      }
    }
  }

  const affiliatedTokens = new Set<string>(
    (orgContext.affiliatedTokens ?? []).map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 3)
  );
  const allOrgTokens = new Set<string>([...orgTokens, ...affiliatedTokens]);

  const orgDomains = orgContext.orgDomains.filter((d) => d && !GENERIC_EMAIL_DOMAINS.has(d));

  const matchesToken = (text: string, token: string): boolean => {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(token)}(?:$|[^a-z0-9])`, 'i');
    return re.test(text);
  };

  // 1. Public org membership
  if (profile.publicOrgs.some((o) => o.toLowerCase() === orgLower)) {
    isPublicOrgMember = true;
    evidence.push(`Public member of ${orgContext.orgLogin}`);
  }

  // 2. Bio & profile README check for previous GSoC participation
  const gsocHit =
    detectPastGsocMention(profile.bio) ?? detectPastGsocMention(profile.readmeSnippet);
  if (gsocHit) {
    isPrevGsoc = true;
    evidence.push(`GSoC mention: "${gsocHit}"`);
  }

  // 2b. Match contributor's full name against org's official GSoC archive docs (e.g. 2026_Garvit_Khandelwal.md)
  if (!isPrevGsoc && orgContext.gsocArchiveNames && profile.name) {
    const normalizedName = profile.name
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const matchedPath = normalizedName ? orgContext.gsocArchiveNames[normalizedName] : undefined;
    if (matchedPath) {
      isPrevGsoc = true;
      const shortFile = matchedPath.split('/').pop() ?? matchedPath;
      evidence.push(`Listed in org GSoC archive (${shortFile})`);
    }
  }

  // 3. Company matching org name or affiliated institution (e.g. "Rensselaer Polytechnic Institute")
  if (profile.company) {
    const companyLower = profile.company.toLowerCase();
    for (const token of allOrgTokens) {
      if (matchesToken(companyLower, token)) {
        isEmployee = true;
        evidence.push(`Company matches org/institution: "${profile.company.trim()}"`);
        break;
      }
    }
  }

  // 4. Location matching org location (e.g. "Troy, NY") or affiliated institution name
  if (profile.location && !isEmployee) {
    const locLower = profile.location.trim().toLowerCase();
    const orgLocLower = orgContext.orgLocation?.trim().toLowerCase() ?? '';
    if (orgLocLower && orgLocLower.length >= 4 && locLower.includes(orgLocLower)) {
      isEmployee = true;
      evidence.push(`Location matches org: "${profile.location.trim()}"`);
    } else {
      for (const token of affiliatedTokens) {
        if (matchesToken(locLower, token)) {
          isEmployee = true;
          evidence.push(`Location matches affiliated org: "${profile.location.trim()}"`);
          break;
        }
      }
    }
  }

  // 5. Bio or profile README check for employee/maintainer/staff/student/TA/intern affiliation
  if (!isEmployee) {
    const combinedText = [profile.bio ?? '', profile.readmeSnippet ?? ''].join(' ').toLowerCase();
    if (combinedText.trim()) {
      const roleRe =
        /(?:@[a-z0-9]|\b(?:employee|staff|engineer|developer|maintainer|core\s+team|core\s+dev|mentor|intern|student|research(?:er)?|teaching\s+assistant|professor|faculty|alumni|ex-|former)\b)/i;
      for (const token of allOrgTokens) {
        if (matchesToken(combinedText, token) && roleRe.test(combinedText)) {
          isEmployee = true;
          evidence.push(`Org/institution affiliation (${token})`);
          break;
        }
      }
    }
  }

  // 6. Public email or blog matching org or affiliated academic domain
  const emailDomain = extractDomain(profile.email);
  if (emailDomain && orgDomains.some((d) => emailDomain === d || emailDomain.endsWith(`.${d}`))) {
    isEmployee = true;
    evidence.push(`Org email domain: @${emailDomain}`);
  }

  const blogDomain = extractDomain(profile.blog);
  if (
    !isEmployee &&
    blogDomain &&
    orgDomains.some((d) => blogDomain === d || blogDomain.endsWith(`.${d}`))
  ) {
    isEmployee = true;
    evidence.push(`Org website domain: ${blogDomain}`);
  }

  return { isPrevGsoc, isEmployee, isPublicOrgMember, evidence };
}

export interface DeepAnalysisProgress {
  phase: 'org' | 'gsoc-search' | 'profiles';
  done: number;
  total: number;
}

interface RawOrgDetail {
  name?: string | null;
  location?: string | null;
  blog?: string | null;
  email?: string | null;
}

interface RawReadmeResponse {
  content?: string;
  encoding?: string;
}

interface RawUserProfileDetail {
  login: string;
  name?: string | null;
  company: string | null;
  location: string | null;
  bio: string | null;
  email: string | null;
  blog: string | null;
}

interface RawGitTreeResponse {
  tree?: Array<{ path: string; type: string }>;
}

/**
 * Actively searches GitHub for previous GSoC merged PRs, org metadata + location,
 * repo README affiliated institutions/domains, each candidate's public profile
 * (`bio`, `company`, `location`, `email`, `blog`, profile README), and public org
 * memberships (`/users/{login}/orgs`).
 */
export async function deepAnalyzeLeaderboard(
  result: LeaderboardResult,
  onRateLimit?: (info: RateLimitInfo) => void,
  onProgress?: (progress: DeepAnalysisProgress) => void
): Promise<LeaderboardResult> {
  const orgLogin = result.isRepo ? result.target.split('/')[0] : result.target;
  const qualifier = result.isRepo ? `repo:${result.target}` : `org:${result.target}`;

  // Step 1: Fetch org metadata (including location) + repo README + org GSoC docs tree (`{org}.github.io`)
  onProgress?.({ phase: 'org', done: 0, total: 1 });
  const orgDomains = new Set<string>();
  const affiliatedTokens = new Set<string>();
  let orgName: string | null = null;
  let orgLocation: string | null = null;
  let gsocArchiveNames: Record<string, string> = {};

  const docsRepo = `${orgLogin}/${orgLogin.toLowerCase()}.github.io`;
  const [orgRes, readmeRes, docsTreeRes] = await Promise.allSettled([
    ghFetch<RawOrgDetail>(`/orgs/${encodeURIComponent(orgLogin)}`, 'core', onRateLimit),
    result.isRepo
      ? ghFetch<RawReadmeResponse>(
          `/repos/${encodeRepoPath(result.target)}/readme`,
          'core',
          onRateLimit
        )
      : Promise.reject(new Error('org target')),
    ghFetch<RawGitTreeResponse>(
      `/repos/${encodeRepoPath(docsRepo)}/git/trees/HEAD?recursive=1`,
      'core',
      onRateLimit
    ),
  ]);

  if (orgRes.status === 'fulfilled') {
    const org = orgRes.value;
    orgName = org.name ?? null;
    orgLocation = org.location ?? null;
    const blogDomain = extractDomain(org.blog);
    const emailDomain = extractDomain(org.email);
    if (blogDomain) orgDomains.add(blogDomain);
    if (emailDomain) orgDomains.add(emailDomain);
  }

  if (readmeRes.status === 'fulfilled' && readmeRes.value.content) {
    const markdown = decodeBase64Utf8(readmeRes.value.content);
    const extracted = extractAffiliatedFromReadme(markdown);
    for (const d of extracted.domains) orgDomains.add(d);
    for (const t of extracted.tokens) affiliatedTokens.add(t);
  }

  if (docsTreeRes.status === 'fulfilled' && Array.isArray(docsTreeRes.value.tree)) {
    const paths = docsTreeRes.value.tree
      .filter((t) => t.type === 'blob' && typeof t.path === 'string')
      .map((t) => t.path);
    gsocArchiveNames = extractGsocArchiveEntries(paths);
  }

  const orgContext: OrgAnalysisContext = {
    orgLogin,
    orgName,
    orgLocation,
    orgDomains: Array.from(orgDomains),
    affiliatedTokens: Array.from(affiliatedTokens),
    gsocArchiveNames,
  };

  // Step 2: Search historical merged PRs mentioning GSoC before 2026 (1 Search call)
  onProgress?.({ phase: 'gsoc-search', done: 0, total: 1 });
  const gsocPrAuthors = new Map<string, number>(); // loginLower -> PR number
  let gsocPrsFound = 0;
  try {
    const q = encodeURIComponent(`is:pr is:merged ${qualifier} GSoC created:<2026-01-01`);
    const gsocRes = await ghFetch<RawSearchResponse>(
      `/search/issues?q=${q}&sort=created&order=desc&per_page=100&page=1`,
      'search',
      onRateLimit
    );
    const items = Array.isArray(gsocRes.items) ? gsocRes.items : [];
    gsocPrsFound = typeof gsocRes.total_count === 'number' ? gsocRes.total_count : items.length;
    for (const item of items) {
      if (item.user?.login) {
        const lower = item.user.login.toLowerCase();
        if (!gsocPrAuthors.has(lower)) {
          gsocPrAuthors.set(lower, item.number);
        }
      }
    }
  } catch {
    // Non-fatal if Search API is temporarily rate-limited
  }

  // Step 3: Inspect public profiles & org memberships for non-bot candidates (cached 24h)
  const candidates = result.contributors.filter((c) => !c.isBot);
  const cache = loadProfileSignalCache();
  const profileMap = new Map<string, ContributorProfileCheck>();
  let done = 0;
  let rateLimited = false;

  const concurrency = 5;
  for (let i = 0; i < candidates.length; i += concurrency) {
    if (rateLimited) break;
    const batch = candidates.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map(async (c) => {
        const key = c.login.toLowerCase();
        const cached = cache[key];
        if (cached) {
          return cached;
        }
        const [userRes, orgsRes, profileReadmeRes] = await Promise.allSettled([
          ghFetch<RawUserProfileDetail>(
            `/users/${encodeURIComponent(c.login)}`,
            'core',
            onRateLimit
          ),
          ghFetch<Array<{ login: string }>>(
            `/users/${encodeURIComponent(c.login)}/orgs?per_page=100`,
            'core',
            onRateLimit
          ),
          ghFetch<RawReadmeResponse>(
            `/repos/${encodeURIComponent(c.login)}/${encodeURIComponent(c.login)}/readme`,
            'core',
            onRateLimit
          ),
        ]);

        if (userRes.status === 'rejected') {
          throw userRes.reason;
        }

        const u = userRes.value;
        const publicOrgs =
          orgsRes.status === 'fulfilled' && Array.isArray(orgsRes.value)
            ? orgsRes.value.map((o) => o.login).filter(Boolean)
            : [];
        const readmeSnippet =
          profileReadmeRes.status === 'fulfilled' && profileReadmeRes.value.content
            ? decodeBase64Utf8(profileReadmeRes.value.content).slice(0, 4000)
            : null;

        const record: ContributorProfileCheck = {
          login: u.login,
          name: u.name ?? null,
          company: u.company ?? null,
          location: u.location ?? null,
          bio: u.bio ?? null,
          email: u.email ?? null,
          blog: u.blog ?? null,
          readmeSnippet,
          publicOrgs,
          checkedAt: new Date().toISOString(),
        };
        cache[key] = record;
        return record;
      })
    );

    for (const s of settled) {
      done += 1;
      if (s.status === 'fulfilled') {
        profileMap.set(s.value.login.toLowerCase(), s.value);
      } else if (
        s.status === 'rejected' &&
        s.reason instanceof GitHubApiError &&
        (s.reason.isRateLimit || s.reason.isAuthError)
      ) {
        rateLimited = true;
        saveProfileSignalCache(cache);
        if (s.reason.isAuthError) throw s.reason;
      }
    }
    onProgress?.({ phase: 'profiles', done, total: candidates.length });
  }

  saveProfileSignalCache(cache);

  // Merge signals back into contributors
  const updatedContributors: ContributorStat[] = result.contributors.map((c) => {
    const lower = c.login.toLowerCase();
    const profile = profileMap.get(lower);
    const evalRes = profile
      ? analyzeProfileSignals(profile, orgContext)
      : { isPrevGsoc: false, isEmployee: false, isPublicOrgMember: false, evidence: [] };

    const evidence = [...evalRes.evidence];
    let isPrevGsoc = evalRes.isPrevGsoc;
    const gsocPrNum = gsocPrAuthors.get(lower);
    if (gsocPrNum !== undefined) {
      isPrevGsoc = true;
      evidence.unshift(`Merged pre-2026 GSoC PR (#${gsocPrNum})`);
    }

    const isPublicOrgMember = c.isPublicOrgMember || evalRes.isPublicOrgMember;
    const isOrgRelated = c.isOrgRelated || isPublicOrgMember || evalRes.isEmployee;
    const reasons = new Set(c.excludeReasons);
    if (isPublicOrgMember) reasons.add('org');
    if (isPrevGsoc) reasons.add('gsoc');
    if (evalRes.isEmployee) reasons.add('employee');

    return {
      ...c,
      isPrevGsoc,
      isEmployee: evalRes.isEmployee,
      isPublicOrgMember,
      isOrgRelated,
      profileChecked: Boolean(profile),
      analysisEvidence: evidence,
      excludeReasons: Array.from(reasons),
    };
  });

  return {
    ...result,
    deepAnalyzedAt: new Date().toISOString(),
    deepAnalyzedCount: profileMap.size,
    gsocPrsFound,
    isTruncated: result.isTruncated || rateLimited,
    truncationReason: rateLimited
      ? 'Deep profile analysis paused early (Core API rate limit). Add a free GitHub token for 5,000 req/hr to check all profiles.'
      : result.truncationReason,
    contributors: updatedContributors,
  };
}

export interface LeaderboardProgress {
  phase: 'members' | 'open' | 'merged';
  scanned: number;
  estimatedTotal: number;
}

/**
 * Fetches all accessible open and merged PRs for a GitHub repo or org
 * (paginates up to GitHub Search API's 1,000-item cap per query — up to 2,000
 * active PRs total) and cross-references public org members + cached
 * `merged_by` maintainers to flag non-GSoC-2027 competitors automatically.
 */
export async function fetchRepoLeaderboard(
  target: string,
  isRepo: boolean,
  onRateLimit?: (info: RateLimitInfo) => void,
  onProgress?: (progress: LeaderboardProgress) => void
): Promise<LeaderboardResult> {
  const qualifier = isRepo ? `repo:${target}` : `org:${target}`;
  const orgName = isRepo ? target.split('/')[0] : target;

  // Cross-reference locally cached `merged_by` maintainers (0 API calls)
  const knownMergers = new Set<string>();
  const mergedCache = loadMergedByCache();
  for (const entry of Object.values(mergedCache)) {
    if (entry?.login) knownMergers.add(entry.login.toLowerCase());
  }

  // Best-effort fetch of public org members (1 Core call; silently ignored for personal accounts)
  const publicOrgMembers = new Set<string>();
  onProgress?.({ phase: 'members', scanned: 0, estimatedTotal: 0 });
  try {
    const members = await ghFetch<Array<{ login: string }>>(
      `/orgs/${encodeURIComponent(orgName)}/public_members?per_page=100`,
      'core',
      onRateLimit
    );
    if (Array.isArray(members)) {
      for (const m of members) {
        if (m?.login) publicOrgMembers.add(m.login.toLowerCase());
      }
    }
  } catch {
    // Ignore 404 (personal account), rate limits on Core, or private org restrictions
  }

  const seenIds = new Set<number>();
  const allItems: RawSearchItem[] = [];
  let totalOpenFound = 0;
  let totalMergedFound = 0;
  let isTruncated = false;
  let truncationReason: string | undefined;

  const pushUnique = (items: RawSearchItem[]) => {
    for (const item of items) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        allItems.push(item);
      }
    }
  };

  const fetchBucket = async (
    stateQuery: 'open' | 'merged',
    phase: 'open' | 'merged'
  ): Promise<void> => {
    const q = encodeURIComponent(`is:pr is:${stateQuery} ${qualifier}`);
    const perPage = 100;
    const maxPages = Math.ceil(SEARCH_API_MAX_ITEMS / perPage);

    for (let page = 1; page <= maxPages; page++) {
      try {
        const data = await ghFetch<RawSearchResponse>(
          `/search/issues?q=${q}&sort=created&order=desc&per_page=${perPage}&page=${page}`,
          'search',
          onRateLimit
        );
        const items = Array.isArray(data.items) ? data.items : [];
        const total = typeof data.total_count === 'number' ? data.total_count : items.length;
        if (phase === 'open') totalOpenFound = total;
        else totalMergedFound = total;

        pushUnique(items);
        const cappedTotal = Math.min(total, SEARCH_API_MAX_ITEMS);
        onProgress?.({
          phase,
          scanned: allItems.length,
          estimatedTotal:
            Math.min(totalOpenFound, SEARCH_API_MAX_ITEMS) +
            Math.min(totalMergedFound, SEARCH_API_MAX_ITEMS) || cappedTotal,
        });

        if (items.length < perPage || page * perPage >= total) {
          break;
        }
        if (page === maxPages && total > SEARCH_API_MAX_ITEMS) {
          isTruncated = true;
          truncationReason = `GitHub Search API caps each query at 1,000 PRs (${total.toLocaleString()} ${stateQuery} PRs exist).`;
        }
      } catch (err) {
        // Preserve already-fetched PRs if we hit rate limit mid-scan
        if (allItems.length > 0 && err instanceof GitHubApiError && err.isRateLimit) {
          isTruncated = true;
          truncationReason = authToken
            ? 'Paused early after hitting Search rate limit (30/min). Showing all PRs fetched so far.'
            : 'Paused early after hitting public Search limit (10/min). Add a free GitHub token for 30/min or wait a minute.';
          break;
        }
        throw err;
      }
    }
  };

  await fetchBucket('open', 'open');
  if (!isTruncated || !truncationReason?.includes('rate limit')) {
    await fetchBucket('merged', 'merged');
  }

  let earliestPrAt: string | undefined;
  for (const item of allItems) {
    if (!earliestPrAt || Date.parse(item.created_at) < Date.parse(earliestPrAt)) {
      earliestPrAt = item.created_at;
    }
  }

  return {
    target,
    isRepo,
    scannedCount: allItems.length,
    totalMergedFound,
    totalOpenFound,
    totalFound: totalOpenFound + totalMergedFound,
    isTruncated,
    truncationReason,
    earliestPrAt,
    contributors: aggregateContributors(allItems, {
      knownMergers,
      publicOrgMembers,
      veteranCutoffIso: GSOC_2027_VETERAN_CUTOFF,
    }),
    scannedAt: new Date().toISOString(),
  };
}

const GOOD_FIRST_ISSUE_RE =
  /(good\s*first\s*issue|first[\s-]*timers?[\s-]*only|beginner|starter|easy\b|newcomer)/i;
const HELP_WANTED_RE =
  /(help\s*wanted|prs?\s*welcome|contributions?\s*welcome|up\s*for\s*grabs)/i;
const GSOC_LABEL_RE = /(gsoc|google\s*summer\s*of\s*code|hacktoberfest|bounty)/i;
const CONFIRMED_LABEL_RE = /(approved|accepted|confirmed|ready|triaged|to[\s-]*do)/i;
const BUG_LABEL_RE = /(\bbug\b|regression|crash|broken|\bfix\b)/i;
const FEATURE_LABEL_RE = /(enhancement|feature|improvement)/i;
const SEVERE_RED_FLAG_RE =
  /(wont[\s-]*fix|won'?t[\s-]*fix|invalid|duplicate|spam|not[\s-]*planned|declined)/i;
const SOFT_RED_FLAG_RE =
  /(stale|blocked|on[\s-]*hold|needs[\s-]*(discussion|info|more[\s-]*info|triage|repro|decision)|waiting|rfc|question|support|discussion)/i;

const MAINTAINER_ASSOC = new Set<AuthorAssociation>(['OWNER', 'MEMBER', 'COLLABORATOR']);

export function extractReferencedIssueKeys(
  prRepoFullName: string,
  title: string,
  body: string | null
): string[] {
  const keys = new Set<string>();
  const cleanedBody = (body ?? '').replace(/```[\s\S]*?(?:```|$)/g, ' ');
  const text = `${title}\n${cleanedBody}`;

  // Full GitHub issue URLs: https://github.com/owner/repo/issues/123
  const urlRe = /github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/issues\/([1-9]\d{0,6})\b/gi;
  for (const m of text.matchAll(urlRe)) {
    keys.add(`${m[1].toLowerCase()}#${m[2]}`);
  }

  // Cross-repo shorthand: owner/repo#123
  const crossRe = /(?:^|[\s([:,;])([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#([1-9]\d{0,6})\b/g;
  for (const m of text.matchAll(crossRe)) {
    keys.add(`${m[1].toLowerCase()}#${m[2]}`);
  }

  // Same-repo shorthand: #123 (skip word/slash-prefixed refs like owner/repo#123 or color hex)
  const localRepo = prRepoFullName.toLowerCase();
  const localRe = /(?:^|[\s([:,;])#([1-9]\d{0,5})(?![0-9A-Za-z_])/g;
  for (const m of text.matchAll(localRe)) {
    keys.add(`${localRepo}#${m[1]}`);
  }

  return Array.from(keys);
}

export function scoreOrgIssue(
  item: RawSearchItem,
  nowMs = Date.now(),
  linkedOpenPrs: LinkedPrRef[] = []
): ScoredIssue {
  const { repoFullName, repoOwner, repoName } = parseRepoFullName(item.repository_url);
  const authorAssociation: AuthorAssociation = item.author_association ?? 'NONE';
  const isMaintainerAuthor = MAINTAINER_ASSOC.has(authorAssociation);
  const isContributorAuthor = authorAssociation === 'CONTRIBUTOR';
  const isAssigned = Boolean(item.assignee) || (Array.isArray(item.assignees) && item.assignees.length > 0);
  const reactionsCount = item.reactions?.total_count ?? 0;
  const commentsCount = item.comments ?? 0;
  const labels = item.labels ?? [];

  let score = 0;
  let hasSevereRedFlag = false;
  const signals: string[] = [];
  const redFlags: string[] = [];

  if (isMaintainerAuthor) {
    score += 35;
    signals.push('Maintainer');
  } else if (isContributorAuthor) {
    score += 15;
    signals.push('Contributor');
  }

  let matchedGfi = false;
  let matchedHelp = false;
  let matchedGsoc = false;
  let matchedConfirmed = false;
  let matchedBug = false;
  let matchedFeature = false;

  for (const label of labels) {
    const name = label.name;
    if (SEVERE_RED_FLAG_RE.test(name)) {
      hasSevereRedFlag = true;
      score -= 50;
      redFlags.push(name);
      continue;
    }
    if (SOFT_RED_FLAG_RE.test(name)) {
      score -= 20;
      redFlags.push(name);
      continue;
    }
    if (!matchedGfi && GOOD_FIRST_ISSUE_RE.test(name)) {
      matchedGfi = true;
      score += 25;
      signals.push('Good first issue');
    } else if (!matchedHelp && HELP_WANTED_RE.test(name)) {
      matchedHelp = true;
      score += 25;
      signals.push('Help wanted');
    } else if (!matchedGsoc && GSOC_LABEL_RE.test(name)) {
      matchedGsoc = true;
      score += 20;
      signals.push('GSoC');
    } else if (!matchedConfirmed && CONFIRMED_LABEL_RE.test(name)) {
      matchedConfirmed = true;
      score += 18;
      signals.push('Confirmed');
    } else if (!matchedBug && BUG_LABEL_RE.test(name)) {
      matchedBug = true;
      score += 10;
      signals.push('Bug');
    } else if (!matchedFeature && FEATURE_LABEL_RE.test(name)) {
      matchedFeature = true;
      score += 6;
      signals.push('Feature');
    }
  }

  if (isAssigned) {
    score -= 20;
    redFlags.push('Assigned');
  } else {
    score += 12;
    signals.push('Unassigned');
  }

  const updatedMs = Date.parse(item.updated_at);
  const ageDays = Number.isFinite(updatedMs) ? (nowMs - updatedMs) / (1000 * 60 * 60 * 24) : 999;
  if (ageDays <= 14) {
    score += 12;
    signals.push('Active');
  } else if (ageDays <= 45) {
    score += 6;
  } else if (ageDays > 180) {
    score -= 12;
    redFlags.push('Inactive');
  }

  if (reactionsCount >= 5) {
    score += 8;
    signals.push('Popular');
  } else if (reactionsCount >= 2) {
    score += 4;
  }
  if (commentsCount >= 1 && commentsCount <= 8) {
    score += 4;
  }

  if (linkedOpenPrs.length > 0) {
    hasSevereRedFlag = true;
    score -= 35;
    redFlags.push('Has open PR');
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const likelihood: IssueLikelihood =
    !hasSevereRedFlag && clampedScore >= 55 ? 'high' : clampedScore >= 30 ? 'medium' : 'low';

  return {
    id: item.id,
    number: item.number,
    title: item.title,
    body: item.body,
    html_url: item.html_url,
    repository_url: item.repository_url ?? '',
    repoFullName,
    repoOwner,
    repoName,
    state: 'open',
    created_at: item.created_at,
    updated_at: item.updated_at,
    closed_at: item.closed_at,
    comments: commentsCount,
    labels,
    user: item.user
      ? {
          login: item.user.login,
          avatar_url: item.user.avatar_url,
          html_url: item.user.html_url,
        }
      : { login: 'ghost', avatar_url: '', html_url: 'https://github.com/ghost' },
    authorAssociation,
    isMaintainerAuthor,
    isContributorAuthor,
    isAssigned,
    reactionsCount,
    linkedOpenPrs,
    score: clampedScore,
    likelihood,
    signals,
    redFlags,
  };
}

/**
 * Fetches recently active open issues for a GitHub org or repo and cross-references
 * recent open PRs (to detect issues that already have an open PR targeting them).
 */
export async function fetchOrgActiveIssues(
  target: string,
  isRepo: boolean,
  maxItems: 100 | 200 = 100,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<OrgIssuesResult> {
  const qualifier = isRepo ? `repo:${target}` : `org:${target}`;
  const issuesQuery = `is:issue is:open ${qualifier}`;
  const prsQuery = `is:pr is:open ${qualifier}`;
  const pages = maxItems === 200 ? 2 : 1;

  const collected: RawSearchItem[] = [];
  let totalOpenFound = 0;

  for (let page = 1; page <= pages; page++) {
    const res = await ghFetch<RawSearchResponse>(
      `/search/issues?q=${encodeURIComponent(issuesQuery)}&sort=updated&order=desc&per_page=100&page=${page}`,
      'search',
      onRateLimit
    );
    totalOpenFound = res.total_count;
    collected.push(...res.items);
    if (res.items.length < 100) break;
  }

  // Cross-reference recent open PRs so issues that already have an active PR are flagged/hidden.
  const prRefMap = new Map<string, LinkedPrRef[]>();
  let openPrsChecked = 0;
  let totalOpenPrsFound = 0;

  for (let page = 1; page <= pages; page++) {
    try {
      const prRes = await ghFetch<RawSearchResponse>(
        `/search/issues?q=${encodeURIComponent(prsQuery)}&sort=updated&order=desc&per_page=100&page=${page}`,
        'search',
        onRateLimit
      );
      totalOpenPrsFound = prRes.total_count;
      openPrsChecked += prRes.items.length;

      for (const pr of prRes.items) {
        const { repoFullName } = parseRepoFullName(pr.repository_url);
        const ref: LinkedPrRef = {
          number: pr.number,
          title: pr.title,
          html_url: pr.html_url,
          authorLogin: pr.user?.login ?? 'ghost',
          repoFullName,
        };
        const keys = extractReferencedIssueKeys(repoFullName, pr.title, pr.body);
        for (const key of keys) {
          const existing = prRefMap.get(key) ?? [];
          if (!existing.some((e) => e.number === ref.number && e.repoFullName === ref.repoFullName)) {
            existing.push(ref);
            prRefMap.set(key, existing);
          }
        }
      }

      if (prRes.items.length < 100) break;
    } catch (err) {
      // If we hit the Search rate limit on the PR cross-check, still return scored issues.
      if (err instanceof GitHubApiError && err.isRateLimit) break;
      throw err;
    }
  }

  const nowMs = Date.now();
  const seen = new Set<number>();
  const scored: ScoredIssue[] = [];
  const repoSet = new Set<string>();

  for (const item of collected) {
    if (item.pull_request || seen.has(item.id)) continue;
    seen.add(item.id);
    const { repoFullName } = parseRepoFullName(item.repository_url);
    const linked = prRefMap.get(`${repoFullName.toLowerCase()}#${item.number}`) ?? [];
    const issue = scoreOrgIssue(item, nowMs, linked);
    scored.push(issue);
    repoSet.add(issue.repoFullName);
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Date.parse(b.updated_at) - Date.parse(a.updated_at);
  });

  return {
    target,
    isRepo,
    totalOpenFound,
    scannedCount: scored.length,
    openPrsChecked,
    totalOpenPrsFound,
    issues: scored,
    repos: Array.from(repoSet).sort((a, b) => a.localeCompare(b)),
    scannedAt: new Date().toISOString(),
  };
}

export interface RawTimelineEvent {
  event?: string;
  source?: {
    type?: string;
    issue?: {
      number?: number;
      title?: string;
      html_url?: string;
      state?: string;
      pull_request?: unknown;
      user?: { login?: string } | null;
      repository?: { full_name?: string };
    };
  };
}

/**
 * Extracts open PR references from GitHub issue timeline `cross-referenced` events.
 * Catches PRs linked in GitHub's Development sidebar and older PRs outside the Search window.
 */
export function extractOpenPrRefsFromTimeline(
  events: RawTimelineEvent[],
  fallbackRepoFullName: string
): LinkedPrRef[] {
  const refs: LinkedPrRef[] = [];
  const seen = new Set<string>();

  for (const ev of events) {
    if (ev.event !== 'cross-referenced') continue;
    const src = ev.source?.issue;
    if (!src || !src.pull_request || src.state !== 'open' || !src.number || !src.html_url) {
      continue;
    }
    const repoFullName = src.repository?.full_name ?? fallbackRepoFullName;
    const key = `${repoFullName.toLowerCase()}#${src.number}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({
      number: src.number,
      title: src.title ?? `PR #${src.number}`,
      html_url: src.html_url,
      authorLogin: src.user?.login ?? 'ghost',
      repoFullName,
    });
  }

  return refs;
}

/**
 * Verifies issues directly against GitHub's issue timeline API (1 Core call per issue)
 * to catch linked open PRs from the Development sidebar or older open PRs.
 */
export async function verifyIssuesLinkedPrs(
  issues: ScoredIssue[],
  onRateLimit?: (info: RateLimitInfo) => void,
  onProgress?: (done: number, total: number) => void
): Promise<{ updated: Map<number, ScoredIssue>; stoppedByRateLimit: boolean }> {
  const updated = new Map<number, ScoredIssue>();
  const targets = issues.filter((i) => !i.devChecked);
  const total = targets.length;
  if (total === 0) return { updated, stoppedByRateLimit: false };

  let cursor = 0;
  let done = 0;
  let stoppedByRateLimit = false;
  const concurrency = 5;

  const worker = async () => {
    while (cursor < total && !stoppedByRateLimit) {
      const idx = cursor++;
      const issue = targets[idx];
      try {
        const events = await ghFetch<RawTimelineEvent[]>(
          `/repos/${encodeRepoPath(issue.repoFullName)}/issues/${issue.number}/timeline?per_page=100`,
          'core',
          onRateLimit
        );
        const timelinePrs = extractOpenPrRefsFromTimeline(events, issue.repoFullName);
        const mergedPrs: LinkedPrRef[] = [...issue.linkedOpenPrs];
        for (const pr of timelinePrs) {
          if (
            !mergedPrs.some(
              (existing) =>
                existing.number === pr.number &&
                existing.repoFullName.toLowerCase() === pr.repoFullName.toLowerCase()
            )
          ) {
            mergedPrs.push(pr);
          }
        }

        const hadOpenPr = issue.redFlags.includes('Has open PR');
        const hasOpenPr = mergedPrs.length > 0;
        const nextRedFlags = hasOpenPr
          ? hadOpenPr
            ? issue.redFlags
            : [...issue.redFlags, 'Has open PR']
          : issue.redFlags;
        const nextScore =
          !hadOpenPr && hasOpenPr ? Math.max(0, issue.score - 35) : issue.score;
        const nextLikelihood: IssueLikelihood = hasOpenPr
          ? nextScore >= 30
            ? 'medium'
            : 'low'
          : issue.likelihood;

        updated.set(issue.id, {
          ...issue,
          linkedOpenPrs: mergedPrs,
          devChecked: true,
          redFlags: nextRedFlags,
          score: nextScore,
          likelihood: nextLikelihood,
        });
      } catch (err) {
        if (err instanceof GitHubApiError && err.isRateLimit) {
          stoppedByRateLimit = true;
          break;
        }
        // Leave issue unmarked on transient error so user can retry.
      } finally {
        done++;
        onProgress?.(done, total);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  return { updated, stoppedByRateLimit };
}

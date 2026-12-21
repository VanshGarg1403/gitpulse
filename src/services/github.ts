import type {
  GitHubUser,
  IssueSummary,
  PrLabel,
  PrStatus,
  PullRequestDetail,
  PullRequestSummary,
  RateLimitInfo,
  TimelineItem,
} from '../types/github';

import { loadToken } from '../utils/storage';

const API_BASE = 'https://api.github.com';

let authToken: string = loadToken();

export function setAuthToken(token: string): void {
  authToken = token.trim();
}

export class GitHubApiError extends Error {
  status: number;
  resetAt?: number;
  isRateLimit: boolean;

  constructor(message: string, status: number, resetAt?: number, isRateLimit = false) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.resetAt = resetAt;
    this.isRateLimit = isRateLimit;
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
          ? 'GitHub API rate limit reached for your token. Please wait for it to reset.'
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

interface RawSearchItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  repository_url: string;
  state: 'open' | 'closed';
  draft?: boolean;
  pull_request?: {
    merged_at?: string | null;
  };
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  comments: number;
  labels: PrLabel[];
  user: {
    login: string;
    avatar_url: string;
    html_url: string;
  };
}

interface RawSearchResponse {
  total_count: number;
  items: RawSearchItem[];
}

function deriveStatus(item: RawSearchItem): PrStatus {
  if (item.pull_request?.merged_at) return 'merged';
  if (item.state === 'closed') return 'closed';
  if (item.draft) return 'draft';
  return 'open';
}

function parseRepoFullName(repositoryUrl: string): {
  repoFullName: string;
  repoOwner: string;
  repoName: string;
} {
  const parts = repositoryUrl.split('/repos/')[1]?.split('/') ?? ['unknown', 'unknown'];
  const repoOwner = parts[0] ?? 'unknown';
  const repoName = parts[1] ?? 'unknown';
  return {
    repoFullName: `${repoOwner}/${repoName}`,
    repoOwner,
    repoName,
  };
}

function mapSearchItem(item: RawSearchItem): PullRequestSummary {
  const { repoFullName, repoOwner, repoName } = parseRepoFullName(item.repository_url);
  return {
    id: item.id,
    number: item.number,
    title: item.title,
    body: item.body,
    html_url: item.html_url,
    repository_url: item.repository_url,
    repoFullName,
    repoOwner,
    repoName,
    state: item.state,
    draft: Boolean(item.draft),
    merged_at: item.pull_request?.merged_at ?? null,
    status: deriveStatus(item),
    created_at: item.created_at,
    updated_at: item.updated_at,
    closed_at: item.closed_at,
    comments: item.comments,
    labels: item.labels ?? [],
    user: item.user,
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
  const q = encodeURIComponent(`is:pr author:${username}`);
  const data = await ghFetch<RawSearchResponse>(
    `/search/issues?q=${q}&sort=updated&order=desc&per_page=${perPage}&page=${page}`,
    'search',
    onRateLimit
  );
  return {
    items: data.items.map(mapSearchItem),
    totalCount: data.total_count,
  };
}

export async function fetchUserIssues(
  username: string,
  page = 1,
  perPage = 100,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<{ items: IssueSummary[]; totalCount: number }> {
  const q = encodeURIComponent(`is:issue author:${username}`);
  const data = await ghFetch<RawSearchResponse>(
    `/search/issues?q=${q}&sort=updated&order=desc&per_page=${perPage}&page=${page}`,
    'search',
    onRateLimit
  );
  return {
    items: data.items.map((item) => {
      const { repoFullName, repoOwner, repoName } = parseRepoFullName(item.repository_url);
      return {
        id: item.id,
        number: item.number,
        title: item.title,
        body: item.body,
        html_url: item.html_url,
        repository_url: item.repository_url,
        repoFullName,
        repoOwner,
        repoName,
        state: item.state,
        created_at: item.created_at,
        updated_at: item.updated_at,
        closed_at: item.closed_at,
        comments: item.comments,
        labels: item.labels ?? [],
        user: item.user,
      };
    }),
    totalCount: data.total_count,
  };
}

export async function fetchIssueComments(
  repoFullName: string,
  number: number,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<TimelineItem[]> {
  const comments = await ghFetch<RawIssueComment[]>(
    `/repos/${repoFullName}/issues/${number}/comments?per_page=100`,
    'core',
    onRateLimit
  );
  return comments
    .map((c) => ({
      id: `issue-comment-${c.id}`,
      kind: 'comment' as const,
      author: c.user ?? FALLBACK_AUTHOR,
      body: c.body,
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
  body: string;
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
  body: string;
  created_at: string;
  html_url: string;
  path?: string;
  diff_hunk?: string;
  user: { login: string; avatar_url: string; html_url: string } | null;
}

const FALLBACK_AUTHOR = {
  login: 'ghost',
  avatar_url: 'https://avatars.githubusercontent.com/u/10137?v=4',
  html_url: 'https://github.com/ghost',
};

export async function fetchPullRequestActivity(
  repoFullName: string,
  number: number,
  onRateLimit?: (info: RateLimitInfo) => void
): Promise<{ detail: PullRequestDetail; timeline: TimelineItem[] }> {
  const base = `/repos/${repoFullName}`;
  const [rawDetail, comments, reviews, reviewComments] = await Promise.all([
    ghFetch<RawPrDetail>(`${base}/pulls/${number}`, 'core', onRateLimit),
    ghFetch<RawIssueComment[]>(`${base}/issues/${number}/comments?per_page=100`, 'core', onRateLimit),
    ghFetch<RawReview[]>(`${base}/pulls/${number}/reviews?per_page=100`, 'core', onRateLimit),
    ghFetch<RawReviewComment[]>(`${base}/pulls/${number}/comments?per_page=100`, 'core', onRateLimit),
  ]);

  const detail: PullRequestDetail = {
    additions: rawDetail.additions,
    deletions: rawDetail.deletions,
    changed_files: rawDetail.changed_files,
    commits: rawDetail.commits,
    headRef: rawDetail.head.ref,
    baseRef: rawDetail.base.ref,
    mergeable_state: rawDetail.mergeable_state,
    requested_reviewers: rawDetail.requested_reviewers ?? [],
    merged_by: rawDetail.merged_by ?? null,
  };

  const timeline: TimelineItem[] = [
    ...comments.map((c) => ({
      id: `comment-${c.id}`,
      kind: 'comment' as const,
      author: c.user ?? FALLBACK_AUTHOR,
      body: c.body,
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
      body: rc.body,
      created_at: rc.created_at,
      html_url: rc.html_url,
      filePath: rc.path,
      diffHunk: rc.diff_hunk,
    })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return { detail, timeline };
}

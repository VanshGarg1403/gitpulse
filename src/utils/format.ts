export function timeAgo(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function getContrastText(hexColor: string): string {
  const clean = hexColor.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#1f2328' : '#ffffff';
}

/**
 * Normalizes a GitHub username from raw input like "@torvalds",
 * "https://github.com/torvalds", or "github.com/torvalds/linux".
 * Returns null if the input cannot be a valid GitHub login.
 */
export function normalizeGitHubUsername(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;

  // Strip URL prefix if user pasted a GitHub profile/repo URL
  s = s.replace(/^https?:\/\/(www\.)?github\.com\//i, '');
  s = s.replace(/^(www\.)?github\.com\//i, '');
  // Strip leading @
  s = s.replace(/^@+/, '');
  // Keep only the first path segment (before / ? #)
  s = s.split(/[/?#]/)[0]?.trim() ?? '';

  // GitHub usernames: 1-39 chars, alphanumeric or single hyphens, no leading/trailing hyphen
  if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(s)) {
    return null;
  }
  return s;
}

/**
 * Normalizes a GitHub org or repo target from raw input like "openMF",
 * "@facebook", "facebook/react", or "https://github.com/facebook/react".
 */
export function normalizeOrgOrRepo(raw: string): { value: string; isRepo: boolean } | null {
  let s = raw.trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\/(www\.)?github\.com\//i, '');
  s = s.replace(/^(www\.)?github\.com\//i, '');
  s = s.replace(/^@+/, '');
  const parts = s.split(/[?#]/)[0]?.split('/').filter(Boolean) ?? [];
  if (parts.length === 0) return null;

  const validSegment = /^[a-z\d](?:[a-z\d._-]*[a-z\d])?$/i;
  if (parts.length >= 2) {
    const owner = parts[0];
    const repo = parts[1];
    if (!validSegment.test(owner) || !validSegment.test(repo)) return null;
    return { value: `${owner}/${repo}`, isRepo: true };
  }

  const org = parts[0];
  if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(org)) return null;
  return { value: org, isRepo: false };
}

export interface RepoBreakdown {
  repoFullName: string;
  total: number;
  merged: number;
  open: number;
  closed: number;
  draft: number;
}

export interface PrInsights {
  decidedCount: number; // merged + closed
  mergeRate: number | null; // merged / (merged + closed) * 100
  overallMergeRate: number | null; // merged / total * 100
  avgComments: number;
  topRepos: RepoBreakdown[];
}

export function computePrInsights(
  prs: Array<{ repoFullName: string; status: 'open' | 'merged' | 'closed' | 'draft'; comments: number }>,
  maxRepos = 5
): PrInsights {
  let merged = 0;
  let closed = 0;
  let totalComments = 0;
  const repoMap = new Map<string, RepoBreakdown>();

  for (const pr of prs) {
    totalComments += pr.comments;
    if (pr.status === 'merged') merged++;
    else if (pr.status === 'closed') closed++;

    let entry = repoMap.get(pr.repoFullName);
    if (!entry) {
      entry = { repoFullName: pr.repoFullName, total: 0, merged: 0, open: 0, closed: 0, draft: 0 };
      repoMap.set(pr.repoFullName, entry);
    }
    entry.total++;
    entry[pr.status]++;
  }

  const decidedCount = merged + closed;
  const mergeRate = decidedCount > 0 ? Math.round((merged / decidedCount) * 100) : null;
  const overallMergeRate = prs.length > 0 ? Math.round((merged / prs.length) * 100) : null;
  const avgComments = prs.length > 0 ? Number((totalComments / prs.length).toFixed(1)) : 0;

  const topRepos = Array.from(repoMap.values())
    .sort((a, b) => b.total - a.total || b.merged - a.merged || a.repoFullName.localeCompare(b.repoFullName))
    .slice(0, maxRepos);

  return { decidedCount, mergeRate, overallMergeRate, avgComments, topRepos };
}

function csvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildPrsCsv(
  prs: Array<{
    repoFullName: string;
    number: number;
    title: string;
    status: string;
    comments: number;
    created_at: string;
    updated_at: string;
    merged_at: string | null;
    html_url: string;
  }>
): string {
  const header = ['Repo', 'Number', 'Title', 'Status', 'Comments', 'Created', 'Updated', 'Merged', 'URL'];
  const rows = prs.map((pr) =>
    [
      pr.repoFullName,
      pr.number,
      pr.title,
      pr.status,
      pr.comments,
      pr.created_at,
      pr.updated_at,
      pr.merged_at ?? '',
      pr.html_url,
    ]
      .map(csvCell)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

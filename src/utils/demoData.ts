import type {
  GitHubUser,
  IssueSummary,
  PrUpdateEvent,
  PullRequestDetail,
  PullRequestSummary,
  TimelineItem,
  UnreadInfo,
} from '../types/github';

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

export const DEMO_USER: GitHubUser = {
  login: 'octocat-demo',
  name: 'Alex Rivera (Demo)',
  avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
  html_url: 'https://github.com/octocat',
  bio: 'Open-source maintainer & TypeScript enthusiast. Exploring demo mode with live update simulation.',
  public_repos: 42,
  followers: 1280,
  following: 164,
};

export const DEMO_PRS: PullRequestSummary[] = [
  {
    id: 1001,
    number: 482,
    title: 'feat(router): add optimistic prefetching for nested routes',
    body: 'Adds hover-based optimistic prefetching to nested route segments with automatic abort on navigation cancel.\n\n### Highlights\n- Reduces median route transition time by ~180ms\n- Respects `Save-Data` header and slow 2G connections\n- Includes unit tests for abort controller cleanup',
    html_url: 'https://github.com/vercel/next.js',
    repository_url: 'https://api.github.com/repos/vercel/next.js',
    repoFullName: 'vercel/next.js',
    repoOwner: 'vercel',
    repoName: 'next.js',
    state: 'open',
    draft: false,
    merged_at: null,
    status: 'open',
    created_at: daysAgo(2),
    updated_at: minsAgo(6),
    closed_at: null,
    comments: 5,
    labels: [
      { id: 1, name: 'enhancement', color: 'a2eeef', description: null },
      { id: 2, name: 'area: router', color: '1d76db', description: null },
    ],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
  {
    id: 1002,
    number: 1934,
    title: 'fix(hooks): prevent stale closure inside useEventCallback',
    body: 'Fixes an edge case where calling the memoized callback during layout commit could read a stale ref value in React 19 concurrent mode.',
    html_url: 'https://github.com/facebook/react',
    repository_url: 'https://api.github.com/repos/facebook/react',
    repoFullName: 'facebook/react',
    repoOwner: 'facebook',
    repoName: 'react',
    state: 'closed',
    draft: false,
    merged_at: minsAgo(22),
    status: 'merged',
    created_at: daysAgo(5),
    updated_at: minsAgo(22),
    closed_at: minsAgo(22),
    comments: 8,
    labels: [{ id: 3, name: 'bug', color: 'd73a4a', description: null }],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
  {
    id: 1003,
    number: 311,
    title: 'chore(build): migrate bundle analyzer plugin to rolldown',
    body: 'Work-in-progress migration to the new rolldown hook API. Still benchmarking gzip size reporting parity.',
    html_url: 'https://github.com/vitejs/vite',
    repository_url: 'https://api.github.com/repos/vitejs/vite',
    repoFullName: 'vitejs/vite',
    repoOwner: 'vitejs',
    repoName: 'vite',
    state: 'open',
    draft: true,
    merged_at: null,
    status: 'draft',
    created_at: daysAgo(1),
    updated_at: hoursAgo(3),
    closed_at: null,
    comments: 2,
    labels: [{ id: 4, name: 'wip', color: 'fbca04', description: null }],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
  {
    id: 1004,
    number: 477,
    title: 'docs(cli): clarify workspace filter flag examples',
    body: 'Adds concrete examples for `--filter` when combining glob patterns with negated scopes.',
    html_url: 'https://github.com/vercel/next.js',
    repository_url: 'https://api.github.com/repos/vercel/next.js',
    repoFullName: 'vercel/next.js',
    repoOwner: 'vercel',
    repoName: 'next.js',
    state: 'closed',
    draft: false,
    merged_at: daysAgo(3),
    status: 'merged',
    created_at: daysAgo(6),
    updated_at: daysAgo(3),
    closed_at: daysAgo(3),
    comments: 3,
    labels: [{ id: 5, name: 'documentation', color: '0075ca', description: null }],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
  {
    id: 1005,
    number: 89,
    title: 'perf(theme): cache resolved CSS variables across re-renders',
    body: 'Attempted memoizing computed styles globally, but closed in favor of native CSS custom property inheritance in #94.',
    html_url: 'https://github.com/tailwindlabs/tailwindcss',
    repository_url: 'https://api.github.com/repos/tailwindlabs/tailwindcss',
    repoFullName: 'tailwindlabs/tailwindcss',
    repoOwner: 'tailwindlabs',
    repoName: 'tailwindcss',
    state: 'closed',
    draft: false,
    merged_at: null,
    status: 'closed',
    created_at: daysAgo(9),
    updated_at: daysAgo(7),
    closed_at: daysAgo(7),
    comments: 4,
    labels: [{ id: 6, name: 'wontfix', color: 'cfd3d7', description: null }],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
];

export const DEMO_UNREAD: Record<number, UnreadInfo> = {
  1001: {
    commentDelta: 2,
    statusChanged: false,
    isNewPr: false,
    updatedSinceSeen: true,
    detectedAt: minsAgo(6),
  },
  1002: {
    commentDelta: 1,
    statusChanged: true,
    previousStatus: 'open',
    isNewPr: false,
    updatedSinceSeen: true,
    detectedAt: minsAgo(22),
  },
};

export const DEMO_EVENTS: PrUpdateEvent[] = [
  {
    id: 'demo-evt-1',
    prId: 1001,
    prNumber: 482,
    prTitle: DEMO_PRS[0].title,
    repoFullName: DEMO_PRS[0].repoFullName,
    prUrl: DEMO_PRS[0].html_url,
    kind: 'new_comments',
    summary: '+2 new comments',
    detectedAt: minsAgo(6),
    commentDelta: 2,
  },
  {
    id: 'demo-evt-2',
    prId: 1002,
    prNumber: 1934,
    prTitle: DEMO_PRS[1].title,
    repoFullName: DEMO_PRS[1].repoFullName,
    prUrl: DEMO_PRS[1].html_url,
    kind: 'status_changed',
    summary: 'Status changed from open → merged',
    detectedAt: minsAgo(22),
    fromStatus: 'open',
    toStatus: 'merged',
  },
];

export const DEMO_ISSUES: IssueSummary[] = [
  {
    id: 2001,
    number: 814,
    title: 'Memory leak when unmounting suspended route boundary',
    body: 'After navigating away from a suspended route in dev mode, the abort listener stays attached to the router cache.\n\n### Steps to reproduce\n1. Open `/dashboard` with artificial 500ms delay\n2. Navigate back before Suspense resolves\n3. Check retained listeners in Chrome DevTools',
    html_url: 'https://github.com/vercel/next.js',
    repository_url: 'https://api.github.com/repos/vercel/next.js',
    repoFullName: 'vercel/next.js',
    repoOwner: 'vercel',
    repoName: 'next.js',
    state: 'open',
    created_at: daysAgo(3),
    updated_at: minsAgo(40),
    closed_at: null,
    comments: 4,
    labels: [
      { id: 10, name: 'bug', color: 'd73a4a', description: null },
      { id: 11, name: 'needs triage', color: 'fbca04', description: null },
    ],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
  {
    id: 2002,
    number: 512,
    title: 'Feature request: export resolved theme tokens from CSS plugin',
    body: 'It would be really useful to inspect resolved CSS variable tokens programmatically when generating chart palettes.',
    html_url: 'https://github.com/tailwindlabs/tailwindcss',
    repository_url: 'https://api.github.com/repos/tailwindlabs/tailwindcss',
    repoFullName: 'tailwindlabs/tailwindcss',
    repoOwner: 'tailwindlabs',
    repoName: 'tailwindcss',
    state: 'open',
    created_at: daysAgo(6),
    updated_at: hoursAgo(8),
    closed_at: null,
    comments: 7,
    labels: [{ id: 12, name: 'enhancement', color: 'a2eeef', description: null }],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
  {
    id: 2003,
    number: 279,
    title: 'docs: add migration notes for Vite 6 environment API',
    body: 'The environment API page could use a short before/after example for custom SSR plugins.',
    html_url: 'https://github.com/vitejs/vite',
    repository_url: 'https://api.github.com/repos/vitejs/vite',
    repoFullName: 'vitejs/vite',
    repoOwner: 'vitejs',
    repoName: 'vite',
    state: 'closed',
    created_at: daysAgo(12),
    updated_at: daysAgo(5),
    closed_at: daysAgo(5),
    comments: 2,
    labels: [{ id: 13, name: 'documentation', color: '0075ca', description: null }],
    user: { login: DEMO_USER.login, avatar_url: DEMO_USER.avatar_url, html_url: DEMO_USER.html_url },
  },
];

export function getDemoIssueComments(issue: IssueSummary): TimelineItem[] {
  return [
    {
      id: `demo-ic1-${issue.id}`,
      kind: 'comment',
      author: {
        login: 'maintainer-alex',
        avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
        html_url: 'https://github.com',
      },
      body:
        issue.state === 'closed'
          ? 'Great catch! Updated the docs in #284 and closing this issue.'
          : 'Thanks for the detailed repro — I can confirm this happens on main as well.',
      created_at: issue.updated_at,
      html_url: issue.html_url,
    },
    {
      id: `demo-ic2-${issue.id}`,
      kind: 'comment',
      author: {
        login: DEMO_USER.login,
        avatar_url: DEMO_USER.avatar_url,
        html_url: DEMO_USER.html_url,
      },
      body: 'Happy to submit a PR once we agree on the preferred fix!',
      created_at: hoursAgo(5),
      html_url: issue.html_url,
    },
  ];
}

export function getDemoActivity(pr: PullRequestSummary): {
  detail: PullRequestDetail;
  timeline: TimelineItem[];
} {
  return {
    detail: {
      additions: pr.id === 1001 ? 184 : 42,
      deletions: pr.id === 1001 ? 37 : 18,
      changed_files: pr.id === 1001 ? 6 : 2,
      commits: pr.id === 1001 ? 4 : 1,
      headRef: `feat/pr-${pr.number}`,
      baseRef: 'main',
      mergeable_state: pr.status === 'open' ? 'clean' : undefined,
      requested_reviewers:
        pr.status === 'open'
          ? [{ login: 'sarah-dev', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' }]
          : [],
      merged_by:
        pr.status === 'merged'
          ? { login: 'maintainer-bot', avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4' }
          : null,
    },
    timeline: [
      {
        id: `demo-c1-${pr.id}`,
        kind: 'review',
        author: {
          login: 'sarah-dev',
          avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
          html_url: 'https://github.com',
        },
        body:
          pr.status === 'merged'
            ? 'LGTM! Clean fix and solid regression test. Merging now.'
            : 'Nice improvement! One small note on the abort signal cleanup below.',
        created_at: pr.updated_at,
        html_url: pr.html_url,
        reviewState: pr.status === 'merged' ? 'APPROVED' : 'COMMENTED',
      },
      {
        id: `demo-c2-${pr.id}`,
        kind: 'review_comment',
        author: {
          login: 'dan-reviewer',
          avatar_url: 'https://avatars.githubusercontent.com/u/3?v=4',
          html_url: 'https://github.com',
        },
        body: 'Should we guard against `navigator.connection` being undefined in Safari?',
        created_at: hoursAgo(1),
        html_url: pr.html_url,
        filePath: 'packages/router/src/prefetch.ts',
        diffHunk: '@@ -42,4 +42,7 @@\n+if (navigator.connection?.saveData) return;',
      },
      {
        id: `demo-c3-${pr.id}`,
        kind: 'comment',
        author: {
          login: 'github-actions',
          avatar_url: 'https://avatars.githubusercontent.com/u/4?v=4',
          html_url: 'https://github.com',
        },
        body: 'All CI checks passed (build, lint, unit tests, e2e-router).',
        created_at: hoursAgo(2),
        html_url: pr.html_url,
      },
    ],
  };
}

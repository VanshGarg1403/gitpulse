import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getContrastText, normalizeGitHubUsername } from './format.ts';
import { dedupeEvents, diffIssues, diffPullRequests, mergeById } from './storage.ts';
import { deriveStatus, encodeRepoPath, parseRepoFullName } from '../services/github.ts';
import type { IssueSummary, PullRequestSummary } from '../types/github.ts';

function makePr(overrides: Partial<PullRequestSummary> = {}): PullRequestSummary {
  return {
    id: 1,
    number: 10,
    title: 'fix: sample',
    body: null,
    html_url: 'https://github.com/org/repo/pull/10',
    repository_url: 'https://api.github.com/repos/org/repo',
    repoFullName: 'org/repo',
    repoOwner: 'org',
    repoName: 'repo',
    state: 'open',
    draft: false,
    merged_at: null,
    status: 'open',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    closed_at: null,
    comments: 0,
    labels: [],
    user: { login: 'alice', avatar_url: '', html_url: '' },
    ...overrides,
  };
}

function makeIssue(overrides: Partial<IssueSummary> = {}): IssueSummary {
  return {
    id: 100,
    number: 42,
    title: 'bug: crash',
    body: null,
    html_url: 'https://github.com/org/repo/issues/42',
    repository_url: 'https://api.github.com/repos/org/repo',
    repoFullName: 'org/repo',
    repoOwner: 'org',
    repoName: 'repo',
    state: 'open',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    closed_at: null,
    comments: 0,
    labels: [],
    user: { login: 'alice', avatar_url: '', html_url: '' },
    ...overrides,
  };
}

describe('normalizeGitHubUsername', () => {
  it('handles plain, @prefixed, and full GitHub URLs', () => {
    assert.equal(normalizeGitHubUsername('torvalds'), 'torvalds');
    assert.equal(normalizeGitHubUsername('  @VanshGarg1403  '), 'VanshGarg1403');
    assert.equal(normalizeGitHubUsername('https://github.com/gaearon'), 'gaearon');
    assert.equal(normalizeGitHubUsername('github.com/facebook/react'), 'facebook');
  });

  it('rejects invalid usernames', () => {
    assert.equal(normalizeGitHubUsername(''), null);
    assert.equal(normalizeGitHubUsername('   '), null);
    assert.equal(normalizeGitHubUsername('-leading'), null);
    assert.equal(normalizeGitHubUsername('trailing-'), null);
    assert.equal(normalizeGitHubUsername('bad name'), null);
  });
});

describe('github helpers', () => {
  it('derives PR status accurately', () => {
    assert.equal(deriveStatus({ state: 'closed', pull_request: { merged_at: '2026-01-01T00:00:00Z' } }), 'merged');
    assert.equal(deriveStatus({ state: 'closed', pull_request: { merged_at: null } }), 'closed');
    assert.equal(deriveStatus({ state: 'open', draft: true }), 'draft');
    assert.equal(deriveStatus({ state: 'open', draft: false }), 'open');
  });

  it('parses and encodes repository paths safely', () => {
    assert.deepEqual(parseRepoFullName('https://api.github.com/repos/owner/my-repo'), {
      repoFullName: 'owner/my-repo',
      repoOwner: 'owner',
      repoName: 'my-repo',
    });
    assert.deepEqual(parseRepoFullName(undefined), {
      repoFullName: 'unknown/unknown',
      repoOwner: 'unknown',
      repoName: 'unknown',
    });
    assert.equal(encodeRepoPath('my org/my repo'), 'my%20org/my%20repo');
  });
});

describe('diffing and dedupe', () => {
  it('produces deterministic event IDs and deduplicates repeated diffs', () => {
    const prev = { 1: { updated_at: '2026-01-01T00:00:00Z', comments: 1, status: 'open' as const } };
    const next = [makePr({ id: 1, comments: 3, updated_at: '2026-01-02T00:00:00Z' })];

    const first = diffPullRequests(prev, next);
    const second = diffPullRequests(prev, next);
    assert.equal(first.events.length, 1);
    assert.equal(first.events[0].id, second.events[0].id);
    assert.equal(dedupeEvents(second.events, first.events).length, 1);
  });

  it('diffs issues for state changes and new comments', () => {
    const prev = { 100: { updated_at: '2026-01-01T00:00:00Z', comments: 0, state: 'open' as const } };
    const next = [makeIssue({ id: 100, comments: 2, state: 'closed', updated_at: '2026-01-02T00:00:00Z' })];
    const events = diffIssues(prev, next);
    assert.equal(events.length, 2);
    assert.equal(events[0].itemType, 'issue');
  });

  it('merges page-1 poll results without wiping loaded pagination', () => {
    const existing = [
      makePr({ id: 1, updated_at: '2026-01-03T00:00:00Z' }),
      makePr({ id: 2, updated_at: '2026-01-02T00:00:00Z' }),
      makePr({ id: 3, updated_at: '2026-01-01T00:00:00Z' }),
    ];
    const freshPage = [
      makePr({ id: 4, updated_at: '2026-01-04T00:00:00Z' }),
      makePr({ id: 1, comments: 5, updated_at: '2026-01-03T12:00:00Z' }),
    ];
    const merged = mergeById(freshPage, existing, true);
    assert.equal(merged.length, 4);
    assert.equal(merged[0].id, 4);
    assert.equal(merged.find((p) => p.id === 1)?.comments, 5);
  });
});

describe('getContrastText', () => {
  it('picks readable foreground contrast', () => {
    assert.equal(getContrastText('ffffff'), '#1f2328');
    assert.equal(getContrastText('000000'), '#ffffff');
    assert.equal(getContrastText('bad'), '#ffffff');
  });
});

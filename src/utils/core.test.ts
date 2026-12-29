import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPrsCsv, computePrInsights, getContrastText, normalizeGitHubUsername, normalizeOrgOrRepo } from './format.ts';
import { buildJiraProxyQuery, collectProfileJiraKeyGroups, extractJiraKeys, mapOrgOrRepoToJira, normalizeJiraProjectKey, resolveJiraTickets } from './jira.ts';
import { cleanMarkdownHtml } from './markdown.ts';
import { dedupeEvents, diffIssues, diffPullRequests, mergeById } from './storage.ts';
import {
  aggregateContributors,
  aggregateMaintainers,
  analyzeProfileSignals,
  deriveStatus,
  detectPastGsocMention,
  encodeRepoPath,
  extractAffiliatedFromReadme,
  extractGsocArchiveEntries,
  extractOpenPrRefsFromTimeline,
  extractReferencedIssueKeys,
  isBotLogin,
  parseRepoFullName,
  scoreOrgIssue,
} from '../services/github.ts';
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

describe('maintainers', () => {
  it('normalizes org and repo targets from plain names or URLs', () => {
    assert.deepEqual(normalizeOrgOrRepo('openMF'), { value: 'openMF', isRepo: false });
    assert.deepEqual(normalizeOrgOrRepo('@AlgoUniversity-Elevate'), {
      value: 'AlgoUniversity-Elevate',
      isRepo: false,
    });
    assert.deepEqual(normalizeOrgOrRepo('https://github.com/facebook/react/pulls'), {
      value: 'facebook/react',
      isRepo: true,
    });
    assert.equal(normalizeOrgOrRepo(''), null);
    assert.equal(normalizeOrgOrRepo('bad org name'), null);
  });

  it('aggregates maintainers ranked by merge count and repos', () => {
    const res = aggregateMaintainers([
      {
        merger: { login: 'alice', avatar_url: 'a', html_url: 'ha' },
        pr: {
          id: 1,
          number: 1,
          title: 'PR 1',
          repoFullName: 'org/repo-b',
          html_url: 'u1',
          merged_at: '2026-01-01T00:00:00Z',
          authorLogin: 'bob',
        },
      },
      {
        merger: { login: 'alice', avatar_url: 'a', html_url: 'ha' },
        pr: {
          id: 2,
          number: 2,
          title: 'PR 2',
          repoFullName: 'org/repo-a',
          html_url: 'u2',
          merged_at: '2026-01-03T00:00:00Z',
          authorLogin: 'carol',
        },
      },
      {
        merger: { login: 'dave', avatar_url: 'd', html_url: 'hd' },
        pr: {
          id: 3,
          number: 3,
          title: 'PR 3',
          repoFullName: 'org/repo-a',
          html_url: 'u3',
          merged_at: '2026-01-04T00:00:00Z',
          authorLogin: 'eve',
        },
      },
    ]);
    assert.equal(res.maintainers.length, 2);
    assert.equal(res.maintainers[0].login, 'alice');
    assert.equal(res.maintainers[0].mergedCount, 2);
    assert.deepEqual(res.maintainers[0].repos, ['org/repo-a', 'org/repo-b']);
    assert.equal(res.maintainers[0].recentPrs[0].id, 2);
    assert.deepEqual(res.repos, ['org/repo-a', 'org/repo-b']);
  });
});

describe('leaderboard', () => {
  it('detects common bots accurately', () => {
    assert.equal(isBotLogin('dependabot[bot]'), true);
    assert.equal(isBotLogin('SubmittyBot'), true);
    assert.equal(isBotLogin('snyk-bot'), true);
    assert.equal(isBotLogin('some-helper', 'Bot'), true);
    assert.equal(isBotLogin('VanshGarg1403'), false);
  });

  it('aggregates merged vs open PRs sorted by merged desc then open desc', () => {
    const base = {
      title: 'pr',
      body: null,
      html_url: 'u',
      repository_url: 'https://api.github.com/repos/Submitty/Submitty',
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
      closed_at: null,
      comments: 0,
      labels: [],
    };
    const stats = aggregateContributors(
      [
        {
          ...base,
          id: 1,
          number: 1,
          state: 'closed',
          author_association: 'CONTRIBUTOR',
          pull_request: { merged_at: '2026-03-02T00:00:00Z' },
          user: { id: 101, login: 'alice', avatar_url: '', html_url: '' },
        },
        {
          ...base,
          id: 2,
          number: 2,
          state: 'open',
          draft: false,
          author_association: 'OWNER',
          user: { id: 101, login: 'alice', avatar_url: '', html_url: '' },
        },
        {
          ...base,
          id: 3,
          number: 3,
          state: 'open',
          draft: false,
          created_at: '2025-02-01T00:00:00Z',
          user: { id: 202, login: 'bob', avatar_url: '', html_url: '' },
        },
        {
          ...base,
          id: 4,
          number: 4,
          state: 'open',
          draft: false,
          user: { id: 202, login: 'bob', avatar_url: '', html_url: '' },
        },
        {
          ...base,
          id: 5,
          number: 5,
          state: 'closed',
          pull_request: { merged_at: null },
          user: { id: 303, login: 'closedOnly', avatar_url: '', html_url: '' },
        },
      ],
      {
        knownMergers: new Set(['alice']),
        publicOrgMembers: new Set(['bob']),
        veteranCutoffIso: '2026-01-01T00:00:00Z',
      }
    );
    assert.equal(stats.length, 2);
    assert.equal(stats[0].login, 'alice');
    assert.equal(stats[0].githubId, 101);
    assert.equal(stats[0].merged, 1);
    assert.equal(stats[0].open, 1);
    assert.equal(stats[0].authorAssociation, 'OWNER');
    assert.equal(stats[0].isOrgRelated, true);
    assert.equal(stats[0].isKnownMerger, true);
    assert.deepEqual(stats[0].excludeReasons, ['maintainer', 'org']);
    assert.equal(stats[1].login, 'bob');
    assert.equal(stats[1].githubId, 202);
    assert.equal(stats[1].merged, 0);
    assert.equal(stats[1].open, 2);
    assert.equal(stats[1].isPublicOrgMember, true);
    assert.equal(stats[1].isOrgRelated, true);
    assert.deepEqual(stats[1].excludeReasons, ['org', 'veteran']);
  });

  it('detects past GSoC mentions without flagging GSoC 2027 aspirants', () => {
    assert.equal(detectPastGsocMention("GSoC'25 @Submitty contributor"), "GSoC'25");
    assert.equal(detectPastGsocMention('Google Summer of Code 2024 Fellow'), 'Google Summer of Code 2024');
    assert.equal(detectPastGsocMention('GSoC Mentor and maintainer'), 'GSoC Mentor');
    assert.equal(detectPastGsocMention('GSoC 2027 aspirant | learning React'), null);
    assert.equal(detectPastGsocMention("Preparing for GSoC'27"), null);
    assert.equal(detectPastGsocMention(null), null);
  });

  it('flags employees, org members, and past GSoCers from profile signals', () => {
    const orgContext = {
      orgLogin: 'Submitty',
      orgName: 'Submitty',
      orgLocation: 'Troy, NY',
      orgDomains: ['submitty.org', 'rpi.edu'],
      affiliatedTokens: ['rensselaer polytechnic institute', 'rcos', 'rpi'],
    };

    const gsocUser = analyzeProfileSignals(
      {
        login: 'paststudent',
        company: null,
        location: null,
        bio: "GSoC '24 @Submitty | CS Student",
        email: null,
        blog: null,
        publicOrgs: ['Submitty'],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      orgContext
    );
    assert.equal(gsocUser.isPrevGsoc, true);
    assert.equal(gsocUser.isEmployee, true);
    assert.equal(gsocUser.isPublicOrgMember, true);
    assert.ok(gsocUser.evidence.length >= 2);

    // Real-world university-affiliated student (no "Submitty" in bio/company)
    const rpiStudent = analyzeProfileSignals(
      {
        login: 'roye2',
        company: null,
        location: 'Rensselaer Polytechnic Institute',
        bio: 'Sophomore Computer Science student at Rensselaer Polytechnic Institute',
        email: null,
        blog: null,
        publicOrgs: [],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      orgContext
    );
    assert.equal(rpiStudent.isEmployee, true);

    const orgLocStudent = analyzeProfileSignals(
      {
        login: 'mattLif',
        company: 'Rensselaer Polytechnic Institute',
        location: 'Troy, NY',
        bio: 'CS/ITWS Student at RPI',
        email: null,
        blog: null,
        publicOrgs: [],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      orgContext
    );
    assert.equal(orgLocStudent.isEmployee, true);

    const employeeUser = analyzeProfileSignals(
      {
        login: 'staffdev',
        company: 'Rapid7',
        location: 'Boston, MA',
        bio: 'Senior Security Engineer',
        email: 'dev@rapid7.com',
        blog: null,
        publicOrgs: [],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      { orgLogin: 'rapid7', orgName: 'Rapid7', orgDomains: ['rapid7.com'] }
    );
    assert.equal(employeeUser.isPrevGsoc, false);
    assert.equal(employeeUser.isEmployee, true);

    const aspirant = analyzeProfileSignals(
      {
        login: 'newbie',
        company: 'Self',
        location: 'India',
        bio: 'Open source enthusiast | GSoC 2027 aspirant',
        email: 'me@gmail.com',
        blog: null,
        publicOrgs: [],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      orgContext
    );
    assert.equal(aspirant.isPrevGsoc, false);
    assert.equal(aspirant.isEmployee, false);
    assert.equal(aspirant.isPublicOrgMember, false);

    // GSoC mention only in profile README (not bio)
    const readmeGsoc = analyzeProfileSignals(
      {
        login: 'readmeuser',
        company: null,
        location: 'India',
        bio: 'Developer',
        email: null,
        blog: null,
        readmeSnippet: '## About\nSelected for Google Summer of Code 2025!',
        publicOrgs: [],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      orgContext
    );
    assert.equal(readmeGsoc.isPrevGsoc, true);
  });

  it('extracts affiliated institutions and academic domains from repo README', () => {
    const sample = `
      from the [Rensselaer Center for Open Source Software (RCOS)](https://new.rcos.io/),
      [Department of Computer Science](https://compsci.rpi.edu/) at
      [Rensselaer Polytechnic Institute](https://www.rpi.edu/).
    `;
    const extracted = extractAffiliatedFromReadme(sample);
    assert.ok(extracted.domains.includes('rpi.edu'));
    assert.ok(extracted.tokens.includes('rpi'));
    assert.ok(extracted.tokens.includes('rcos'));
    assert.ok(extracted.tokens.includes('rensselaer polytechnic institute'));
  });

  it('extracts past GSoC participant names from org docs repo paths and matches profiles', () => {
    const archive = extractGsocArchiveEntries([
      '_docs/developer/google_summer_of_code/index.md',
      '_docs/developer/google_summer_of_code/GSoC_application.md',
      '_docs/developer/google_summer_of_code/2026_project_ideas.md',
      '_docs/developer/google_summer_of_code/2026_Garvit_Khandelwal.md',
      '_docs/developer/google_summer_of_code/2026_Ansh_Jindal.md',
      '_docs/developer/google_summer_of_code/2026_Elyssa_Sumendap.md',
      '_docs/developer/google_summer_of_code/2019_FonNoel.md',
    ]);
    assert.equal(archive['garvit khandelwal'], '_docs/developer/google_summer_of_code/2026_Garvit_Khandelwal.md');
    assert.equal(archive['ansh jindal'], '_docs/developer/google_summer_of_code/2026_Ansh_Jindal.md');
    assert.equal(archive['elyssa sumendap'], '_docs/developer/google_summer_of_code/2026_Elyssa_Sumendap.md');
    assert.equal(archive['fon noel'], '_docs/developer/google_summer_of_code/2019_FonNoel.md');
    assert.equal(archive['project ideas'], undefined);

    const matched = analyzeProfileSignals(
      {
        login: 'jndlansh',
        name: 'Ansh Jindal',
        company: null,
        location: 'India',
        bio: 'Software Guy',
        email: null,
        blog: null,
        publicOrgs: [],
        checkedAt: '2026-12-22T00:00:00Z',
      },
      {
        orgLogin: 'Submitty',
        orgDomains: [],
        gsocArchiveNames: archive,
      }
    );
    assert.equal(matched.isPrevGsoc, true);
    assert.ok(matched.evidence.some((e) => e.includes('2026_Ansh_Jindal.md')));
  });
});

describe('cleanMarkdownHtml', () => {
  it('strips HTML comments, details/summary/dl/dd tags, and orphan closing tags', () => {
    const raw = `</details>
<summary>Source excerpt: Add # frozen_string_literal: true as the first line of new library files.</summary>
<dl>
<dd>
<br>

CodeRabbit inference engine (AGENTS.md)

Files:
- modules/auxiliary/admin/ldap/vmware_vcenter_vmdir_auth_bypass.rb
</dd>
</dl>
</details>
</h6>
<!-- This is an auto-generated comment by CodeRabbit for review status -->
<!-- coderabbit-review-publication v1 -->`;

    const cleaned = cleanMarkdownHtml(raw);
    assert.ok(!cleaned.includes('<!--'));
    assert.ok(!cleaned.includes('<details'));
    assert.ok(!cleaned.includes('</details>'));
    assert.ok(!cleaned.includes('<summary>'));
    assert.ok(!cleaned.includes('<dl>'));
    assert.ok(!cleaned.includes('<dd>'));
    assert.ok(!cleaned.includes('<br>'));
    assert.ok(!cleaned.includes('</h6>'));
    assert.ok(cleaned.includes('**Source excerpt: Add # frozen_string_literal: true as the first line of new library files.**'));
    assert.ok(cleaned.includes('CodeRabbit inference engine (AGENTS.md)'));
    assert.ok(cleaned.includes('- modules/auxiliary/admin/ldap/vmware_vcenter_vmdir_auth_bypass.rb'));
  });

  it('converts linked picture/img badges into clean markdown links', () => {
    const raw = `<!-- coderabbit-ai-generated:v1 -->
<a href="https://app.coderabbit.ai/change-stack/rapid7/metasploit-framework/pull/22460?scope=ghh&amp;cs_source=review_comment"><picture><source media="(prefers-color-scheme: dark)" srcset="https://example.com/dark.svg"><img src="https://example.com/light.svg" alt="Explain Change ->" height="32"></picture></a>
<!-- review_stack_entry_end -->`;

    const cleaned = cleanMarkdownHtml(raw);
    assert.ok(!cleaned.includes('<a '));
    assert.ok(!cleaned.includes('<picture>'));
    assert.ok(!cleaned.includes('<source'));
    assert.ok(!cleaned.includes('<img'));
    assert.ok(!cleaned.includes('<!--'));
    assert.equal(
      cleaned,
      '[Explain Change ->](https://app.coderabbit.ai/change-stack/rapid7/metasploit-framework/pull/22460?scope=ghh&cs_source=review_comment)'
    );
  });

  it('preserves HTML inside fenced and inline code blocks', () => {
    const raw = 'Use `<details>` in markdown.\n\n```html\n<div class="box"><span>keep me</span></div>\n```';
    const cleaned = cleanMarkdownHtml(raw);
    assert.ok(cleaned.includes('`<details>`'));
    assert.ok(cleaned.includes('<div class="box"><span>keep me</span></div>'));
  });
});

describe('scoreOrgIssue', () => {
  const nowMs = Date.parse('2026-12-24T12:00:00Z');

  it('scores maintainer-authored, unassigned, help-wanted active issues as high', () => {
    const scored = scoreOrgIssue(
      {
        id: 1,
        number: 101,
        title: 'Fix login redirect loop',
        body: 'Steps to reproduce...',
        html_url: 'https://github.com/org/repo/issues/101',
        repository_url: 'https://api.github.com/repos/org/repo',
        state: 'open',
        author_association: 'MEMBER',
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-23T00:00:00Z',
        closed_at: null,
        comments: 3,
        labels: [
          { id: 1, name: 'help wanted', color: '008672', description: null },
          { id: 2, name: 'bug', color: 'd73a4a', description: null },
        ],
        reactions: { total_count: 6 },
        user: { login: 'maint', avatar_url: '', html_url: '' },
      },
      nowMs
    );

    assert.equal(scored.likelihood, 'high');
    assert.equal(scored.isMaintainerAuthor, true);
    assert.equal(scored.isAssigned, false);
    assert.ok(scored.score >= 80);
    assert.ok(scored.signals.includes('Maintainer'));
    assert.ok(scored.signals.includes('Help wanted'));
    assert.ok(scored.signals.includes('Unassigned'));
    assert.equal(scored.redFlags.length, 0);
  });

  it('penalizes assigned, stale, wontfix issues down to low', () => {
    const scored = scoreOrgIssue(
      {
        id: 2,
        number: 102,
        title: 'Old declined request',
        body: null,
        html_url: 'https://github.com/org/repo/issues/102',
        repository_url: 'https://api.github.com/repos/org/repo',
        state: 'open',
        author_association: 'NONE',
        assignee: { login: 'someone' },
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-02-01T00:00:00Z',
        closed_at: null,
        comments: 0,
        labels: [{ id: 3, name: 'wontfix', color: 'ffffff', description: null }],
        user: { login: 'random', avatar_url: '', html_url: '' },
      },
      nowMs
    );

    assert.equal(scored.likelihood, 'low');
    assert.equal(scored.isAssigned, true);
    assert.ok(scored.redFlags.includes('wontfix'));
    assert.ok(scored.redFlags.includes('Assigned'));
  });

  it('penalizes and caps issues that already have a linked open PR', () => {
    const scored = scoreOrgIssue(
      {
        id: 3,
        number: 103,
        title: 'Already being worked on',
        body: null,
        html_url: 'https://github.com/org/repo/issues/103',
        repository_url: 'https://api.github.com/repos/org/repo',
        state: 'open',
        author_association: 'MEMBER',
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-23T00:00:00Z',
        closed_at: null,
        comments: 2,
        labels: [{ id: 1, name: 'help wanted', color: '008672', description: null }],
        user: { login: 'maint', avatar_url: '', html_url: '' },
      },
      nowMs,
      [
        {
          number: 555,
          title: 'Fixes #103',
          html_url: 'https://github.com/org/repo/pull/555',
          authorLogin: 'alice',
          repoFullName: 'org/repo',
        },
      ]
    );

    assert.notEqual(scored.likelihood, 'high');
    assert.equal(scored.linkedOpenPrs.length, 1);
    assert.ok(scored.redFlags.includes('Has open PR'));
  });

  it('extracts issue references from PR title/body while ignoring code blocks and hex colors', () => {
    const keys = extractReferencedIssueKeys(
      'org/repo',
      'fix: resolve login crash (#123)',
      'Fixes #456, also see other/proj#78 and https://github.com/foo/bar/issues/99.\nColor #ff00aa.\n```\nFixes #999\n```'
    );
    assert.deepEqual(
      keys.sort(),
      ['foo/bar#99', 'org/repo#123', 'org/repo#456', 'other/proj#78'].sort()
    );
  });

  it('extracts open linked PRs from GitHub timeline cross-referenced events', () => {
    const refs = extractOpenPrRefsFromTimeline(
      [
        {
          event: 'cross-referenced',
          source: {
            issue: {
              number: 88,
              title: 'Draft fix for sidebar link',
              html_url: 'https://github.com/org/repo/pull/88',
              state: 'open',
              pull_request: {},
              user: { login: 'dev1' },
              repository: { full_name: 'org/repo' },
            },
          },
        },
        {
          event: 'cross-referenced',
          source: {
            issue: {
              number: 77,
              title: 'Closed abandoned PR',
              html_url: 'https://github.com/org/repo/pull/77',
              state: 'closed',
              pull_request: {},
              user: { login: 'dev2' },
            },
          },
        },
        {
          event: 'cross-referenced',
          source: {
            issue: {
              number: 66,
              title: 'Related issue (not a PR)',
              html_url: 'https://github.com/org/repo/issues/66',
              state: 'open',
              user: { login: 'dev3' },
            },
          },
        },
      ],
      'org/repo'
    );
    assert.equal(refs.length, 1);
    assert.equal(refs[0].number, 88);
    assert.equal(refs[0].authorLogin, 'dev1');
  });
});

describe('computePrInsights & buildPrsCsv', () => {
  it('computes decided merge rate, overall merge rate, avg comments, and top repos', () => {
    const res = computePrInsights([
      { repoFullName: 'a/one', status: 'merged', comments: 2 },
      { repoFullName: 'a/one', status: 'merged', comments: 4 },
      { repoFullName: 'a/one', status: 'closed', comments: 0 },
      { repoFullName: 'b/two', status: 'merged', comments: 6 },
      { repoFullName: 'b/two', status: 'open', comments: 0 },
    ]);
    assert.equal(res.decidedCount, 4);
    assert.equal(res.mergeRate, 75);
    assert.equal(res.overallMergeRate, 60);
    assert.equal(res.avgComments, 2.4);
    assert.equal(res.topRepos[0].repoFullName, 'a/one');
    assert.equal(res.topRepos[0].total, 3);
    assert.equal(res.topRepos[1].repoFullName, 'b/two');
  });

  it('handles profiles with zero decided PRs cleanly', () => {
    const res = computePrInsights([{ repoFullName: 'a/one', status: 'open', comments: 1 }]);
    assert.equal(res.decidedCount, 0);
    assert.equal(res.mergeRate, null);
    assert.equal(res.overallMergeRate, 0);
  });

  it('builds escaped CSV safely against formula injection', () => {
    const csv = buildPrsCsv([
      {
        repoFullName: 'org/repo',
        number: 7,
        title: '=SUM(A1:A2) "quoted"',
        status: 'merged',
        comments: 3,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
        merged_at: '2026-01-02T00:00:00Z',
        html_url: 'https://github.com/org/repo/pull/7',
      },
    ]);
    assert.ok(csv.startsWith('Repo,Number,Title,Status,Comments,Created,Updated,Merged,URL\n'));
    assert.ok(csv.includes('"\'=SUM(A1:A2) ""quoted"""'));
  });
});

describe('jira helpers', () => {
  it('extracts Jira ticket keys while ignoring technical noise prefixes', () => {
    assert.deepEqual(
      extractJiraKeys('feat(loan): MIFOSAC-696 & WEB-1888 (UTF-8, RFC-9110, CVE-2026-1234, HTTP-2)'),
      ['MIFOSAC-696', 'WEB-1888']
    );
  });

  it('resolves built-in org and custom Jira ticket URLs safely', () => {
    const openMf = resolveJiraTickets('openMF/web-app', 'WEB-1888: Fix cache');
    assert.equal(openMf[0].url, 'https://mifosforge.jira.com/browse/WEB-1888');

    const apache = resolveJiraTickets('apache/fineract', 'FINERACT-3509: Migrate QueryDSL');
    assert.equal(apache[0].url, 'https://issues.apache.org/jira/browse/FINERACT-3509');

    const custom = resolveJiraTickets('myorg/app', 'PROJ-42', { myorg: 'https://jira.myorg.io' });
    assert.equal(custom[0].url, 'https://jira.myorg.io/browse/PROJ-42');

    const unsafe = resolveJiraTickets('bad/app', 'PROJ-1', { bad: 'javascript:alert(1)' });
    assert.equal(unsafe[0].url, null);
  });

  it('normalizes Jira project keys and builds safe proxy queries', () => {
    assert.equal(normalizeJiraProjectKey('  web '), 'WEB');
    assert.equal(normalizeJiraProjectKey('mifosac'), 'MIFOSAC');
    assert.equal(normalizeJiraProjectKey('bad key!'), null);
    assert.equal(normalizeJiraProjectKey(''), null);

    assert.equal(
      buildJiraProxyQuery({
        host: 'mifosforge.jira.com',
        project: 'WEB',
        status: 'new',
        onlyUnassigned: true,
        q: 'cache',
        maxResults: 50,
      }),
      '/api/jira?host=mifosforge.jira.com&project=WEB&status=new&onlyUnassigned=true&q=cache&maxResults=50'
    );
  });

  it('maps GitHub orgs/repos to their public Jira boards', () => {
    assert.deepEqual(mapOrgOrRepoToJira('openMF/web-app').map((p) => p.project), ['WEB']);
    assert.deepEqual(mapOrgOrRepoToJira('openMF/mifos-x-field-officer-app').map((p) => p.project), ['MIFOSAC']);
    assert.deepEqual(mapOrgOrRepoToJira('apache/fineract').map((p) => p.project), ['FINERACT']);
    assert.equal(mapOrgOrRepoToJira('Submitty/Submitty').length, 0);
  });

  it('groups unique profile Jira keys by supported host', () => {
    const groups = collectProfileJiraKeyGroups([
      { repoFullName: 'openMF/web-app', title: 'WEB-1888: Fix cache', body: 'Also see MIFOSAC-696' },
      { repoFullName: 'openMF/web-app', title: 'Follow-up WEB-1888' },
      { repoFullName: 'apache/fineract', title: 'FINERACT-3509: QueryDSL' },
    ]);
    const mifos = groups.find((g) => g.host === 'mifosforge.jira.com');
    const apache = groups.find((g) => g.host === 'issues.apache.org');
    assert.deepEqual(mifos?.keys.sort(), ['MIFOSAC-696', 'WEB-1888']);
    assert.deepEqual(apache?.keys, ['FINERACT-3509']);
  });
});

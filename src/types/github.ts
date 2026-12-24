export type PrStatus = 'open' | 'merged' | 'closed' | 'draft';

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  public_repos: number;
  followers: number;
  following: number;
}

export interface PrLabel {
  id: number;
  name: string;
  color: string;
  description: string | null;
}

export interface PullRequestSummary {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  repository_url: string;
  repoFullName: string; // e.g. "facebook/react"
  repoOwner: string;
  repoName: string;
  state: 'open' | 'closed';
  draft: boolean;
  merged_at: string | null;
  status: PrStatus;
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

export interface PullRequestDetail {
  additions: number;
  deletions: number;
  changed_files: number;
  commits: number;
  headRef: string;
  baseRef: string;
  mergeable_state?: string;
  requested_reviewers: Array<{ login: string; avatar_url: string }>;
  merged_by?: { login: string; avatar_url: string } | null;
}

export type TimelineItemKind = 'comment' | 'review' | 'review_comment';

export interface TimelineItem {
  id: string;
  kind: TimelineItemKind;
  author: {
    login: string;
    avatar_url: string;
    html_url: string;
  };
  body: string;
  created_at: string;
  html_url: string;
  reviewState?: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING';
  filePath?: string;
  diffHunk?: string;
}

export interface RateLimitInfo {
  remaining: number;
  limit: number;
  reset: number; // unix seconds
  bucket: 'core' | 'search';
}

export type UpdateKind = 'new_pr' | 'new_issue' | 'status_changed' | 'new_comments' | 'updated';

export interface PrSnapshot {
  updated_at: string;
  comments: number;
  status: PrStatus;
}

export interface IssueSnapshot {
  updated_at: string;
  comments: number;
  state: IssueStatus;
}

export interface PrUpdateEvent {
  id: string;
  itemType?: 'pr' | 'issue';
  prId: number;
  prNumber: number;
  prTitle: string;
  repoFullName: string;
  prUrl: string;
  kind: UpdateKind;
  summary: string;
  detectedAt: string;
  fromStatus?: PrStatus | IssueStatus;
  toStatus?: PrStatus | IssueStatus;
  commentDelta?: number;
}

export interface UnreadInfo {
  commentDelta: number;
  statusChanged: boolean;
  previousStatus?: PrStatus;
  isNewPr: boolean;
  updatedSinceSeen: boolean;
  detectedAt: string;
}

export type PollIntervalMs = 0 | 60_000 | 120_000 | 300_000 | 600_000;

export interface WatchlistEntry {
  login: string;
  name: string | null;
  avatar_url: string;
  savedAt: string;
}

export type IssueStatus = 'open' | 'closed';

export interface IssueSummary {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  repository_url: string;
  repoFullName: string;
  repoOwner: string;
  repoName: string;
  state: IssueStatus;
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

export interface MergedPrRef {
  id: number;
  number: number;
  title: string;
  repoFullName: string;
  html_url: string;
  merged_at: string;
  authorLogin: string;
}

export interface MaintainerEntry {
  login: string;
  avatar_url: string;
  html_url: string;
  mergedCount: number;
  repos: string[];
  lastMergedAt: string;
  recentPrs: MergedPrRef[];
}

export interface OrgScanResult {
  target: string; // e.g. "openMF" or "facebook/react"
  isRepo: boolean;
  scannedCount: number;
  totalMergedFound: number;
  cacheHits: number;
  maintainers: MaintainerEntry[];
  repos: string[];
  scannedAt: string;
}

export type AuthorAssociation =
  | 'OWNER'
  | 'MEMBER'
  | 'COLLABORATOR'
  | 'CONTRIBUTOR'
  | 'FIRST_TIME_CONTRIBUTOR'
  | 'FIRST_TIMER'
  | 'NONE';

export interface ContributorProfileCheck {
  login: string;
  name?: string | null;
  company: string | null;
  location: string | null;
  bio: string | null;
  email: string | null;
  blog: string | null;
  readmeSnippet?: string | null;
  publicOrgs: string[];
  checkedAt: string;
}

export interface ContributorStat {
  login: string;
  githubId?: number;
  avatar_url: string;
  html_url: string;
  merged: number;
  open: number;
  closed: number;
  total: number;
  isBot: boolean;
  isOrgRelated: boolean;
  isKnownMerger: boolean;
  isPublicOrgMember: boolean;
  isPrevGsoc: boolean;
  isEmployee: boolean;
  profileChecked: boolean;
  analysisEvidence: string[];
  authorAssociation: AuthorAssociation;
  firstPrAt: string;
  lastPrAt: string;
  excludeReasons: Array<'bot' | 'org' | 'maintainer' | 'gsoc' | 'employee' | 'veteran'>;
}

export interface LeaderboardResult {
  target: string;
  isRepo: boolean;
  scannedCount: number;
  totalMergedFound: number;
  totalOpenFound: number;
  totalFound: number;
  isTruncated: boolean;
  truncationReason?: string;
  earliestPrAt?: string;
  deepAnalyzedAt?: string;
  deepAnalyzedCount?: number;
  gsocPrsFound?: number;
  contributors: ContributorStat[];
  scannedAt: string;
}

export type IssueLikelihood = 'high' | 'medium' | 'low';

export interface LinkedPrRef {
  number: number;
  title: string;
  html_url: string;
  authorLogin: string;
  repoFullName: string;
}

export interface ScoredIssue extends IssueSummary {
  authorAssociation: AuthorAssociation;
  isMaintainerAuthor: boolean;
  isContributorAuthor: boolean;
  isAssigned: boolean;
  reactionsCount: number;
  linkedOpenPrs: LinkedPrRef[];
  devChecked?: boolean;
  score: number;
  likelihood: IssueLikelihood;
  signals: string[];
  redFlags: string[];
}

export interface OrgIssuesResult {
  target: string;
  isRepo: boolean;
  totalOpenFound: number;
  scannedCount: number;
  openPrsChecked: number;
  totalOpenPrsFound: number;
  devCheckedCount?: number;
  issues: ScoredIssue[];
  repos: string[];
  scannedAt: string;
}



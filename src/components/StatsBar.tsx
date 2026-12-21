import {
  BellDot,
  CircleDot,
  FolderGit2,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Layers,
  ExternalLink,
} from 'lucide-react';
import type { PrStatus } from '../types/github';

export type StatusFilter = 'all' | PrStatus | 'unread';

interface StatsBarProps {
  total: number;
  open: number;
  merged: number;
  closed: number;
  draft: number;
  repos: number;
  unread: number;
  issuesCount: number | null;
  username: string;
  isDemo: boolean;
  activeFilter: StatusFilter;
  onSelectFilter: (filter: StatusFilter) => void;
}

export function StatsBar({
  total,
  open,
  merged,
  closed,
  draft,
  repos,
  unread,
  issuesCount,
  username,
  isDemo,
  activeFilter,
  onSelectFilter,
}: StatsBarProps) {
  const filterCards: Array<{
    key: StatusFilter;
    label: string;
    value: number;
    color: string;
    badgeBg: string;
    Icon: typeof Layers;
  }> = [
    { key: 'all', label: 'Total PRs', value: total, color: 'text-fg', badgeBg: 'bg-fg/10 text-fg', Icon: Layers },
    { key: 'open', label: 'Open', value: open, color: 'text-pr-open', badgeBg: 'bg-pr-open/14 text-pr-open', Icon: GitPullRequest },
    { key: 'merged', label: 'Merged', value: merged, color: 'text-pr-merged', badgeBg: 'bg-pr-merged/14 text-pr-merged', Icon: GitMerge },
    { key: 'closed', label: 'Closed', value: closed, color: 'text-pr-closed', badgeBg: 'bg-pr-closed/14 text-pr-closed', Icon: GitPullRequestClosed },
    { key: 'draft', label: 'Draft', value: draft, color: 'text-pr-draft', badgeBg: 'bg-pr-draft/14 text-pr-draft', Icon: GitPullRequestDraft },
    { key: 'unread', label: 'Unread', value: unread, color: 'text-accent', badgeBg: 'bg-accent/14 text-accent', Icon: BellDot },
  ];

  const issuesHref = `https://github.com/search?q=${encodeURIComponent(`is:issue author:${username}`)}&type=issues`;

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
      {filterCards.map((item) => {
        const isSelected = activeFilter === item.key;
        const Icon = item.Icon;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelectFilter(item.key)}
            className={`group rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 ${
              isSelected
                ? 'border-accent bg-accent/10 shadow-[0_0_0_1px_var(--accent)]'
                : 'border-border bg-surface/90 shadow-xs hover:border-fg-subtle/55 hover:bg-surface'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-fg-subtle">{item.label}</span>
              <span className={`flex h-6 w-6 items-center justify-center rounded-lg ${item.badgeBg}`}>
                <Icon className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${item.color}`}>
              {item.value}
            </div>
          </button>
        );
      })}

      {/* Issues Raised Card */}
      <a
        href={isDemo ? 'https://github.com/issues' : issuesHref}
        target="_blank"
        rel="noreferrer"
        title={`View issues raised by @${username} on GitHub`}
        className="group rounded-2xl border border-amber-500/25 bg-gradient-to-br from-surface to-amber-500/[0.06] p-3.5 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-amber-500/55"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-fg-subtle">
            Issues
            <ExternalLink className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover:opacity-100" />
          </span>
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500 dark:text-amber-400">
            <CircleDot className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
          {issuesCount === null ? '—' : issuesCount}
        </div>
      </a>

      {/* Repos Card */}
      <div className="rounded-2xl border border-border bg-surface/90 p-3.5 text-left shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-fg-subtle">Repos</span>
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-fg-muted">
            <FolderGit2 className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-fg-muted">
          {repos}
        </div>
      </div>
    </div>
  );
}

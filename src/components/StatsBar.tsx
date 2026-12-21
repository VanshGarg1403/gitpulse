import {
  BellDot,
  CircleDot,
  FolderGit2,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Layers,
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
  issuesTotal: number;
  activeSection: 'prs' | 'issues';
  activeFilter: StatusFilter;
  onSelectFilter: (filter: StatusFilter) => void;
  onSelectIssues: () => void;
}

export function StatsBar({
  total,
  open,
  merged,
  closed,
  draft,
  repos,
  unread,
  issuesTotal,
  activeSection,
  activeFilter,
  onSelectFilter,
  onSelectIssues,
}: StatsBarProps) {
  const filterCards: Array<{
    key: StatusFilter;
    label: string;
    value: number;
    color: string;
    iconColor: string;
    Icon: typeof Layers;
  }> = [
    { key: 'all', label: 'All PRs', value: total, color: 'text-fg', iconColor: 'text-fg-muted', Icon: Layers },
    { key: 'open', label: 'Open', value: open, color: 'text-pr-open', iconColor: 'text-pr-open', Icon: GitPullRequest },
    { key: 'merged', label: 'Merged', value: merged, color: 'text-pr-merged', iconColor: 'text-pr-merged', Icon: GitMerge },
    { key: 'closed', label: 'Closed', value: closed, color: 'text-pr-closed', iconColor: 'text-pr-closed', Icon: GitPullRequestClosed },
    { key: 'draft', label: 'Draft', value: draft, color: 'text-pr-draft', iconColor: 'text-pr-draft', Icon: GitPullRequestDraft },
    { key: 'unread', label: 'Unread', value: unread, color: 'text-accent', iconColor: 'text-accent', Icon: BellDot },
  ];

  const issuesSelected = activeSection === 'issues';

  return (
    <div
      role="region"
      aria-label="Repository contribution summary"
      className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8"
    >
      {filterCards.map((item) => {
        const isSelected = activeSection === 'prs' && activeFilter === item.key;
        const Icon = item.Icon;
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelectFilter(item.key)}
            className={`interactive-card cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-[transform,border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
              isSelected
                ? 'border-accent bg-accent/10'
                : 'border-border bg-surface hover:border-fg-subtle/60 hover:bg-surface-elevated/60'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-medium text-fg-subtle">{item.label}</span>
              <Icon className={`h-3.5 w-3.5 shrink-0 ${item.iconColor}`} aria-hidden="true" />
            </div>
            <div className={`mt-1.5 font-mono text-xl font-semibold tracking-tight tabular-nums ${item.color}`}>
              {item.value}
            </div>
          </button>
        );
      })}

      {/* Issues Raised — switches to in-app Issues view */}
      <button
        type="button"
        aria-pressed={issuesSelected}
        onClick={onSelectIssues}
        className={`interactive-card cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-[transform,border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-issue focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
          issuesSelected
            ? 'border-issue bg-issue/12'
            : 'border-issue/35 bg-surface hover:border-issue/70 hover:bg-issue/[0.06]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[11px] font-medium text-fg-subtle">Issues</span>
          <CircleDot className="h-3.5 w-3.5 shrink-0 text-issue" aria-hidden="true" />
        </div>
        <div className="mt-1.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-issue">
          {issuesTotal}
        </div>
      </button>

      {/* Repos count */}
      <div className="rounded-xl border border-border-subtle bg-surface/70 px-3 py-2.5 text-left">
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[11px] font-medium text-fg-subtle">Repos</span>
          <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
        </div>
        <div className="mt-1.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-fg-muted">
          {repos}
        </div>
      </div>
    </div>
  );
}

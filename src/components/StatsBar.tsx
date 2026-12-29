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
import type { CSSProperties } from 'react';
import type { PrStatus } from '../types/github';
import { handleSpotlightMove } from '../utils/spotlight';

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
  mergeRate?: number | null;
  activeSection: 'prs' | 'issues';
  activeFilter: StatusFilter;
  viewMode: 'list' | 'repos';
  onSelectFilter: (filter: StatusFilter) => void;
  onSelectIssues: () => void;
  onSelectRepos: () => void;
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
  mergeRate = null,
  activeSection,
  activeFilter,
  viewMode,
  onSelectFilter,
  onSelectIssues,
  onSelectRepos,
}: StatsBarProps) {
  const filterCards: Array<{
    key: StatusFilter;
    label: string;
    value: number;
    color: string;
    iconBg: string;
    glow: string;
    Icon: typeof Layers;
  }> = [
    { key: 'all', label: 'All PRs', value: total, color: 'text-fg', iconBg: 'bg-fg/10 text-fg-muted', glow: 'var(--accent)', Icon: Layers },
    { key: 'open', label: 'Open', value: open, color: 'text-pr-open', iconBg: 'bg-pr-open/14 text-pr-open', glow: 'var(--pr-open)', Icon: GitPullRequest },
    { key: 'merged', label: 'Merged', value: merged, color: 'text-pr-merged', iconBg: 'bg-pr-merged/14 text-pr-merged', glow: 'var(--pr-merged)', Icon: GitMerge },
    { key: 'closed', label: 'Closed', value: closed, color: 'text-pr-closed', iconBg: 'bg-pr-closed/14 text-pr-closed', glow: 'var(--pr-closed)', Icon: GitPullRequestClosed },
    { key: 'draft', label: 'Draft', value: draft, color: 'text-pr-draft', iconBg: 'bg-pr-draft/14 text-pr-draft', glow: 'var(--pr-draft)', Icon: GitPullRequestDraft },
    { key: 'unread', label: 'Unread', value: unread, color: 'text-accent', iconBg: 'bg-accent/15 text-accent', glow: 'var(--accent)', Icon: BellDot },
  ];

  const issuesSelected = activeSection === 'issues';
  const reposSelected = viewMode === 'repos';

  return (
    <div
      role="region"
      aria-label="Repository contribution summary"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8"
    >
      {filterCards.map((item) => {
        const isSelected = activeSection === 'prs' && viewMode === 'list' && activeFilter === item.key;
        const Icon = item.Icon;
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelectFilter(item.key)}
            onPointerMove={handleSpotlightMove}
            style={{ '--glow-color': item.glow } as CSSProperties}
            className={`spotlight-card interactive-card cursor-pointer rounded-2xl border px-3 py-3 text-left transition-[transform,border-color,background-color,box-shadow] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
              isSelected
                ? 'border-accent bg-accent/12 shadow-[0_0_24px_-8px_var(--accent)]'
                : 'border-border bg-surface/90 hover:border-accent/45 hover:bg-surface-elevated/70'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-medium text-fg-subtle">{item.label}</span>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${item.iconBg}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
            <div className={`mt-2 flex items-baseline gap-1.5 font-mono text-xl font-semibold tracking-tight tabular-nums ${item.color}`}>
              <span>{item.value}</span>
              {item.key === 'merged' && mergeRate !== null && (
                <span
                  title={`${mergeRate}% of decided PRs (merged + closed) were merged`}
                  className="rounded-md bg-pr-merged/15 px-1.5 py-0.5 text-[10px] font-semibold text-pr-merged"
                >
                  {mergeRate}%
                </span>
              )}
            </div>
          </button>
        );
      })}

      {/* Issues Raised — switches to in-app Issues view */}
      <button
        type="button"
        aria-pressed={issuesSelected}
        onClick={onSelectIssues}
        onPointerMove={handleSpotlightMove}
        style={{ '--glow-color': 'var(--issue)' } as CSSProperties}
        className={`spotlight-card interactive-card cursor-pointer rounded-2xl border px-3 py-3 text-left transition-[transform,border-color,background-color,box-shadow] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-issue focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
          issuesSelected
            ? 'border-issue bg-issue/12 shadow-[0_0_24px_-8px_var(--issue)]'
            : 'border-issue/30 bg-surface/90 hover:border-issue/65 hover:bg-issue/[0.06]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[11px] font-medium text-fg-subtle">Issues</span>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-issue/14 text-issue">
            <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 font-mono text-xl font-semibold tracking-tight tabular-nums text-issue">
          {issuesTotal}
        </div>
      </button>

      {/* Repos — now clickable, toggles By Repo grouped view */}
      <button
        type="button"
        aria-pressed={reposSelected}
        onClick={onSelectRepos}
        onPointerMove={handleSpotlightMove}
        style={{ '--glow-color': 'var(--accent-secondary)' } as CSSProperties}
        title="Group items by repository"
        className={`spotlight-card interactive-card cursor-pointer rounded-2xl border px-3 py-3 text-left transition-[transform,border-color,background-color,box-shadow] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
          reposSelected
            ? 'border-accent-secondary bg-accent-secondary/12 shadow-[0_0_24px_-8px_var(--accent-secondary)]'
            : 'border-accent-secondary/30 bg-surface/90 hover:border-accent-secondary/65 hover:bg-accent-secondary/[0.06]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[11px] font-medium text-fg-subtle">Repos</span>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-secondary/14 text-accent-secondary">
            <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 font-mono text-xl font-semibold tracking-tight tabular-nums text-accent-secondary">
          {repos}
        </div>
      </button>
    </div>
  );
}

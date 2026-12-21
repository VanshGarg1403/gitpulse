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
  activeFilter,
  onSelectFilter,
}: StatsBarProps) {
  const items: Array<{
    key: StatusFilter | 'repos';
    label: string;
    value: number;
    color: string;
    clickable: boolean;
  }> = [
    { key: 'all', label: 'Total PRs', value: total, color: 'text-fg', clickable: true },
    { key: 'open', label: 'Open', value: open, color: 'text-pr-open', clickable: true },
    { key: 'merged', label: 'Merged', value: merged, color: 'text-pr-merged', clickable: true },
    { key: 'closed', label: 'Closed', value: closed, color: 'text-pr-closed', clickable: true },
    { key: 'draft', label: 'Draft', value: draft, color: 'text-pr-draft', clickable: true },
    { key: 'unread', label: 'Unread', value: unread, color: 'text-accent', clickable: true },
    { key: 'repos', label: 'Repos', value: repos, color: 'text-fg-muted', clickable: false },
  ];

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
      {items.map((item) => {
        const isSelected = item.clickable && activeFilter === item.key;
        const base =
          'rounded-xl border px-3.5 py-3 text-left transition-colors';
        const style = isSelected
          ? 'border-accent bg-accent/10'
          : 'border-border bg-surface hover:border-fg-subtle/50';

        if (!item.clickable) {
          return (
            <div key={item.key} className={`${base} border-border bg-surface`}>
              <div className="text-[11px] font-medium text-fg-subtle">{item.label}</div>
              <div className={`mt-1 text-xl font-bold tabular-nums ${item.color}`}>
                {item.value}
              </div>
            </div>
          );
        }

        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelectFilter(item.key as StatusFilter)}
            className={`${base} ${style}`}
          >
            <div className="text-[11px] font-medium text-fg-subtle">{item.label}</div>
            <div className={`mt-1 text-xl font-bold tabular-nums ${item.color}`}>
              {item.value}
            </div>
          </button>
        );
      })}
    </div>
  );
}

import { GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft } from 'lucide-react';
import type { PrStatus } from '../types/github';

const CONFIG: Record<
  PrStatus,
  { label: string; colorClass: string; bgClass: string; Icon: typeof GitPullRequest }
> = {
  open: {
    label: 'Open',
    colorClass: 'text-pr-open',
    bgClass: 'bg-pr-open/12 border-pr-open/30 text-pr-open',
    Icon: GitPullRequest,
  },
  merged: {
    label: 'Merged',
    colorClass: 'text-pr-merged',
    bgClass: 'bg-pr-merged/12 border-pr-merged/30 text-pr-merged',
    Icon: GitMerge,
  },
  closed: {
    label: 'Closed',
    colorClass: 'text-pr-closed',
    bgClass: 'bg-pr-closed/12 border-pr-closed/30 text-pr-closed',
    Icon: GitPullRequestClosed,
  },
  draft: {
    label: 'Draft',
    colorClass: 'text-pr-draft',
    bgClass: 'bg-pr-draft/12 border-pr-draft/30 text-pr-draft',
    Icon: GitPullRequestDraft,
  },
};

export function StatusIcon({ status, className = 'h-4 w-4' }: { status: PrStatus; className?: string }) {
  const { Icon, colorClass } = CONFIG[status];
  return <Icon className={`${className} shrink-0 ${colorClass}`} />;
}

export function StatusBadge({ status }: { status: PrStatus }) {
  const { Icon, label, bgClass } = CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${bgClass}`}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

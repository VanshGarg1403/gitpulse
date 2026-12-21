import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';

interface TokenModalProps {
  open: boolean;
  currentToken: string;
  onClose: () => void;
  onSave: (token: string) => void;
}

export function TokenModal({ open, currentToken, onClose, onSave }: TokenModalProps) {
  const [value, setValue] = useState(currentToken);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setValue(currentToken);
      setVisible(false);
    }
  }, [open, currentToken]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasSaved = Boolean(currentToken.trim());

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(value.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="animate-backdrop absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="GitHub Token Settings"
        className="animate-view-swap relative z-10 w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-fg">GitHub Token (Optional)</h2>
              <p className="text-xs text-fg-subtle">
                {hasSaved ? 'Active — 5,000 req/hr limit' : 'Unauthenticated — 60 req/hr limit'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close token settings"
            className="cursor-pointer rounded-lg p-1.5 text-fg-muted transition-colors hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {hasSaved && (
            <div className="flex items-center gap-2 rounded-xl border border-pr-open/30 bg-pr-open/10 px-3 py-2 text-xs text-pr-open">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Token saved locally — higher GitHub API limits enabled.
            </div>
          )}

          <div>
            <label htmlFor="gh-token-input" className="mb-1.5 block text-xs font-medium text-fg">
              Personal Access Token
            </label>
            <div className="relative">
              <input
                id="gh-token-input"
                type={visible ? 'text' : 'password'}
                name="github-pat"
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="ghp_… or github_pat_…"
                className="w-full rounded-xl border border-border bg-canvas py-2 pr-10 pl-3 font-mono text-xs text-fg placeholder:text-fg-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
              <button
                type="button"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? 'Hide token' : 'Show token'}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-fg-subtle hover:text-fg"
              >
                {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
              <span>Boosts quota from 60/hr to 5,000/hr.</span>
              <a
                href="https://github.com/settings/tokens/new?description=GitPulse%20(read-only)&scopes="
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-medium text-accent hover:text-accent-hover"
              >
                Create token
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-fg-subtle">
              Leave <strong className="font-medium text-fg-muted">all scopes unchecked</strong> — no
              permissions are needed for public profiles. Only check{' '}
              <code className="font-mono text-fg-muted">repo</code> if you want private repos too.
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-canvas/70 px-3 py-2.5 text-[11px] leading-relaxed text-fg-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              Your token stays strictly in this browser&apos;s <code className="font-mono text-fg">localStorage</code>{' '}
              and is sent directly to <code className="font-mono text-fg">api.github.com</code>. No
              third-party backend is used.
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {hasSaved ? (
              <button
                type="button"
                onClick={() => {
                  onSave('');
                  onClose();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-pr-closed/35 px-3 py-2 text-xs font-medium text-pr-closed transition-colors hover:bg-pr-closed/10"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-border px-3 py-2 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-elevated hover:text-fg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
              >
                Save Token
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('GitPulse uncaught error:', error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-fg">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-xl">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-pr-closed/15 text-pr-closed">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-base font-bold text-fg">Something went wrong</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-fg-muted break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reload GitPulse
          </button>
        </div>
      </div>
    );
  }
}

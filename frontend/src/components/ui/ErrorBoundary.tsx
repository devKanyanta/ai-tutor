import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Last resort: a page that crashed says so and offers a way out, instead of going blank. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Page crashed:', error, info.componentStack); }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center">
        <h1 className="text-2xl text-ink-900">Something broke on this page</h1>
        <p className="mt-2 max-w-sm text-ink-600">Your progress is saved. Reloading usually fixes it.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button onClick={() => window.location.reload()} className="btn btn-primary">Reload</button>
          <a href="/contact" className="btn btn-ghost">Tell us about it</a>
        </div>
      </main>
    );
  }
}

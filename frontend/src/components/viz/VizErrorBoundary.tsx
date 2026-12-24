import { Component, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

interface Props { children: ReactNode; label?: string }
interface State { failed: boolean }

/**
 * Keeps a broken visualization from ever taking the lesson down: if a renderer throws
 * (bad data, a library quirk, WebGL unavailable), the student just sees a quiet note.
 */
export class VizErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Visualization failed to render:', error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="note" className="flex items-center gap-2 rounded-lg border border-ink-200 bg-ink-50 px-4 py-3 text-sm text-ink-600">
          <AlertCircle className="h-4 w-4 shrink-0 text-clay-500" />
          This {this.props.label ?? 'visualization'} couldn’t be shown. The written explanation above has everything you need.
        </div>
      );
    }
    return this.props.children;
  }
}

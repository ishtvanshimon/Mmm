import React from 'react';
import { RefreshCw } from 'lucide-react';
import { MouseMascot } from './MouseMascot';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        displayMessage = `${parsed.error} (${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'data'})`;
      }
    } catch {
      // Standard error string
    }
    return { hasError: true, message: displayMessage };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F0E6] text-[#102B23] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFDF7] border border-[#173D30]/12 p-7 shadow-sm text-center">
            <div className="mx-auto mb-4 w-20 h-20">
              <MouseMascot variant="empty" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-[#102B23]">
              Kitchen sync paused
            </h1>
            <p className="mt-2 text-sm text-[#102B23]/75 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Reload MMM
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

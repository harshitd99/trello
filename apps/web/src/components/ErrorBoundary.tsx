import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error details are deliberately kept out of user-facing DOM.
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="page-loader" role="alert">
          <div className="surface-card" style={{ maxWidth: '28rem', textAlign: 'center' }}>
            <h1 style={{ marginTop: 0, fontSize: '1.25rem' }}>Something went wrong</h1>
            <p style={{ color: 'var(--color-text-secondary)' }}>
              An unexpected interface error occurred. Please try again or reload the page.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <Button variant="secondary" onClick={this.handleReset}>
                Try again
              </Button>
              <Button variant="primary" onClick={() => window.location.reload()}>
                Reload page
              </Button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

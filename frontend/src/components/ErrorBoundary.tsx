import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fatal">
        <h1>Something went wrong</h1>
        <p>The page hit an unexpected problem. Your data is safe. Please reload the page.</p>
        <button className="btn primary" onClick={() => location.reload()}>Reload page</button>
      </div>
    );
  }
}

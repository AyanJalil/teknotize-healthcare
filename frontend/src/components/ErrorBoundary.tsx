import { Component, ErrorInfo, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

interface State {
  error: Error | null;
}

class Boundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <h1 className="text-xl font-semibold text-black">This page ran into a problem</h1>
        <p className="mt-1 max-w-md text-sm text-body">The rest of the app still works. Try reloading, or go to another page from the menu.</p>
        <pre className="mt-4 max-w-xl overflow-x-auto rounded-md bg-whiten px-4 py-2 text-left text-xs text-danger">{this.state.error.message}</pre>
        <button onClick={() => window.location.reload()} className="mt-5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-800">
          Reload page
        </button>
      </div>
    );
  }
}

/** Keeps one broken page from blanking the whole app; resets on navigation. */
const ErrorBoundary = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
};

export default ErrorBoundary;

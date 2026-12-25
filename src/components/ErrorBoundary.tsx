import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORAGE_KEY, readStored } from '../state/store';
import { download } from '../state/transfer';
import { Button } from '../ui/kit';

/** Last resort. Offers the data and a way out, since a reload may fail again. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unexpected error', error, info);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const stored = readStored(STORAGE_KEY);
    return (
      <div className="mx-auto max-w-md space-y-4 p-6">
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p>Reload the page. If that does not help, save your data and start again.</p>
        <Button className="w-full" onClick={() => window.location.reload()}>
          Reload
        </Button>
        {stored && (
          <>
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => download('financial-plan-raw.json', stored)}
            >
              Save my data
            </Button>
            <Button
              variant="danger"
              className="w-full"
              onClick={() => {
                if (!window.confirm('Delete the plan stored in this browser?')) return;
                localStorage.removeItem(STORAGE_KEY);
                window.location.assign(import.meta.env.BASE_URL);
              }}
            >
              Delete it and start again
            </Button>
          </>
        )}
      </div>
    );
  }
}

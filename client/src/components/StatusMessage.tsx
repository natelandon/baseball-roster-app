import type { ReactNode } from 'react';

interface Props {
  kind: 'loading' | 'error' | 'empty';
  children: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}

export function StatusMessage({ kind, children, onRetry, retryLabel = 'Try again' }: Props) {
  if (kind === 'error') {
    return (
      <div className="status status--error" role="alert">
        <p className="status__title">Rain delay</p>
        <p>{children}</p>
        {onRetry && (
          <button type="button" className="button" onClick={onRetry}>
            {retryLabel}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={`status status--${kind}`} role="status" aria-live="polite">
      {kind === 'loading' && <span className="spinner" aria-hidden="true" />}
      <p>{children}</p>
    </div>
  );
}

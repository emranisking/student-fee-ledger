import type { ReactNode } from 'react';
import { errorMessage } from '../api/client';

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function QueryState({ isLoading, error, onRetry, children }: {
  isLoading: boolean; error: unknown; onRetry: () => void; children: ReactNode;
}) {
  if (isLoading) return <p className="muted">Loading…</p>;
  if (error) return (
    <Alert>
      <strong>Could not load this page.</strong> {errorMessage(error)}{' '}
      <button className="btn small" onClick={onRetry}>Try again</button>
    </Alert>
  );
  return <>{children}</>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function Card({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card">
      {(title || actions) && <header className="card-head">{title && <h2>{title}</h2>}{actions}</header>}
      {children}
    </section>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return <div className={`stat ${tone ?? ''}`}><span>{label}</span><strong>{value}</strong></div>;
}

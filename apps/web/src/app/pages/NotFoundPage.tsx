import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="page-loader">
      <div className="surface-card" style={{ maxWidth: '28rem', textAlign: 'center' }}>
        <h1 style={{ marginTop: 0, fontSize: '1.375rem' }}>Page not found</h1>
        <p style={{ color: 'var(--color-text-secondary)' }}>
          The page you requested does not exist or has been moved.
        </p>
        <Link to="/dashboard">Go to dashboard</Link>
      </div>
    </main>
  );
}

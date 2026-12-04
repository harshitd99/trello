import type { ReactNode } from 'react';

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand-panel" aria-label="Platform overview">
        <div className="auth-brand-mark">
          <span className="auth-brand-logo" aria-hidden="true">
            T
          </span>
          <span>Trello</span>
        </div>

        <div className="auth-brand-copy">
          <h1>Organize team work with clarity and momentum.</h1>
          <p>
            Coordinate boards, workflows, and team priorities in one structured collaborative
            workspace.
          </p>
          <ul className="auth-brand-highlights">
            <li>
              <span className="auth-brand-dot" aria-hidden="true" />
              <span>Workspace isolation across organizations and boards</span>
            </li>
            <li>
              <span className="auth-brand-dot" aria-hidden="true" />
              <span>Short-lived access tokens with HttpOnly refresh sessions</span>
            </li>
            <li>
              <span className="auth-brand-dot" aria-hidden="true" />
              <span>Built for fast, predictable team execution</span>
            </li>
          </ul>
        </div>

        <div className="auth-brand-footer">Collaborative Work Management Platform</div>
      </aside>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-heading">
          <div className="auth-card__mobile-brand">
            <span className="auth-card__mobile-badge" aria-hidden="true">
              T
            </span>
            <span>Trello</span>
          </div>

          <header className="auth-card__header">
            <h1 id="auth-heading" className="auth-card__title">
              {title}
            </h1>
            <p className="auth-card__subtitle">{subtitle}</p>
          </header>

          {children}

          {footer ? <div className="auth-card__footer">{footer}</div> : null}
        </section>
      </main>
    </div>
  );
}

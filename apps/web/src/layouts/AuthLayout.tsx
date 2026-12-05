import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  mode?: 'login' | 'signup';
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, mode = 'login', children, footer }: AuthLayoutProps) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand-panel" aria-label="Platform overview">
        <div className="auth-brand-mark">
          <BrandLogo tone="inverse" />
        </div>

        <div className="auth-brand-copy">
          <h1>Plan. Collaborate. Get Things Done.</h1>
          <p>
            Coordinate workspaces, Kanban boards, and real-time team execution in one structured
            collaborative platform.
          </p>

          <div className="auth-illustration" aria-hidden="true">
            <div className="auth-illustration__col">
              <span className="auth-illustration__header" />
              <span className="auth-illustration__card" />
              <span className="auth-illustration__card auth-illustration__card--short" />
            </div>
            <div className="auth-illustration__col">
              <span className="auth-illustration__header" />
              <span className="auth-illustration__card auth-illustration__card--accent" />
              <span className="auth-illustration__card" />
            </div>
            <div className="auth-illustration__col">
              <span className="auth-illustration__header" />
              <span className="auth-illustration__card" />
            </div>
          </div>

          <ul className="auth-brand-highlights">
            <li>
              <span className="auth-brand-dot" aria-hidden="true" />
              <span>Workspace isolation with role-based access control</span>
            </li>
            <li>
              <span className="auth-brand-dot" aria-hidden="true" />
              <span>Real-time board updates and live presence</span>
            </li>
            <li>
              <span className="auth-brand-dot" aria-hidden="true" />
              <span>Fast, predictable workflows across desktop and mobile</span>
            </li>
          </ul>
        </div>

        <div className="auth-brand-footer">Real-Time Collaborative Work Management Platform</div>
      </aside>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-heading">
          <div className="auth-card__mobile-brand">
            <BrandLogo />
          </div>

          <nav className="auth-mode-tabs" aria-label="Authentication mode">
            <Link
              to="/login"
              className={`auth-mode-tabs__item ${mode === 'login' ? 'auth-mode-tabs__item--active' : ''}`}
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              className={`auth-mode-tabs__item ${mode === 'signup' ? 'auth-mode-tabs__item--active' : ''}`}
            >
              Sign up
            </Link>
          </nav>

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

import { Bell, Monitor, Moon, Palette, Shield, Sliders, Sun, User as UserIcon } from 'lucide-react';
import { useState } from 'react';
import { Alert, Avatar, Badge, Checkbox } from '../../components';
import { useAuth } from '../../features/auth';
import { useTheme } from '../providers/ThemeContext';
import type { ThemeMode } from '../providers/ThemeContext';

type SettingsSection = 'account' | 'appearance' | 'preferences' | 'notifications' | 'security';

export function SettingsPage() {
  const { user } = useAuth();
  const {
    themeMode,
    resolvedTheme,
    setThemeMode,
    sidebarCollapsed,
    setSidebarCollapsed,
    compactDensity,
    setCompactDensity,
  } = useTheme();
  const [section, setSection] = useState<SettingsSection>('account');

  if (!user) {
    return null;
  }

  const navItems: { id: SettingsSection; label: string; icon: typeof UserIcon }[] = [
    { id: 'account', label: 'Account', icon: UserIcon },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'preferences', label: 'Preferences', icon: Sliders },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'security', label: 'Security', icon: Shield },
  ];

  const themeChoices: { mode: ThemeMode; label: string; description: string; icon: typeof Sun }[] =
    [
      {
        mode: 'light',
        label: 'Light',
        description: 'Crisp cool-gray canvas with high-contrast white cards.',
        icon: Sun,
      },
      {
        mode: 'dark',
        label: 'Dark',
        description: 'Deep navy surfaces calibrated for low-light focus.',
        icon: Moon,
      },
      {
        mode: 'system',
        label: 'System',
        description: 'Automatically follow your OS light or dark preference.',
        icon: Monitor,
      },
    ];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div className="page-header__title-group">
          <h1 className="page-header__title">Settings</h1>
          <p className="page-header__subtitle">
            View your account identity and configure local appearance and interface preferences.
          </p>
        </div>
      </header>

      <div className="settings-layout">
        <nav className="surface-card settings-nav" aria-label="Settings sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                className={`settings-nav__item ${active ? 'settings-nav__item--active' : ''}`}
                onClick={() => setSection(item.id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <section className="surface-card page-stack" aria-live="polite">
          {section === 'account' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <Avatar name={user.name} seed={user.id} size="lg" />
                <div>
                  <h2 className="section-heading">{user.name}</h2>
                  <p className="section-subtitle">
                    @{user.username} &middot; {user.email}
                  </p>
                </div>
                <Badge variant="success">{user.status}</Badge>
              </div>

              <dl className="account-details">
                <div className="account-details__item">
                  <dt className="account-details__label">Full name</dt>
                  <dd className="account-details__value">{user.name}</dd>
                </div>
                <div className="account-details__item">
                  <dt className="account-details__label">Username</dt>
                  <dd className="account-details__value">@{user.username}</dd>
                </div>
                <div className="account-details__item">
                  <dt className="account-details__label">Email address</dt>
                  <dd className="account-details__value">{user.email}</dd>
                </div>
                <div className="account-details__item">
                  <dt className="account-details__label">Global role</dt>
                  <dd className="account-details__value">{user.globalRole}</dd>
                </div>
              </dl>

              <Alert variant="info">
                Account details are loaded from <code>GET /api/v1/auth/me</code>. Self-service
                profile editing and avatar uploads are not yet supported by the backend API.
              </Alert>
            </>
          ) : null}

          {section === 'appearance' ? (
            <>
              <div>
                <h2 className="section-heading">Appearance</h2>
                <p className="section-subtitle">
                  Active theme: <strong>{resolvedTheme}</strong> (persisted locally in your browser)
                </p>
              </div>

              <div className="settings-option-grid" role="group" aria-label="Theme mode selection">
                {themeChoices.map((choice) => {
                  const Icon = choice.icon;
                  const active = themeMode === choice.mode;
                  return (
                    <button
                      key={choice.mode}
                      type="button"
                      aria-pressed={active}
                      className={`theme-choice-card ${active ? 'theme-choice-card--active' : ''}`}
                      onClick={() => setThemeMode(choice.mode)}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="theme-choice-card__title">{choice.label}</span>
                      <span className="theme-choice-card__desc">{choice.description}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}

          {section === 'preferences' ? (
            <>
              <div>
                <h2 className="section-heading">Interface Preferences</h2>
                <p className="section-subtitle">Saved locally in your browser across sessions.</p>
              </div>

              <div className="page-stack" style={{ gap: '0.875rem' }}>
                <Checkbox
                  id="pref-sidebar-collapsed"
                  label="Collapse desktop sidebar by default"
                  description="Keep more horizontal room available for Kanban boards."
                  checked={sidebarCollapsed}
                  onChange={(e) => setSidebarCollapsed(e.target.checked)}
                />
                <Checkbox
                  id="pref-compact-density"
                  label="Compact interface density"
                  description="Apply tighter vertical rhythm where supported."
                  checked={compactDensity}
                  onChange={(e) => setCompactDensity(e.target.checked)}
                />
              </div>
            </>
          ) : null}

          {section === 'notifications' ? (
            <>
              <div>
                <h2 className="section-heading">Notification Preferences</h2>
                <p className="section-subtitle">
                  In-app real-time notifications are active whenever you are signed in.
                </p>
              </div>
              <Alert variant="info">
                Per-channel email or digest notification preferences are not yet available in the
                backend API. You can manage read/unread notifications on the Notifications page.
              </Alert>
            </>
          ) : null}

          {section === 'security' ? (
            <>
              <div>
                <h2 className="section-heading">Security</h2>
                <p className="section-subtitle">
                  Sessions use short-lived access tokens with HttpOnly refresh cookies.
                </p>
              </div>
              <Alert variant="info">
                Self-service password updates and multi-factor authentication endpoints are not yet
                exposed by the backend API.
              </Alert>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}

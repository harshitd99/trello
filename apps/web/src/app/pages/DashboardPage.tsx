import { useAuth } from '../../features/auth';

export function DashboardPage() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  return (
    <div className="dashboard-grid">
      <section className="surface-card dashboard-hero" aria-labelledby="dashboard-heading">
        <span className="dashboard-hero__eyebrow">Authenticated Workspace</span>
        <h1 id="dashboard-heading" className="dashboard-hero__title">
          Welcome, {user.name}
        </h1>
        <p className="dashboard-hero__subtitle">
          Your session is active and authenticated. Workspace modules such as organizations, boards,
          and lists will appear here in upcoming phases.
        </p>

        <dl className="account-details">
          <div className="account-details__item">
            <dt className="account-details__label">Username</dt>
            <dd className="account-details__value">@{user.username}</dd>
          </div>
          <div className="account-details__item">
            <dt className="account-details__label">Email</dt>
            <dd className="account-details__value">{user.email}</dd>
          </div>
          <div className="account-details__item">
            <dt className="account-details__label">Account status</dt>
            <dd className="account-details__value">{user.status}</dd>
          </div>
          <div className="account-details__item">
            <dt className="account-details__label">Role</dt>
            <dd className="account-details__value">{user.globalRole}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

import { Alert, Button, Spinner } from '../../../components';
import type { ActivityScope } from '../api/activityApi';
import { useActivityFeed } from '../hooks/useActivityFeed';

export interface ActivityFeedProps {
  scope: ActivityScope;
  targetId: string | undefined;
  title?: string;
  compact?: boolean;
}

function formatActivityType(type: string): string {
  return type.replace('.', ' · ').replace(/_/g, ' ');
}

function formatTimestamp(iso: string): string {
  if (!iso) {
    return '';
  }
  return iso.slice(0, 16).replace('T', ' ');
}

export function ActivityFeed({
  scope,
  targetId,
  title = 'Activity',
  compact = false,
}: ActivityFeedProps) {
  const { activities, isLoading, isError, error, hasMore, loadMore, refetch } = useActivityFeed(
    scope,
    targetId,
    compact ? 15 : 30,
  );

  return (
    <section
      className={compact ? 'card-modal__section' : 'surface-card activity-panel'}
      aria-label={title}
    >
      <div className="card-modal__section-header">
        <h3 className={compact ? 'card-modal__subheading' : 'section-heading'}>{title}</h3>
        <Button variant="ghost" size="sm" onClick={() => void refetch()}>
          Refresh
        </Button>
      </div>

      {isLoading ? (
        <div className="org-list__status" role="status">
          <Spinner size="sm" label="Loading activity" />
          <span>Loading activity...</span>
        </div>
      ) : isError ? (
        <Alert variant="error">{error?.message ?? 'Failed to load activity feed.'}</Alert>
      ) : activities.length === 0 ? (
        <p className="card-column__empty">No activity recorded yet.</p>
      ) : (
        <>
          <ul className="activity-feed">
            {activities.map((entry) => (
              <li key={entry.id} className="activity-feed__item">
                <div className="activity-feed__row">
                  <span className="activity-feed__summary">
                    <strong>{entry.actor.name}</strong> · {entry.summary}
                  </span>
                  <span className="activity-feed__badge">{formatActivityType(entry.type)}</span>
                </div>
                <span className="comment-item__meta">
                  @{entry.actor.username} · {formatTimestamp(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>

          {hasMore ? (
            <div className="org-form__actions">
              <Button variant="secondary" size="sm" onClick={loadMore}>
                Load more
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

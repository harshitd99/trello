import { Bell, CheckCheck, ExternalLink, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  SkeletonList,
  useToast,
} from '../../../components';
import { formatRelativeTime } from '../../../utils/boardVisuals';
import { useNotifications } from '../hooks/useNotifications';

export function NotificationsPage() {
  const { showToast } = useToast();
  const {
    notifications,
    unreadCount,
    isLoading,
    isError,
    error,
    unreadOnly,
    setUnreadOnly,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refetch,
    isMarkingAllRead,
  } = useNotifications(true);

  const handleAction = async (fn: () => Promise<unknown>, fallback: string) => {
    try {
      await fn();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Notification action failed',
        message: err instanceof Error ? err.message : fallback,
      });
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <div className="page-header__title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <h1 className="page-header__title">Notifications</h1>
            {unreadCount > 0 ? <Badge variant="primary">{unreadCount} unread</Badge> : null}
          </div>
          <p className="page-header__subtitle">
            Real-time updates for card assignments, comments, and workspace activity.
          </p>
        </div>

        <div className="page-header__actions">
          <Checkbox
            id="notifications-page-unread-only"
            label="Unread only"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={unreadCount === 0 || isMarkingAllRead}
            isLoading={isMarkingAllRead}
            loadingText="Marking..."
            onClick={() =>
              void handleAction(() => markAllAsRead(), 'Failed to mark all notifications read.')
            }
          >
            <CheckCheck size={15} aria-hidden="true" />
            <span>Mark all as read</span>
          </Button>
        </div>
      </header>

      <section className="surface-card" aria-label="Notifications list">
        {isLoading ? (
          <SkeletonList rows={3} />
        ) : isError ? (
          <ErrorState
            title="Unable to load notifications"
            message={error?.message ?? 'Failed to fetch notifications.'}
            onRetry={() => void refetch()}
          />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={<Bell size={22} />}
            title={unreadOnly ? 'No unread notifications' : 'You are all caught up'}
            description={
              unreadOnly
                ? 'Switch off the unread filter to review older notifications.'
                : 'New assignments, comments, and board updates will appear here in real time.'
            }
          />
        ) : (
          <ul className="notifications-page-list">
            {notifications.map((item) => {
              const targetHref = item.boardId
                ? item.cardId
                  ? `/boards/${item.boardId}?cardId=${encodeURIComponent(item.cardId)}`
                  : `/boards/${item.boardId}`
                : null;

              return (
                <li
                  key={item.id}
                  className={`notification-card ${!item.isRead ? 'notification-card--unread' : ''}`}
                >
                  <div className="notification-card__body">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <strong className="notif-item__title">{item.title}</strong>
                        <Badge variant="neutral">{item.type.replace(/_/g, ' ')}</Badge>
                        {!item.isRead ? <span className="notif-dot" aria-label="Unread" /> : null}
                      </div>
                      <p className="notif-item__message" style={{ marginTop: '0.25rem' }}>
                        {item.message}
                      </p>
                      <p
                        className="comment-item__meta"
                        style={{ marginTop: '0.35rem', marginBottom: 0 }}
                      >
                        {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="comment-item__actions">
                    {targetHref ? (
                      <Link to={targetHref} className="btn btn--secondary btn--sm">
                        <ExternalLink size={13} aria-hidden="true" />
                        <span>{item.cardId ? 'Open card' : 'Open board'}</span>
                      </Link>
                    ) : null}
                    {!item.isRead ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void handleAction(
                            () => markAsRead(item.id),
                            'Failed to mark notification read.',
                          )
                        }
                      >
                        Mark read
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="btn--danger-text"
                      aria-label={`Delete notification ${item.title}`}
                      onClick={() =>
                        void handleAction(
                          () => deleteNotification(item.id),
                          'Failed to delete notification.',
                        )
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Spinner, useToast } from '../../../components';
import { useNotifications } from '../hooks/useNotifications';

export function NotificationBellMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen]);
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
    isMarkingAllRead,
  } = useNotifications(isOpen);

  const runNotificationAction = async (
    action: () => Promise<unknown>,
    fallbackMessage: string,
  ): Promise<void> => {
    setActionError(null);
    try {
      await action();
    } catch (err) {
      const msg = err instanceof Error ? err.message : fallbackMessage;
      setActionError(msg);
      showToast({ variant: 'error', title: 'Notification error', message: msg });
    }
  };

  return (
    <div className="notif-menu" ref={containerRef}>
      <Button
        variant="secondary"
        size="sm"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        onClick={() => {
          setActionError(null);
          setIsOpen((prev) => !prev);
        }}
      >
        <span>Notifications</span>
        {unreadCount > 0 ? <span className="notif-badge">{unreadCount}</span> : null}
      </Button>

      {isOpen ? (
        <section
          className="surface-card notif-popover"
          role="dialog"
          aria-label="Notification center"
        >
          <div className="notif-popover__header">
            <h2 className="card-modal__subheading">Notifications</h2>
            <div className="comment-item__actions">
              <Button
                variant="ghost"
                size="sm"
                disabled={unreadCount === 0 || isMarkingAllRead}
                onClick={() =>
                  void runNotificationAction(
                    () => markAllAsRead(),
                    'Failed to mark all notifications read.',
                  )
                }
              >
                Mark all read
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setIsOpen(false)}>
                Close
              </Button>
            </div>
          </div>

          <label className="boards-panel__checkbox">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
            />
            <span>Unread only</span>
          </label>

          {actionError ? <Alert variant="error">{actionError}</Alert> : null}

          {isLoading ? (
            <div className="org-list__status" role="status">
              <Spinner size="sm" label="Loading notifications" />
              <span>Loading notifications...</span>
            </div>
          ) : isError ? (
            <Alert variant="error">{error?.message ?? 'Failed to load notifications.'}</Alert>
          ) : notifications.length === 0 ? (
            <p className="card-column__empty">
              {unreadOnly ? 'No unread notifications.' : 'You are all caught up.'}
            </p>
          ) : (
            <ul className="notif-list">
              {notifications.map((item) => (
                <li
                  key={item.id}
                  className={`notif-item ${!item.isRead ? 'notif-item--unread' : ''}`}
                >
                  <div className="notif-item__top">
                    <strong className="notif-item__title">{item.title}</strong>
                    {!item.isRead ? <span className="notif-dot" aria-label="Unread" /> : null}
                  </div>
                  <p className="notif-item__message">{item.message}</p>
                  <div className="notif-item__footer">
                    <span className="comment-item__meta">{item.createdAt.slice(0, 10)}</span>
                    <div className="comment-item__actions">
                      {item.boardId ? (
                        <Link
                          to={
                            item.cardId
                              ? `/boards/${item.boardId}?cardId=${encodeURIComponent(item.cardId)}`
                              : `/boards/${item.boardId}`
                          }
                          className="btn btn--ghost btn--sm"
                          onClick={() => setIsOpen(false)}
                        >
                          View
                        </Link>
                      ) : null}
                      {!item.isRead ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void runNotificationAction(
                              () => markAsRead(item.id),
                              'Failed to mark notification read.',
                            )
                          }
                        >
                          Mark read
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="btn--danger-text"
                        onClick={() =>
                          void runNotificationAction(
                            () => deleteNotification(item.id),
                            'Failed to delete notification.',
                          )
                        }
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}

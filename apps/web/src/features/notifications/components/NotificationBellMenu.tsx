import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Spinner } from '../../../components';
import { useNotifications } from '../hooks/useNotifications';

export function NotificationBellMenu() {
  const [isOpen, setIsOpen] = useState(false);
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

  return (
    <div className="notif-menu">
      <Button
        variant="secondary"
        size="sm"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        onClick={() => setIsOpen((prev) => !prev)}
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
                onClick={() => void markAllAsRead()}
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
                          to={`/boards/${item.boardId}`}
                          className="btn btn--ghost btn--sm"
                          onClick={() => setIsOpen(false)}
                        >
                          View
                        </Link>
                      ) : null}
                      {!item.isRead ? (
                        <Button variant="ghost" size="sm" onClick={() => void markAsRead(item.id)}>
                          Mark read
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="btn--danger-text"
                        onClick={() => void deleteNotification(item.id)}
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

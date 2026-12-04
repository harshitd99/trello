import type { BoardPresenceUser } from '@trello/types';
import type { RealtimeConnectionStatus } from '../context/RealtimeContext';

export interface BoardPresenceBarProps {
  connectionStatus: RealtimeConnectionStatus;
  users: readonly BoardPresenceUser[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getStatusLabel(status: RealtimeConnectionStatus): string {
  switch (status) {
    case 'connected':
      return 'Live sync on';
    case 'connecting':
    case 'reconnecting':
      return 'Connecting...';
    case 'error':
      return 'Sync offline';
    case 'disconnected':
    default:
      return 'Offline';
  }
}

export function BoardPresenceBar({ connectionStatus, users }: BoardPresenceBarProps) {
  return (
    <div className="board-presence" aria-label="Realtime board status">
      <span
        className={`presence-status-pill presence-status-pill--${connectionStatus}`}
        title={`Realtime connection: ${connectionStatus}`}
      >
        <span className="presence-status-pill__dot" aria-hidden="true" />
        <span>{getStatusLabel(connectionStatus)}</span>
      </span>

      {users.length > 0 ? (
        <ul className="board-presence__list" aria-label="Active collaborators">
          {users.map((entry) => (
            <li
              key={entry.user.id}
              className={`presence-avatar presence-avatar--${entry.status}`}
              title={`${entry.user.name} (@${entry.user.username}) · ${entry.status}`}
              aria-label={`${entry.user.name} (${entry.status})`}
            >
              {getInitials(entry.user.name)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

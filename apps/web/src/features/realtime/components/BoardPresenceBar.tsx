import type { BoardPresenceUser } from '@trello/types';
import { Avatar } from '../../../components';
import type { RealtimeConnectionStatus } from '../context/RealtimeContext';

export interface BoardPresenceBarProps {
  connectionStatus: RealtimeConnectionStatus;
  users: readonly BoardPresenceUser[];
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
        <ul className="board-presence__list avatar-group" aria-label="Active collaborators">
          {users.map((entry) => (
            <li
              key={entry.user.id}
              title={`${entry.user.name} (@${entry.user.username}) · ${entry.status}`}
              aria-label={`${entry.user.name} (${entry.status})`}
            >
              <Avatar name={entry.user.name} seed={entry.user.id} size="xs" status={entry.status} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

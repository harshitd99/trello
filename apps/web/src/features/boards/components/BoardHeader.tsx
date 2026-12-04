import type { BoardPresenceUser } from '@trello/types';
import { Button } from '../../../components';
import { BoardPresenceBar, type RealtimeConnectionStatus } from '../../realtime';
import type { BoardSummary } from '../types';

export type BoardWorkspaceTab = 'overview' | 'members' | 'activity' | 'settings';

export interface BoardHeaderProps {
  board: BoardSummary;
  organizationName?: string;
  canManageSettings: boolean;
  activeTab: BoardWorkspaceTab;
  onSelectTab: (tab: BoardWorkspaceTab) => void;
  connectionStatus?: RealtimeConnectionStatus;
  onlineUsers?: readonly BoardPresenceUser[];
}

export function BoardHeader({
  board,
  organizationName,
  canManageSettings,
  activeTab,
  onSelectTab,
  connectionStatus = 'disconnected',
  onlineUsers = [],
}: BoardHeaderProps) {
  return (
    <header className="surface-card board-header" aria-label="Board header">
      <div className="board-header__top">
        <div className="board-header__identity">
          {organizationName ? (
            <span className="dashboard-hero__eyebrow">{organizationName}</span>
          ) : (
            <span className="dashboard-hero__eyebrow">Board Workspace</span>
          )}
          <div className="board-header__title-row">
            <h1 className="board-header__title">{board.name}</h1>
            <span className={`role-badge role-badge--${board.role}`}>{board.role}</span>
            {board.isArchived ? <span className="board-archived-badge">Archived</span> : null}
          </div>
          {board.description ? (
            <p className="board-header__description">{board.description}</p>
          ) : (
            <p className="board-header__description board-header__description--muted">
              No board description provided.
            </p>
          )}
          <BoardPresenceBar connectionStatus={connectionStatus} users={onlineUsers} />
        </div>

        <nav className="board-header__tabs" aria-label="Board sections">
          <Button
            size="sm"
            variant={activeTab === 'overview' ? 'primary' : 'secondary'}
            onClick={() => onSelectTab('overview')}
          >
            Board overview
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'members' ? 'primary' : 'secondary'}
            onClick={() => onSelectTab('members')}
          >
            Board members
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'activity' ? 'primary' : 'secondary'}
            onClick={() => onSelectTab('activity')}
          >
            Board activity
          </Button>
          {canManageSettings ? (
            <Button
              size="sm"
              variant={activeTab === 'settings' ? 'primary' : 'secondary'}
              onClick={() => onSelectTab('settings')}
            >
              Board settings
            </Button>
          ) : null}
        </nav>
      </div>
    </header>
  );
}

import type { BoardPresenceUser } from '@trello/types';
import { ChevronRight, UserPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Button } from '../../../components';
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
    <header className="board-header" aria-label="Board header">
      <div className="board-header__top">
        <div className="board-header__identity">
          <div className="board-header__breadcrumb">
            <Link to={`/workspaces/${board.organizationId}`}>
              {organizationName ?? 'Workspace'}
            </Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span>{board.name}</span>
          </div>

          <div className="board-header__title-row">
            <h1 className="board-header__title">{board.name}</h1>
            <Badge variant={board.role === 'admin' ? 'primary' : 'neutral'}>{board.role}</Badge>
            {board.isArchived ? <Badge variant="warning">Archived</Badge> : null}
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
            <UserPlus size={14} aria-hidden="true" />
            <span>Board members</span>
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

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Input, Spinner } from '../../../components';
import { useBoards } from '../hooks/useBoards';
import type { OrganizationRole } from '../types';
import { canCreateBoardInOrg } from '../utils/validation';
import { CreateBoardForm } from './CreateBoardForm';

export interface BoardSidebarProps {
  organizationId: string;
  organizationName?: string;
  organizationRole?: OrganizationRole;
  activeBoardId: string;
}

export function BoardSidebar({
  organizationId,
  organizationName,
  organizationRole,
  activeBoardId,
}: BoardSidebarProps) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const { boards, isLoading, isError, error, refetchBoards, createBoard, isCreating } = useBoards({
    organizationId,
    includeArchived,
    search,
    limit: 50,
  });

  const canCreate = canCreateBoardInOrg(organizationRole);

  return (
    <aside className="surface-card board-sidebar" aria-label="Board sidebar">
      <div className="board-sidebar__top">
        <Link to="/dashboard" className="board-sidebar__back">
          &larr; Back to dashboard
        </Link>
        {organizationName ? <p className="board-sidebar__org">{organizationName}</p> : null}
      </div>

      <div className="board-sidebar__header">
        <h2 className="section-heading">Boards</h2>
        {canCreate ? (
          <Button
            size="sm"
            variant={showCreateForm ? 'secondary' : 'primary'}
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? 'Close' : 'New board'}
          </Button>
        ) : null}
      </div>

      {showCreateForm && canCreate ? (
        <div className="org-sidebar__create">
          <CreateBoardForm
            organizationId={organizationId}
            isSubmitting={isCreating}
            onCreateBoard={createBoard}
            onCreated={(created) => {
              setShowCreateForm(false);
              navigate(`/boards/${created.id}`);
            }}
            onCancel={() => setShowCreateForm(false)}
          />
        </div>
      ) : null}

      <div className="board-sidebar__filters">
        <Input
          id="board-sidebar-search"
          name="sidebarSearch"
          label="Filter boards"
          placeholder="Search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="boards-panel__checkbox">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
          <span>Show archived</span>
        </label>
      </div>

      {isLoading ? (
        <div className="org-list__status" role="status" aria-live="polite">
          <Spinner size="sm" label="Loading sidebar boards" />
          <span>Loading boards...</span>
        </div>
      ) : isError ? (
        <div className="org-list__error">
          <Alert variant="error">{error?.message ?? 'Unable to load boards.'}</Alert>
          <Button variant="secondary" size="sm" onClick={() => void refetchBoards()}>
            Retry
          </Button>
        </div>
      ) : boards.length === 0 ? (
        <div className="org-empty">
          <p className="org-empty__title">No boards found</p>
        </div>
      ) : (
        <ul className="board-sidebar__list" aria-label="Workspace boards">
          {boards.map((board) => {
            const isActive = board.id === activeBoardId;
            return (
              <li key={board.id}>
                <Link
                  to={`/boards/${board.id}`}
                  aria-current={isActive ? 'page' : undefined}
                  className={`board-sidebar__item ${isActive ? 'board-sidebar__item--active' : ''}`}
                >
                  <span className="board-sidebar__item-name">{board.name}</span>
                  {board.isArchived ? <span className="board-archived-badge">Archived</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

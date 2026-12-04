import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Input, Spinner } from '../../../components';
import { useOrganizations } from '../../organizations';
import { useBoards } from '../hooks/useBoards';
import { canCreateBoardInOrg } from '../utils/validation';
import { CreateBoardForm } from './CreateBoardForm';

export function BoardDashboardSection() {
  const { selectedOrganization } = useOrganizations();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const {
    boards,
    meta,
    setPage,
    isLoading,
    isFetching,
    isError,
    error,
    refetchBoards,
    createBoard,
    isCreating,
  } = useBoards({
    organizationId: selectedOrganization?.id,
    includeArchived,
    search,
    limit: 12,
  });

  useEffect(() => {
    setShowCreateForm(false);
    setSearch('');
    setIncludeArchived(false);
  }, [selectedOrganization?.id]);

  if (!selectedOrganization) {
    return null;
  }

  const canCreate = canCreateBoardInOrg(selectedOrganization.role);

  return (
    <section className="surface-card boards-panel" aria-labelledby="boards-dashboard-heading">
      <div className="boards-panel__header">
        <div>
          <span className="dashboard-hero__eyebrow">Workspace Boards</span>
          <h2 id="boards-dashboard-heading" className="section-heading">
            Boards
          </h2>
          <p className="section-subtitle">
            Boards you can access inside {selectedOrganization.name}
          </p>
        </div>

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
        <div className="org-members__add-box">
          <CreateBoardForm
            organizationId={selectedOrganization.id}
            isSubmitting={isCreating}
            onCreateBoard={createBoard}
            onCreated={() => setShowCreateForm(false)}
            onCancel={() => setShowCreateForm(false)}
          />
        </div>
      ) : null}

      <div className="boards-panel__filters">
        <div className="boards-panel__search">
          <Input
            id="boards-dashboard-search"
            name="search"
            label="Search boards"
            placeholder="Filter boards by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <label className="boards-panel__checkbox">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
          <span>Show archived boards</span>
        </label>
      </div>

      {isLoading ? (
        <div className="org-list__status" role="status" aria-live="polite">
          <Spinner size="sm" label="Loading boards" />
          <span>Loading boards...</span>
        </div>
      ) : isError ? (
        <div className="org-list__error">
          <Alert variant="error">{error?.message ?? 'Failed to load boards.'}</Alert>
          <Button variant="secondary" size="sm" onClick={() => void refetchBoards()}>
            Try again
          </Button>
        </div>
      ) : boards.length === 0 ? (
        <div className="org-empty">
          <p className="org-empty__title">
            {search.trim().length > 0 ? 'No matching boards' : 'No boards yet'}
          </p>
          <p className="org-empty__subtitle">
            {search.trim().length > 0
              ? 'Try clearing your search or including archived boards.'
              : canCreate
                ? 'Create your first board in this organization to start organizing work.'
                : 'Boards shared with you in this organization will appear here.'}
          </p>
          {canCreate && !showCreateForm && search.trim().length === 0 ? (
            <Button size="sm" onClick={() => setShowCreateForm(true)}>
              Create first board
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <ul className="boards-grid" aria-label="Organization boards">
            {boards.map((board) => (
              <li key={board.id}>
                <Link
                  to={`/boards/${board.id}`}
                  className={`board-card ${board.isArchived ? 'board-card--archived' : ''}`}
                >
                  <div className="board-card__header">
                    <span className="board-card__name">{board.name}</span>
                    <div className="board-card__badges">
                      {board.isArchived ? (
                        <span className="board-archived-badge">Archived</span>
                      ) : null}
                      <span className={`role-badge role-badge--${board.role}`}>{board.role}</span>
                    </div>
                  </div>
                  {board.description ? (
                    <p className="board-card__description">{board.description}</p>
                  ) : (
                    <p className="board-card__description board-card__description--muted">
                      No description
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>

          {meta.totalPages > 1 ? (
            <nav className="member-pagination" aria-label="Boards pagination">
              <span className="member-pagination__summary">
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
              </span>
              <div className="member-pagination__buttons">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!meta.hasPreviousPage || isFetching}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!meta.hasNextPage || isFetching}
                  onClick={() => setPage((prev) => prev + 1)}
                >
                  Next
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </section>
  );
}

import { FolderKanban, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Pagination,
  SearchInput,
  SkeletonList,
} from '../../../components';
import { useOrganizations } from '../../organizations';
import { formatRelativeTime, getBoardAccent } from '../../../utils/boardVisuals';
import { CreateBoardForm } from '../components/CreateBoardForm';
import { useBoards } from '../hooks/useBoards';
import { canCreateBoardInOrg } from '../utils/validation';

export function BoardsDirectoryPage() {
  const { organizations, selectedOrganization } = useOrganizations();
  const [scope, setScope] = useState<'all' | 'active'>('all');
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const scopedOrganizationId =
    scope === 'active' && selectedOrganization ? selectedOrganization.id : undefined;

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
    organizationId: scopedOrganizationId,
    allowAllOrganizations: scope === 'all',
    search,
    includeArchived,
    limit: 18,
  });

  const orgNameMap = useMemo(
    () => new Map(organizations.map((org) => [org.id, org.name])),
    [organizations],
  );

  const canCreate = selectedOrganization ? canCreateBoardInOrg(selectedOrganization.role) : false;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div className="page-header__title-group">
          <h1 className="page-header__title">Boards</h1>
          <p className="page-header__subtitle">
            Browse and open Kanban boards across your accessible workspaces.
          </p>
        </div>

        <div className="page-header__actions">
          {canCreate ? (
            <Button
              size="sm"
              variant={showCreateForm ? 'secondary' : 'primary'}
              onClick={() => setShowCreateForm((prev) => !prev)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>{showCreateForm ? 'Close' : 'New board'}</span>
            </Button>
          ) : null}
        </div>
      </header>

      {showCreateForm && canCreate && selectedOrganization ? (
        <section className="surface-card" aria-label="Create new board">
          <CreateBoardForm
            organizationId={selectedOrganization.id}
            isSubmitting={isCreating}
            onCreateBoard={createBoard}
            onCreated={() => setShowCreateForm(false)}
            onCancel={() => setShowCreateForm(false)}
          />
        </section>
      ) : null}

      <section className="surface-card page-stack">
        <div className="boards-panel__filters">
          <div className="boards-panel__search">
            <SearchInput
              id="boards-directory-search"
              label="Search boards"
              hideLabel
              placeholder="Search boards by name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
            />
          </div>

          {selectedOrganization ? (
            <div className="ui-tabs ui-tabs--pills" role="group" aria-label="Board workspace scope">
              <button
                type="button"
                className={`ui-tabs__item ${scope === 'all' ? 'ui-tabs__item--active' : ''}`}
                onClick={() => setScope('all')}
              >
                All workspaces
              </button>
              <button
                type="button"
                className={`ui-tabs__item ${scope === 'active' ? 'ui-tabs__item--active' : ''}`}
                onClick={() => setScope('active')}
              >
                {selectedOrganization.name}
              </button>
            </div>
          ) : null}

          <Checkbox
            id="boards-directory-archived"
            label="Show archived"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
        </div>

        {isLoading ? (
          <SkeletonList rows={3} />
        ) : isError ? (
          <ErrorState
            title="Failed to load boards"
            message={error?.message ?? 'Unable to retrieve boards right now.'}
            onRetry={() => void refetchBoards()}
          />
        ) : boards.length === 0 ? (
          <EmptyState
            icon={<FolderKanban size={22} />}
            title={search.trim() ? 'No matching boards' : 'No boards available'}
            description={
              search.trim()
                ? 'Try adjusting your search query or workspace filter.'
                : 'Create a board in an active workspace to start tracking work.'
            }
            action={
              canCreate && !showCreateForm ? (
                <Button size="sm" onClick={() => setShowCreateForm(true)}>
                  Create board
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="board-directory-grid">
              {boards.map((board) => {
                const accent = getBoardAccent(board.id);
                const workspaceName = orgNameMap.get(board.organizationId) ?? 'Workspace';
                return (
                  <Link key={board.id} to={`/boards/${board.id}`} className="board-tile">
                    <div className="board-tile__banner" style={{ background: accent.gradient }}>
                      <span className="board-tile__org-pill">{workspaceName}</span>
                      {board.isArchived ? <Badge variant="warning">Archived</Badge> : null}
                    </div>
                    <div className="board-tile__body">
                      <div className="board-tile__header">
                        <h2 className="board-tile__title">{board.name}</h2>
                        <Badge variant="neutral">{board.role}</Badge>
                      </div>
                      <p className="board-tile__desc">
                        {board.description || 'No description provided.'}
                      </p>
                      <div className="board-tile__footer">
                        <span>Updated {formatRelativeTime(board.updatedAt)}</span>
                        <span>Open board &rarr;</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              hasPreviousPage={meta.hasPreviousPage}
              hasNextPage={meta.hasNextPage}
              isFetching={isFetching}
              ariaLabel="Boards directory pagination"
              onPageChange={setPage}
            />
          </>
        )}
      </section>
    </div>
  );
}

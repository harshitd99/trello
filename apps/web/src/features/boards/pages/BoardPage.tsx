import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, FullPageLoader } from '../../../components';
import { ActivityFeed } from '../../activity';
import { BoardListsCanvas } from '../../lists';
import { useOrganizations } from '../../organizations';
import { useBoardRealtime } from '../../realtime';
import { BoardHeader, type BoardWorkspaceTab } from '../components/BoardHeader';
import { BoardMembersPanel } from '../components/BoardMembersPanel';
import { BoardSettingsPanel } from '../components/BoardSettingsPanel';
import { BoardSidebar } from '../components/BoardSidebar';
import { useBoard } from '../hooks/useBoard';
import { canUpdateBoard } from '../utils/validation';

export function BoardPage() {
  const { boardId } = useParams<{ boardId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { organizations, selectOrganization } = useOrganizations();
  const [activeTab, setActiveTab] = useState<BoardWorkspaceTab>('overview');
  const deepLinkedCardId = searchParams.get('cardId');

  const {
    board,
    isLoading,
    isError,
    error,
    refetchBoard,
    updateBoard,
    deleteBoard,
    isUpdating,
    isDeleting,
  } = useBoard(boardId);

  const parentOrg = useMemo(
    () => (board ? organizations.find((org) => org.id === board.organizationId) : undefined),
    [board, organizations],
  );

  const { connectionStatus, onlineUsers } = useBoardRealtime(board?.id, board?.organizationId);

  useEffect(() => {
    setActiveTab('overview');
  }, [boardId]);

  useEffect(() => {
    if (parentOrg) {
      selectOrganization(parentOrg.id);
    }
  }, [parentOrg, selectOrganization]);

  const canManageSettings = board
    ? canUpdateBoard({ organizationRole: parentOrg?.role, boardRole: board.role })
    : false;

  useEffect(() => {
    if (activeTab === 'settings' && !canManageSettings) {
      setActiveTab('overview');
    }
  }, [activeTab, canManageSettings]);

  const handleClearDeepLinkCard = () => {
    if (searchParams.has('cardId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('cardId');
      setSearchParams(next, { replace: true });
    }
  };

  if (isLoading) {
    return <FullPageLoader label="Loading board..." />;
  }

  if (isError || !board) {
    return (
      <section className="surface-card board-error-state" aria-labelledby="board-error-heading">
        <h1 id="board-error-heading" className="section-heading">
          Board unavailable
        </h1>
        <Alert variant="error">
          {error?.message ?? 'You do not have access to this board or it no longer exists.'}
        </Alert>
        <div className="org-form__actions">
          <Button variant="secondary" size="sm" onClick={() => void refetchBoard()}>
            Try again
          </Button>
          <Link to="/dashboard" className="btn btn--primary btn--sm">
            Back to dashboard
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="board-layout">
      <BoardSidebar
        organizationId={board.organizationId}
        organizationName={parentOrg?.name}
        organizationRole={parentOrg?.role}
        activeBoardId={board.id}
      />

      <div className="board-layout__main">
        <BoardHeader
          board={board}
          organizationName={parentOrg?.name}
          canManageSettings={canManageSettings}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          connectionStatus={connectionStatus}
          onlineUsers={onlineUsers}
        />

        {activeTab === 'overview' ? (
          <BoardListsCanvas
            boardId={board.id}
            organizationId={board.organizationId}
            boardRole={board.role}
            organizationRole={parentOrg?.role}
            initialCardId={deepLinkedCardId}
            onClearInitialCardId={handleClearDeepLinkCard}
          />
        ) : null}

        {activeTab === 'members' ? (
          <BoardMembersPanel board={board} organizationRole={parentOrg?.role} />
        ) : null}

        {activeTab === 'activity' ? (
          <ActivityFeed scope="board" targetId={board.id} title="Board activity" />
        ) : null}

        {activeTab === 'settings' && canManageSettings ? (
          <BoardSettingsPanel
            board={board}
            organizationRole={parentOrg?.role}
            isUpdating={isUpdating}
            isDeleting={isDeleting}
            onUpdateBoard={updateBoard}
            onDeleteBoard={deleteBoard}
            onDeleted={() => navigate('/dashboard', { replace: true })}
          />
        ) : null}
      </div>
    </div>
  );
}

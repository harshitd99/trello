import { useQuery } from '@tanstack/react-query';
import { Building2, FolderKanban, KanbanSquare, Search, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  SearchInput,
  SkeletonList,
  Tabs,
  type TabItem,
} from '../../components';
import { listBoardsRequest, useBoards } from '../../features/boards';
import { listBoardCardsRequest } from '../../features/cards';
import { useOrganizationMembers } from '../../features/members';
import { listOrganizationsRequest, useOrganizations } from '../../features/organizations';
import { getBoardAccent } from '../../utils/boardVisuals';

type SearchCategory = 'all' | 'workspaces' | 'boards' | 'cards' | 'members';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<SearchCategory>('all');
  const { organizations, selectedOrganization } = useOrganizations();

  useEffect(() => {
    const paramQ = searchParams.get('q') ?? '';
    setQuery(paramQ);
  }, [searchParams]);

  const trimmed = query.trim();

  const { boards: availableBoards } = useBoards({ allowAllOrganizations: true, limit: 50 });
  const [selectedCardBoardId, setSelectedCardBoardId] = useState('');

  useEffect(() => {
    if (!selectedCardBoardId && availableBoards.length > 0) {
      setSelectedCardBoardId(availableBoards[0]!.id);
    }
  }, [availableBoards, selectedCardBoardId]);

  const orgsSearchQuery = useQuery({
    queryKey: ['search', 'organizations', trimmed],
    queryFn: () => listOrganizationsRequest({ search: trimmed, page: 1, limit: 20 }),
    enabled: trimmed.length > 0,
  });

  const boardsSearchQuery = useQuery({
    queryKey: ['search', 'boards', trimmed],
    queryFn: () => listBoardsRequest({ search: trimmed, page: 1, limit: 20 }),
    enabled: trimmed.length > 0,
  });

  const cardsSearchQuery = useQuery({
    queryKey: ['search', 'cards', selectedCardBoardId, trimmed],
    queryFn: () =>
      listBoardCardsRequest(selectedCardBoardId, { search: trimmed, page: 1, limit: 30 }),
    enabled: trimmed.length > 0 && Boolean(selectedCardBoardId),
  });

  const { members: workspaceMembers } = useOrganizationMembers({
    organizationId: selectedOrganization?.id,
    limit: 100,
  });

  const matchedMembers = useMemo(() => {
    if (!trimmed) {
      return [];
    }
    const lower = trimmed.toLowerCase();
    return workspaceMembers.filter(
      (m) =>
        m.user.name.toLowerCase().includes(lower) ||
        m.user.email.toLowerCase().includes(lower) ||
        m.user.username.toLowerCase().includes(lower),
    );
  }, [trimmed, workspaceMembers]);

  const orgResults = orgsSearchQuery.data?.items ?? [];
  const boardResults = boardsSearchQuery.data?.items ?? [];
  const cardResults = cardsSearchQuery.data?.items ?? [];

  const orgNameMap = useMemo(
    () => new Map(organizations.map((org) => [org.id, org.name])),
    [organizations],
  );
  const boardMap = useMemo(
    () => new Map(availableBoards.map((board) => [board.id, board])),
    [availableBoards],
  );

  const totalMatches =
    orgResults.length + boardResults.length + cardResults.length + matchedMembers.length;

  const isLoading =
    trimmed.length > 0 &&
    (orgsSearchQuery.isLoading || boardsSearchQuery.isLoading || cardsSearchQuery.isLoading);

  const firstError =
    orgsSearchQuery.error ?? boardsSearchQuery.error ?? cardsSearchQuery.error ?? null;

  const tabs: TabItem<SearchCategory>[] = [
    { id: 'all', label: 'All', count: totalMatches },
    { id: 'workspaces', label: 'Workspaces', count: orgResults.length },
    { id: 'boards', label: 'Boards', count: boardResults.length },
    { id: 'cards', label: 'Cards', count: cardResults.length },
    { id: 'members', label: 'Members', count: matchedMembers.length },
  ];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div className="page-header__title-group">
          <h1 className="page-header__title">Search</h1>
          <p className="page-header__subtitle">
            Search across workspaces, boards, cards in a selected board, and active workspace
            members.
          </p>
        </div>
      </header>

      <section className="surface-card page-stack" aria-label="Global search">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ flex: '1 1 18rem' }}>
            <SearchInput
              id="global-search-input"
              label="Search query"
              hideLabel
              placeholder="Search workspaces, boards, cards, or members..."
              value={query}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                setSearchParams(next.trim() ? { q: next } : {}, { replace: true });
              }}
              onClear={() => {
                setQuery('');
                setSearchParams({}, { replace: true });
              }}
            />
          </div>

          {availableBoards.length > 0 ? (
            <select
              aria-label="Board scope for card search"
              className="board-filter-bar__select"
              value={selectedCardBoardId}
              onChange={(e) => setSelectedCardBoardId(e.target.value)}
            >
              {availableBoards.map((board) => (
                <option key={board.id} value={board.id}>
                  Cards in: {board.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <Alert variant="info">
          Organizations and Boards are searched across all your workspaces via API. Card search runs
          against the selected board above, and Member filtering searches loaded members of your
          active workspace.
        </Alert>

        <Tabs
          items={tabs}
          activeTab={category}
          onChange={setCategory}
          ariaLabel="Search categories"
        />

        {!trimmed ? (
          <EmptyState
            icon={<Search size={22} />}
            title="Start typing to search"
            description="Enter at least 1 character to search workspaces, boards, cards, and workspace members."
          />
        ) : isLoading ? (
          <SkeletonList rows={3} />
        ) : firstError ? (
          <ErrorState
            title="Search failed"
            message={firstError.message}
            onRetry={() => {
              void orgsSearchQuery.refetch();
              void boardsSearchQuery.refetch();
              void cardsSearchQuery.refetch();
            }}
          />
        ) : totalMatches === 0 ? (
          <EmptyState
            icon={<Search size={22} />}
            title={`No results for "${trimmed}"`}
            description="Try a different keyword or switch the board selected for card search."
          />
        ) : (
          <div className="page-stack">
            {(category === 'all' || category === 'workspaces') && orgResults.length > 0 ? (
              <div className="page-stack" style={{ gap: '0.5rem' }}>
                <h2 className="activity-timeline-group__label">Workspaces ({orgResults.length})</h2>
                <div className="search-results-list">
                  {orgResults.map((org) => (
                    <Link key={org.id} to={`/workspaces/${org.id}`} className="search-result-row">
                      <div className="search-result-row__left">
                        <Avatar name={org.name} seed={org.id} size="sm" shape="rounded" />
                        <div>
                          <p className="search-result-row__title">{org.name}</p>
                          <p className="search-result-row__meta">
                            /{org.slug} &middot; Workspace ({org.role})
                          </p>
                        </div>
                      </div>
                      <Badge variant="neutral">
                        <Building2 size={12} aria-hidden="true" />
                        <span>Workspace</span>
                      </Badge>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            {(category === 'all' || category === 'boards') && boardResults.length > 0 ? (
              <div className="page-stack" style={{ gap: '0.5rem' }}>
                <h2 className="activity-timeline-group__label">Boards ({boardResults.length})</h2>
                <div className="search-results-list">
                  {boardResults.map((board) => {
                    const accent = getBoardAccent(board.id);
                    const wsName = orgNameMap.get(board.organizationId) ?? 'Workspace';
                    return (
                      <Link key={board.id} to={`/boards/${board.id}`} className="search-result-row">
                        <div className="search-result-row__left">
                          <span
                            className="recent-board-row__swatch"
                            style={{ background: accent.gradient, width: '2rem', height: '2rem' }}
                            aria-hidden="true"
                          />
                          <div>
                            <p className="search-result-row__title">{board.name}</p>
                            <p className="search-result-row__meta">
                              In {wsName} &middot; Board ({board.role})
                            </p>
                          </div>
                        </div>
                        <Badge variant="primary">
                          <FolderKanban size={12} aria-hidden="true" />
                          <span>Board</span>
                        </Badge>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {(category === 'all' || category === 'cards') && cardResults.length > 0 ? (
              <div className="page-stack" style={{ gap: '0.5rem' }}>
                <h2 className="activity-timeline-group__label">
                  Cards in {boardMap.get(selectedCardBoardId)?.name ?? 'Selected board'} (
                  {cardResults.length})
                </h2>
                <div className="search-results-list">
                  {cardResults.map((card) => (
                    <Link
                      key={card.id}
                      to={`/boards/${card.boardId}?cardId=${encodeURIComponent(card.id)}`}
                      className="search-result-row"
                    >
                      <div className="search-result-row__left">
                        <KanbanSquare size={18} aria-hidden="true" />
                        <div>
                          <p className="search-result-row__title">{card.title}</p>
                          <p className="search-result-row__meta">
                            In {boardMap.get(card.boardId)?.name ?? 'Board'} &middot; Card
                          </p>
                        </div>
                      </div>
                      <Badge variant="info">Card</Badge>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            {(category === 'all' || category === 'members') && matchedMembers.length > 0 ? (
              <div className="page-stack" style={{ gap: '0.5rem' }}>
                <h2 className="activity-timeline-group__label">
                  Workspace Members ({matchedMembers.length})
                </h2>
                <div className="search-results-list">
                  {matchedMembers.map((member) => (
                    <Link key={member.id} to="/members" className="search-result-row">
                      <div className="search-result-row__left">
                        <Avatar name={member.user.name} seed={member.userId} size="sm" />
                        <div>
                          <p className="search-result-row__title">{member.user.name}</p>
                          <p className="search-result-row__meta">
                            @{member.user.username} &middot; {member.user.email}
                          </p>
                        </div>
                      </div>
                      <Badge variant="neutral">
                        <Users size={12} aria-hidden="true" />
                        <span>{member.role}</span>
                      </Badge>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

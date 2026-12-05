import { Activity as ActivityIcon, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, Button, EmptyState, ErrorState, SkeletonList } from '../../../components';
import { formatTimeOfDay, getDateBucket, type DateBucket } from '../../../utils/boardVisuals';
import { useBoards } from '../../boards';
import { useOrganizations } from '../../organizations';
import { useActivityFeed } from '../hooks/useActivityFeed';

const BUCKETS: readonly DateBucket[] = ['Today', 'Yesterday', 'Earlier'];

function formatActivityType(type: string): string {
  return type.replace('.', ' · ').replace(/_/g, ' ');
}

export function ActivityPage() {
  const { selectedOrganization } = useOrganizations();
  const [selectedBoardId, setSelectedBoardId] = useState<string>('');

  const { boards } = useBoards({
    organizationId: selectedOrganization?.id,
    limit: 50,
  });

  const scope = selectedBoardId ? 'board' : 'organization';
  const targetId = selectedBoardId || selectedOrganization?.id;

  const { activities, isLoading, isError, error, hasMore, loadMore, refetch } = useActivityFeed(
    scope,
    targetId,
    40,
  );

  const grouped = useMemo(() => {
    const map = new Map<DateBucket, typeof activities>();
    for (const bucket of BUCKETS) {
      map.set(bucket, []);
    }
    for (const item of activities) {
      const bucket = getDateBucket(item.createdAt);
      map.get(bucket)!.push(item);
    }
    return map;
  }, [activities]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div className="page-header__title-group">
          <h1 className="page-header__title">Activity</h1>
          <p className="page-header__subtitle">
            {selectedOrganization
              ? `Audit timeline for ${selectedOrganization.name}`
              : 'Select a workspace to inspect team activity.'}
          </p>
        </div>

        <div className="page-header__actions">
          {boards.length > 0 ? (
            <select
              aria-label="Filter activity by board"
              className="board-filter-bar__select"
              value={selectedBoardId}
              onChange={(e) => setSelectedBoardId(e.target.value)}
            >
              <option value="">All workspace boards</option>
              {boards.map((board) => (
                <option key={board.id} value={board.id}>
                  {board.name}
                </option>
              ))}
            </select>
          ) : null}

          <Button size="sm" variant="secondary" onClick={() => void refetch()}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </header>

      <section className="surface-card" aria-label="Activity timeline">
        {!selectedOrganization ? (
          <EmptyState
            icon={<ActivityIcon size={22} />}
            title="No workspace selected"
            description="Choose or create a workspace to view its activity timeline."
          />
        ) : isLoading ? (
          <SkeletonList rows={4} />
        ) : isError ? (
          <ErrorState
            title="Failed to load activity"
            message={error?.message ?? 'Could not fetch activity events.'}
            onRetry={() => void refetch()}
          />
        ) : activities.length === 0 ? (
          <EmptyState
            icon={<ActivityIcon size={22} />}
            title="No activity recorded yet"
            description="Actions across boards, lists, cards, comments, and members will appear here."
          />
        ) : (
          <div className="activity-timeline-groups">
            {BUCKETS.map((bucket) => {
              const items = grouped.get(bucket) ?? [];
              if (items.length === 0) {
                return null;
              }
              return (
                <div key={bucket}>
                  <h2 className="activity-timeline-group__label">{bucket}</h2>
                  <ul className="activity-timeline">
                    {items.map((entry) => {
                      const targetHref = entry.boardId
                        ? entry.cardId
                          ? `/boards/${entry.boardId}?cardId=${encodeURIComponent(entry.cardId)}`
                          : `/boards/${entry.boardId}`
                        : null;

                      return (
                        <li key={entry.id} className="activity-timeline__item">
                          <div className="activity-timeline__left">
                            <Avatar name={entry.actor.name} seed={entry.actor.id} size="sm" />
                            <div>
                              <p className="activity-timeline__text">
                                <strong>{entry.actor.name}</strong> {entry.summary}
                              </p>
                              <p className="activity-timeline__meta">
                                @{entry.actor.username} &middot; {formatTimeOfDay(entry.createdAt)}
                              </p>
                            </div>
                          </div>

                          <div className="comment-item__actions">
                            <Badge variant="neutral">{formatActivityType(entry.type)}</Badge>
                            {targetHref ? (
                              <Link to={targetHref} className="btn btn--ghost btn--sm">
                                Open
                              </Link>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}

            {hasMore ? (
              <div className="org-form__actions">
                <Button variant="secondary" size="sm" onClick={loadMore}>
                  Load more
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

import type { Card } from '../types';

export interface CardItemProps {
  card: Card;
  onOpen: (card: Card) => void;
}

function formatDueDate(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const datePart = iso.slice(0, 10);
  return datePart || null;
}

export function CardItem({ card, onOpen }: CardItemProps) {
  const formattedDue = formatDueDate(card.dueDate);
  const assigneeCount = card.assigneeIds.length;

  return (
    <button
      type="button"
      className={`card-item ${card.isArchived ? 'card-item--archived' : ''}`}
      onClick={() => onOpen(card)}
      aria-label={`Open card ${card.title}`}
    >
      <div className="card-item__header">
        <span className="card-item__title">{card.title}</span>
        {card.isArchived ? <span className="board-archived-badge">Archived</span> : null}
      </div>

      {card.description || formattedDue || assigneeCount > 0 ? (
        <div className="card-item__meta">
          {card.description ? (
            <span className="card-item__badge" title="Has description">
              Details
            </span>
          ) : null}
          {formattedDue ? <span className="card-item__badge">Due {formattedDue}</span> : null}
          {assigneeCount > 0 ? (
            <span className="card-item__badge">
              {assigneeCount === 1 ? '1 assignee' : `${assigneeCount} assignees`}
            </span>
          ) : null}
        </div>
      ) : null}
    </button>
  );
}

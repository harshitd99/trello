import type { DragEvent } from 'react';
import type { Label } from '@trello/types';
import type { Card } from '../types';

export interface CardItemProps {
  card: Card;
  labelMap?: ReadonlyMap<string, Label>;
  canDrag?: boolean;
  onOpen: (card: Card) => void;
  onDragStartCard?: (cardId: string) => void;
  onDragEndCard?: () => void;
  onDropOnCard?: (targetCard: Card) => void;
}

function formatDueDate(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const datePart = iso.slice(0, 10);
  return datePart || null;
}

export function CardItem({
  card,
  labelMap,
  canDrag = false,
  onOpen,
  onDragStartCard,
  onDragEndCard,
  onDropOnCard,
}: CardItemProps) {
  const formattedDue = formatDueDate(card.dueDate);
  const assigneeCount = card.assigneeIds.length;
  const resolvedLabels = labelMap
    ? card.labelIds
        .map((id) => labelMap.get(id))
        .filter((label): label is Label => label !== undefined)
    : [];

  const handleDragStart = (event: DragEvent<HTMLButtonElement>) => {
    if (!canDrag) {
      return;
    }
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/card-id', card.id);
    }
    onDragStartCard?.(card.id);
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    if (!canDrag || !onDropOnCard) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    if (!canDrag || !onDropOnCard) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onDropOnCard(card);
  };

  return (
    <button
      type="button"
      className={`card-item ${card.isArchived ? 'card-item--archived' : ''}`}
      draggable={canDrag}
      onDragStart={handleDragStart}
      onDragEnd={() => onDragEndCard?.()}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onClick={() => onOpen(card)}
      aria-label={`Open card ${card.title}`}
    >
      {resolvedLabels.length > 0 ? (
        <div className="card-item__labels">
          {resolvedLabels.map((label) => (
            <span
              key={label.id}
              className="card-item__label-chip"
              style={{ backgroundColor: label.color }}
              title={label.name}
            >
              {label.name}
            </span>
          ))}
        </div>
      ) : null}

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

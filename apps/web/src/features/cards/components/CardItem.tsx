import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Label, UserSummary } from '@trello/types';
import { AlignLeft, Calendar, GripVertical } from 'lucide-react';
import type { DragEvent } from 'react';
import { AvatarGroup } from '../../../components';
import type { Card } from '../types';

export interface CardItemProps {
  card: Card;
  labelMap?: ReadonlyMap<string, Label>;
  memberMap?: ReadonlyMap<string, UserSummary>;
  canDrag?: boolean;
  onOpen: (card: Card) => void;
  onDragStartCard?: (cardId: string) => void;
  onDragEndCard?: () => void;
  onDropOnCard?: (targetCard: Card) => void;
}

function formatDueDate(
  iso: string | null,
): { text: string; state: 'normal' | 'soon' | 'overdue' } | null {
  if (!iso) {
    return null;
  }
  const datePart = iso.slice(0, 10);
  if (!datePart) {
    return null;
  }
  const dueMs = Date.parse(`${datePart}T23:59:59`);
  if (Number.isNaN(dueMs)) {
    return { text: datePart, state: 'normal' };
  }
  const diffDays = (dueMs - Date.now()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) {
    return { text: datePart, state: 'overdue' };
  }
  if (diffDays <= 2) {
    return { text: datePart, state: 'soon' };
  }
  return { text: datePart, state: 'normal' };
}

export function CardItem({
  card,
  labelMap,
  memberMap,
  canDrag = false,
  onOpen,
  onDragStartCard,
  onDragEndCard,
  onDropOnCard,
}: CardItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: !canDrag,
    data: { type: 'card', card },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : undefined,
  };

  const dueInfo = formatDueDate(card.dueDate);
  const resolvedLabels = labelMap
    ? card.labelIds
        .map((id) => labelMap.get(id))
        .filter((label): label is Label => label !== undefined)
    : [];

  const resolvedAssignees = memberMap
    ? card.assigneeIds
        .map((id) => memberMap.get(id))
        .filter((member): member is UserSummary => member !== undefined)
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
    <div ref={setNodeRef} style={style} className="card-row-wrapper">
      {canDrag ? (
        <button
          type="button"
          className="card-drag-handle"
          aria-label={`Reorder or move card ${card.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={13} aria-hidden="true" />
        </button>
      ) : null}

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

        {card.description || dueInfo || card.assigneeIds.length > 0 ? (
          <div className="card-item__footer">
            <div className="card-item__indicators">
              {card.description ? (
                <span
                  className="card-item__desc-dot"
                  title="Has description"
                  aria-label="Has description"
                >
                  <AlignLeft size={13} aria-hidden="true" />
                </span>
              ) : null}
              {dueInfo ? (
                <span className={`card-item__due card-item__due--${dueInfo.state}`}>
                  <Calendar size={11} aria-hidden="true" />
                  <span>{dueInfo.text}</span>
                </span>
              ) : null}
            </div>

            {resolvedAssignees.length > 0 ? (
              <AvatarGroup
                items={resolvedAssignees.map((user) => ({ id: user.id, name: user.name }))}
                max={3}
                size="xs"
              />
            ) : card.assigneeIds.length > 0 ? (
              <span className="card-item__badge">
                {card.assigneeIds.length === 1
                  ? '1 assignee'
                  : `${card.assigneeIds.length} assignees`}
              </span>
            ) : null}
          </div>
        ) : null}
      </button>
    </div>
  );
}

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

export interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
  isFetching?: boolean;
  ariaLabel?: string;
  onPageChange: (nextPage: number) => void;
}

export function Pagination({
  page,
  totalPages,
  total,
  hasPreviousPage,
  hasNextPage,
  isFetching = false,
  ariaLabel = 'Pagination',
  onPageChange,
}: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav className="member-pagination" aria-label={ariaLabel}>
      <span className="member-pagination__summary">
        Page {page} of {totalPages} ({total} total)
      </span>
      <div className="member-pagination__buttons">
        <Button
          size="sm"
          variant="secondary"
          disabled={!hasPreviousPage || isFetching}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span>Previous</span>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!hasNextPage || isFetching}
          onClick={() => onPageChange(page + 1)}
        >
          <span>Next</span>
          <ChevronRight size={14} aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

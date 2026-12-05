export interface SkeletonProps {
  width?: string;
  height?: string;
  circle?: boolean;
  className?: string;
}

export function Skeleton({
  width = '100%',
  height = '1rem',
  circle = false,
  className,
}: SkeletonProps) {
  return (
    <span
      className={`skeleton ${circle ? 'skeleton--circle' : ''} ${className ?? ''}`}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="surface-card skeleton-card" aria-hidden="true">
      <div className="skeleton-card__row">
        <Skeleton width="2.25rem" height="2.25rem" />
        <div className="skeleton-card__col">
          <Skeleton width="55%" height="0.95rem" />
          <Skeleton width="35%" height="0.75rem" />
        </div>
      </div>
      <Skeleton width="85%" height="0.8rem" />
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton-list" role="status" aria-label="Loading content">
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

import { getAvatarTone, getInitials } from '../utils/boardVisuals';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

export interface AvatarProps {
  name: string;
  seed?: string;
  size?: AvatarSize;
  shape?: 'circle' | 'rounded';
  status?: 'online' | 'away';
  className?: string;
}

export function Avatar({
  name,
  seed,
  size = 'md',
  shape = 'circle',
  status,
  className,
}: AvatarProps) {
  const tone = getAvatarTone(seed ?? name);
  const initials = getInitials(name);

  return (
    <span
      className={`avatar avatar--${size} avatar--${shape} avatar--${tone} ${className ?? ''}`}
      title={name}
      aria-label={name}
    >
      <span aria-hidden="true">{initials}</span>
      {status ? (
        <span
          className={`avatar__status avatar__status--${status}`}
          aria-label={status === 'online' ? 'Online' : 'Away'}
        />
      ) : null}
    </span>
  );
}

export interface AvatarGroupItem {
  id: string;
  name: string;
  status?: 'online' | 'away';
}

export interface AvatarGroupProps {
  items: readonly AvatarGroupItem[];
  max?: number;
  size?: AvatarSize;
}

export function AvatarGroup({ items, max = 4, size = 'sm' }: AvatarGroupProps) {
  const visible = items.slice(0, max);
  const overflow = items.length - visible.length;

  return (
    <div className="avatar-group">
      {visible.map((item) => (
        <Avatar key={item.id} name={item.name} seed={item.id} size={size} status={item.status} />
      ))}
      {overflow > 0 ? (
        <span
          className={`avatar avatar--${size} avatar--circle avatar--overflow`}
          title={`${overflow} more`}
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}

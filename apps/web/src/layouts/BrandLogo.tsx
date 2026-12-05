export interface BrandLogoProps {
  compact?: boolean;
  tone?: 'default' | 'inverse';
}

export function BrandLogo({ compact = false, tone = 'default' }: BrandLogoProps) {
  return (
    <span className={`brand-logo brand-logo--${tone}`}>
      <span className="brand-logo__mark" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" fillOpacity="0.18" />
          <rect x="5.5" y="5.5" width="5.5" height="12.5" rx="1.5" fill="currentColor" />
          <rect x="13" y="5.5" width="5.5" height="8.5" rx="1.5" fill="currentColor" />
        </svg>
      </span>
      {!compact ? <span className="brand-logo__text">Trello</span> : null}
    </span>
  );
}

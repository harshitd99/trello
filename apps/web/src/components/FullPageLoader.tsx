import { Spinner } from './Spinner';

export interface FullPageLoaderProps {
  label?: string;
}

export function FullPageLoader({ label = 'Loading...' }: FullPageLoaderProps) {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <Spinner size="lg" label={label} />
      <span>{label}</span>
    </div>
  );
}

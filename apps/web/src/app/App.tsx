import { ErrorBoundary, ToastProvider } from '../components';
import { AuthProvider } from './providers/AuthProvider';
import { QueryProvider } from './providers/QueryProvider';
import { AppRouter } from './router/AppRouter';

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <QueryProvider>
          <AuthProvider>
            <AppRouter />
          </AuthProvider>
        </QueryProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

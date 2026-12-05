import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FullPageLoader } from '../../components';
import { LoginPage } from '../../features/auth/pages/LoginPage';
import { SignupPage } from '../../features/auth/pages/SignupPage';
import { BoardPage } from '../../features/boards/pages/BoardPage';
import { AppLayout } from '../../layouts/AppLayout';
import { DashboardPage } from '../pages/DashboardPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { ProtectedRoute } from './ProtectedRoute';
import { PublicRoute } from './PublicRoute';

const WorkspacePage = lazy(() =>
  import('../../features/organizations/pages/WorkspacePage').then((m) => ({
    default: m.WorkspacePage,
  })),
);
const BoardsDirectoryPage = lazy(() =>
  import('../../features/boards/pages/BoardsDirectoryPage').then((m) => ({
    default: m.BoardsDirectoryPage,
  })),
);
const MembersPage = lazy(() =>
  import('../../features/members/pages/MembersPage').then((m) => ({ default: m.MembersPage })),
);
const NotificationsPage = lazy(() =>
  import('../../features/notifications/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const ActivityPage = lazy(() =>
  import('../../features/activity/pages/ActivityPage').then((m) => ({ default: m.ActivityPage })),
);
const SearchPage = lazy(() =>
  import('../pages/SearchPage').then((m) => ({ default: m.SearchPage })),
);
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

export function AppRoutes() {
  return (
    <Suspense fallback={<FullPageLoader label="Loading page..." />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        <Route element={<PublicRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/workspaces/:workspaceId" element={<WorkspacePage />} />
            <Route path="/boards" element={<BoardsDirectoryPage />} />
            <Route path="/boards/:boardId" element={<BoardPage />} />
            <Route path="/members" element={<MembersPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

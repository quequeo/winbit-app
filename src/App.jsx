import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './components/features/auth/AuthProvider';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { Spinner } from './components/ui/Spinner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/ToastProvider';
import { RequestNotificationsProvider } from './components/features/requests/RequestNotificationsProvider';
import { InstallAppBanner } from './components/features/install/InstallAppBanner';
import { OperatingPublishRefresh } from './components/features/dashboard/OperatingPublishRefresh';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const WalletsPage = lazy(() =>
  import('./pages/WalletsPage').then((m) => ({ default: m.WalletsPage })),
);
const RequestsPage = lazy(() =>
  import('./pages/RequestsPage').then((m) => ({ default: m.RequestsPage })),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const OperatingPage = lazy(() =>
  import('./pages/OperatingPage').then((m) => ({ default: m.OperatingPage })),
);
const ChangePasswordPage = lazy(() =>
  import('./pages/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
);

const PageFallback = () => (
  <div className="flex justify-center items-center py-20">
    <Spinner size="lg" />
  </div>
);

export const App = () => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <RequestNotificationsProvider>
            <div className="min-h-screen flex flex-col bg-[#0D0F0E] text-text-primary">
              <Suspense fallback={<PageFallback />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route
                    path="/*"
                    element={
                      <ProtectedRoute>
                        <OperatingPublishRefresh />
                        <Header />
                        <main className="app-main flex-1 container mx-auto px-4 py-4 md:px-8 md:py-8">
                          <Suspense fallback={<PageFallback />}>
                            <Routes>
                              <Route path="/dashboard" element={<DashboardPage />} />
                              <Route path="/wallets" element={<WalletsPage />} />
                              <Route path="/requests" element={<RequestsPage />} />
                              <Route path="/history" element={<HistoryPage />} />
                              <Route path="/operational" element={<OperatingPage />} />
                              <Route path="/change-password" element={<ChangePasswordPage />} />
                              <Route path="/" element={<Navigate to="/dashboard" replace />} />
                              <Route path="*" element={<Navigate to="/dashboard" replace />} />
                            </Routes>
                          </Suspense>
                        </main>
                        <Footer />
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </Suspense>
            </div>
          </RequestNotificationsProvider>
          <InstallAppBanner />
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
};

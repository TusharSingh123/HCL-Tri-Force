import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, defaultRouteForRole, useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { RoleRoute } from './components/RoleRoute';
import { AdminPoliciesPage } from './pages/AdminPoliciesPage';
import { AdminPolicyDetailPage } from './pages/AdminPolicyDetailPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminWorkflowReviewPage } from './pages/AdminWorkflowReviewPage';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ManagerApplicationDetailPage } from './pages/ManagerApplicationDetailPage';
import { ManagerCasesPage } from './pages/ManagerCasesPage';
import { ManagerSummariesPage } from './pages/ManagerSummariesPage';
import { NewApplicationPage } from './pages/NewApplicationPage';
import { RegisterPage } from './pages/RegisterPage';
import { TrackingDashboardPage } from './pages/TrackingDashboardPage';

const HomeRedirect: React.FC = () => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={defaultRouteForRole(user.role)} replace />;
};

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Customer routes */}
      <Route
        path="/dashboard"
        element={
          <RoleRoute allowedRoles={['customer']}>
            <AppShell>
              <CustomerDashboardPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/applications/new"
        element={
          <RoleRoute allowedRoles={['customer']}>
            <AppShell>
              <NewApplicationPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/applications/:id"
        element={
          <RoleRoute allowedRoles={['customer']}>
            <AppShell>
              <TrackingDashboardPage />
            </AppShell>
          </RoleRoute>
        }
      />

      {/* Manager (+ Admin) routes */}
      <Route
        path="/manager"
        element={
          <RoleRoute allowedRoles={['manager', 'admin']}>
            <AppShell>
              <ManagerCasesPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/manager/applications/:id"
        element={
          <RoleRoute allowedRoles={['manager', 'admin']}>
            <AppShell>
              <ManagerApplicationDetailPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/manager/summaries"
        element={
          <RoleRoute allowedRoles={['manager', 'admin']}>
            <AppShell>
              <ManagerSummariesPage />
            </AppShell>
          </RoleRoute>
        }
      />

      {/* Admin routes */}
      <Route
        path="/admin/policies"
        element={
          <RoleRoute allowedRoles={['admin']}>
            <AppShell>
              <AdminPoliciesPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/admin/policies/:id"
        element={
          <RoleRoute allowedRoles={['admin']}>
            <AppShell>
              <AdminPolicyDetailPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/admin/workflows/:id"
        element={
          <RoleRoute allowedRoles={['admin']}>
            <AppShell>
              <AdminWorkflowReviewPage />
            </AppShell>
          </RoleRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <RoleRoute allowedRoles={['admin']}>
            <AppShell>
              <AdminUsersPage />
            </AppShell>
          </RoleRoute>
        }
      />

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
};

export const App: React.FC<{ queryClient?: QueryClient }> = ({ queryClient }) => {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: {
        queries: {
          retry: 1,
          staleTime: 10000,
        },
      },
    });

  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;

import React from 'react';
import { BrowserRouter, useRoutes } from 'react-router-dom';
import { AuthProvider } from './modules/user/context/AuthContext';
import { userRoutes } from './modules/user/routes/userRoutes';
import { AdminAuthProvider } from './modules/admin/context/AdminAuthContext';
import { ToastProvider } from './modules/admin/context/ToastContext';
import { adminRoutes } from './modules/admin/routes/adminRoutes';
import { WalkInFormPage } from './modules/walkin/WalkInFormPage';
import { ScrollToTop } from './modules/user/components/ScrollToTop';
import { ThemeManager } from './components/ThemeManager';

function AppRoutes() {
  const routes = useRoutes([
    { path: '/walk-in', element: <WalkInFormPage /> },
    ...adminRoutes,
    ...userRoutes,
  ]);
  return routes;
}

export default function App() {
  return (
    <AuthProvider>
      <AdminAuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <ScrollToTop />
            <ThemeManager />
            <AppRoutes />
          </BrowserRouter>
        </ToastProvider>
      </AdminAuthProvider>
    </AuthProvider>
  );
}


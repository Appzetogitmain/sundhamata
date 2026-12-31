import React from 'react';
import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserLayout } from '../layouts/UserLayout';
import { LoginPage } from '../pages/LoginPage';
import { HomePage } from '../pages/HomePage';
import { PurchaseHistoryPage } from '../pages/PurchaseHistoryPage';
import { PurchaseDetailPage } from '../pages/PurchaseDetailPage';
import { ProfilePage } from '../pages/ProfilePage';
import { EditProfilePage } from '../pages/EditProfilePage';
import { CouponsPage } from '../pages/CouponsPage';
import { LoyaltyPage } from '../pages/LoyaltyPage';
import { InquiryPage } from '../pages/InquiryPage';
import { SupportPage } from '../pages/SupportPage';
import { NewTicketPage } from '../pages/NewTicketPage';
import { SupportDetailPage } from '../pages/SupportDetailPage';
import { WishlistPage } from '../pages/WishlistPage';
import { ShopPage } from '../pages/ShopPage';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { MyOrderDetailPage, MyOrdersPage } from '../pages/MyOrdersPage';
import { AddressesPage } from '../pages/AddressesPage';
import { PrivacyPage, TermsPage } from '../pages/LegalPages';

/**
 * Guard for protected customer screens
 */
const ProtectedRoute = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  // Forward the layout's outlet context (e.g. onOpenStoreInfo) to the protected pages
  const layoutContext = useOutletContext();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100">
        <div className="w-8 h-8 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet context={layoutContext} />;
};

/**
 * Root index redirector
 */
const RootRedirect = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100">
        <div className="w-8 h-8 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return <Navigate to={isAuthenticated ? "/home" : "/login"} replace />;
};

export const userRoutes = [
  {
    path: '/',
    element: <UserLayout />,
    children: [
      {
        index: true,
        element: <RootRedirect />,
      },
      {
        path: 'login',
        element: <LoginPage />,
      },
      // Public: readable without signing in
      {
        path: 'terms',
        element: <TermsPage />,
      },
      {
        path: 'privacy',
        element: <PrivacyPage />,
      },
      // Protected Customer Routes
      {
        element: <ProtectedRoute />,
        children: [
          {
            path: 'home',
            element: <HomePage />,
          },
          {
            path: 'purchases',
            element: <PurchaseHistoryPage />,
          },
          {
            path: 'purchases/:id',
            element: <PurchaseDetailPage />,
          },
          {
            path: 'loyalty',
            element: <LoyaltyPage />,
          },
          {
            path: 'profile',
            element: <ProfilePage />,
          },
          {
            path: 'profile/edit',
            element: <EditProfilePage />,
          },
          {
            path: 'profile/addresses',
            element: <AddressesPage />,
          },
          {
            path: 'coupons',
            element: <CouponsPage />,
          },
          {
            path: 'inquiry',
            element: <InquiryPage />,
          },
          {
            path: 'support',
            element: <SupportPage />,
          },
          {
            path: 'support/new',
            element: <NewTicketPage />,
          },
          {
            path: 'support/:id',
            element: <SupportDetailPage />,
          },
          {
            path: 'wishlist',
            element: <WishlistPage />,
          },
          {
            path: 'shop',
            element: <ShopPage />,
          },
          {
            path: 'product/:kind/:id',
            element: <ProductDetailPage />,
          },
          {
            path: 'cart',
            element: <CartPage />,
          },
          {
            path: 'checkout',
            element: <CheckoutPage />,
          },
          {
            path: 'orders',
            element: <MyOrdersPage />,
          },
          {
            path: 'orders/:id',
            element: <MyOrderDetailPage />,
          },
        ],
      },
      {
        path: '*',
        element: <Navigate to="/home" replace />,
      },
    ],
  },
];


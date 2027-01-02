import React from 'react';
import { Navigate } from 'react-router-dom';
import { AdminLayout } from '../layouts/AdminLayout';
import { AdminLoginPage } from '../pages/AdminLoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { CustomersListPage } from '../pages/CustomersListPage';
import { CustomerDetailPage } from '../pages/CustomerDetailPage';
import { AddCustomerPage } from '../pages/AddCustomerPage';
import { PurchasesListPage } from '../pages/PurchasesListPage';
import { RecordPurchasePage } from '../pages/RecordPurchasePage';
import { PurchaseDetailPage } from '../pages/PurchaseDetailPage';
import { LoyaltyAdminPage } from '../pages/LoyaltyAdminPage';
import { ReportsPage } from '../pages/ReportsPage';
import { SettingsPage } from '../pages/SettingsPage';
import { ProductsPage } from '../pages/ProductsPage';
import { ProductFormPage } from '../pages/ProductFormPage';
import { InventoryPage } from '../pages/InventoryPage';
import { PurchaseOrdersPage } from '../pages/PurchaseOrdersPage';
import { PurchaseOrderDetailPage } from '../pages/PurchaseOrderDetailPage';
import { CategoriesPage } from '../pages/CategoriesPage';
import { OrdersPage } from '../pages/OrdersPage';
import { OrderDetailPage } from '../pages/OrderDetailPage';
import { PartsMessagesPage } from '../pages/PartsMessagesPage';
import { OffersPage } from '../pages/OffersPage';
import { LeadsPage } from '../pages/LeadsPage';
import { AdvertisementPage } from '../pages/AdvertisementPage';
import { LegalContentPage } from '../pages/LegalContentPage';
import { BannersPage } from '../pages/BannersPage';
import { AccountPage } from '../pages/AccountPage';
import { ScanCouponPage } from '../pages/ScanCouponPage';
import { RepairsPage } from '../pages/RepairsPage';
import { RepairDetailPage } from '../pages/RepairDetailPage';
import { RefurbishedPage } from '../pages/RefurbishedPage';
import { RefurbishedDetailPage } from '../pages/RefurbishedDetailPage';
import { VendorsPage } from '../pages/VendorsPage';
import { VendorDetailPage } from '../pages/VendorDetailPage';
import { StaffPage } from '../pages/StaffPage';
import { HelpdeskPage } from '../pages/HelpdeskPage';
import { TicketDetailPage } from '../pages/TicketDetailPage';
import { ModuleWorkspacePage } from '../pages/ModuleWorkspacePage';
import { EXTRA_ADMIN_MODULES } from '../config/extraModules';

export const adminRoutes = [
  {
    path: '/admin/login',
    element: <AdminLoginPage />,
  },
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      {
        index: true,
        element: <DashboardPage />,
      },
      {
        path: 'customers',
        element: <CustomersListPage />,
      },
      {
        path: 'customers/new',
        element: <AddCustomerPage />,
      },
      {
        path: 'customers/:id',
        element: <CustomerDetailPage />,
      },
      {
        path: 'purchases',
        element: <PurchasesListPage />,
      },
      {
        path: 'purchases/new',
        element: <RecordPurchasePage />,
      },
      {
        path: 'purchases/:id',
        element: <PurchaseDetailPage />,
      },
      {
        path: 'orders',
        element: <OrdersPage />,
      },
      {
        path: 'orders/:id',
        element: <OrderDetailPage />,
      },
      {
        path: 'products',
        element: <ProductsPage />,
      },
      {
        path: 'products/new',
        element: <ProductFormPage />,
      },
      {
        path: 'products/:id/edit',
        element: <ProductFormPage />,
      },
      {
        path: 'inventory',
        element: <InventoryPage />,
      },
      {
        path: 'purchase-orders',
        element: <PurchaseOrdersPage />,
      },
      {
        path: 'purchase-orders/:id',
        element: <PurchaseOrderDetailPage />,
      },
      {
        path: 'categories',
        element: <CategoriesPage />,
      },
      {
        path: 'coupons',
        element: <OffersPage />,
      },
      {
        // Scan the customer's coupon QR at the counter and redeem it (works from a phone)
        path: 'scan',
        element: <ScanCouponPage />,
      },
      {
        path: 'leads',
        element: <LeadsPage />,
      },
      {
        // Old address of Leads
        path: 'inquiries',
        element: <Navigate to="/admin/leads" replace />,
      },
      {
        path: 'advertisement',
        element: <AdvertisementPage />,
      },
      {
        path: 'banners',
        element: <BannersPage />,
      },
      {
        path: 'legal',
        element: <LegalContentPage />,
      },
      {
        path: 'loyalty',
        element: <LoyaltyAdminPage />,
      },
      {
        path: 'reports',
        element: <ReportsPage />,
      },
      {
        path: 'settings',
        element: <SettingsPage />,
      },
      {
        // Every admin: their own name, email, mobile and password
        path: 'account',
        element: <AccountPage />,
      },
      {
        path: 'services',
        element: <RepairsPage />,
      },
      {
        path: 'services/:id',
        element: <RepairDetailPage />,
      },
      {
        path: 'parts-messages',
        element: <PartsMessagesPage />,
      },
      {
        path: 'refurbished',
        element: <RefurbishedPage />,
      },
      {
        path: 'refurbished/:id',
        element: <RefurbishedDetailPage />,
      },
      {
        path: 'vendors',
        element: <VendorsPage />,
      },
      {
        path: 'vendors/:id',
        element: <VendorDetailPage />,
      },
      {
        path: 'staff',
        element: <StaffPage />,
      },
      {
        path: 'helpdesk',
        element: <HelpdeskPage />,
      },
      {
        path: 'helpdesk/:id',
        element: <TicketDetailPage />,
      },
      ...EXTRA_ADMIN_MODULES.filter((mod) => mod.path !== 'services' && mod.path !== 'refurbished' && mod.path !== 'inventory' && mod.path !== 'purchase-orders' && mod.path !== 'vendors' && mod.path !== 'helpdesk').map((mod) => ({
        path: mod.path,
        element: <ModuleWorkspacePage module={mod} />,
      })),
      {
        path: '*',
        element: <Navigate to="/admin" replace />,
      },
    ],
  },
];

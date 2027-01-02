import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ShoppingBag,
  ShoppingCart,
  Package,
  FolderTree,
  ChevronDown,
  TicketPercent,
  ScanLine,
  MessageSquareText,
  MessageCircle,
  Megaphone,
  FileText,
  GalleryHorizontal,
  Sparkles,
  BarChart3,
  UserCog,
  Settings,
  Plus,
  ExternalLink,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { BrandLogo } from '../../user/components/BrandLogo';
import { useAdminAuth } from '../context/AdminAuthContext';
import { EXTRA_ADMIN_MODULES } from '../config/extraModules';

export const AdminSidebar = ({
  isMobileOpen,
  onMobileClose,
  isCollapsed = false,
  onToggleCollapse,
  onOpenLogoutModal,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { admin } = useAdminAuth();
  const isCategoriesRoute = location.pathname.startsWith('/admin/categories');
  const activeCatTab = new URLSearchParams(location.search).get('tab') || 'all';
  const [categoriesOpen, setCategoriesOpen] = useState(isCategoriesRoute);
  const [wasCategoriesRoute, setWasCategoriesRoute] = useState(isCategoriesRoute);
  if (isCategoriesRoute !== wasCategoriesRoute) {
    setWasCategoriesRoute(isCategoriesRoute);
    if (isCategoriesRoute) setCategoriesOpen(true);
  }
  const showCategoriesChildren = !isCollapsed && categoriesOpen;

  const navLinks = [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/customers', label: 'Customers', icon: Users },
    { to: '/admin/purchases', label: 'Sales', icon: ShoppingBag },
    { to: '/admin/orders', label: 'Orders', icon: ShoppingCart },
    { to: '/admin/parts-messages', label: 'WhatsApp Order', icon: MessageCircle },
    { to: '/admin/scan', label: 'Scan Coupon', icon: ScanLine },
    { to: '/admin/products', label: 'Products', icon: Package },
    {
      to: '/admin/categories',
      label: 'Categories',
      icon: FolderTree,
      children: [
        { to: '/admin/categories', tab: 'all', label: 'All Categories' },
        { to: '/admin/categories?tab=header', tab: 'header', label: 'Header Categories' },
        { to: '/admin/categories?tab=brand', tab: 'brand', label: 'Brands' },
        { to: '/admin/categories?tab=models', tab: 'models', label: 'Models' },
      ],
    },
    { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent },
    { to: '/admin/leads', label: 'Leads', icon: MessageSquareText },
    { to: '/admin/banners', label: 'Banners', icon: GalleryHorizontal },
    { to: '/admin/advertisement', label: 'Advertisement', icon: Megaphone },
    { to: '/admin/legal', label: 'Terms & Privacy', icon: FileText },
    { to: '/admin/loyalty', label: 'Loyalty Program', icon: Sparkles },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
    ...EXTRA_ADMIN_MODULES.map(({ to, label, icon }) => ({ to, label, icon })),
    { to: '/admin/staff', label: 'Staff & Permissions', icon: UserCog },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const handleLinkClick = () => {
    if (isMobileOpen && onMobileClose) {
      onMobileClose();
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-text border-r border-sidebar-line select-none">
      {/* Brand Header */}
      <div className={`h-14 border-b border-sidebar-line flex items-center ${isCollapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        {!isCollapsed ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-black/90 p-0.5 ring-1 ring-sidebar-line flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                <img src="/logo.png" alt="Sundhamata Mobile" className="w-full h-full object-contain rounded-md" />
              </div>
              {/* Same wordmark as the customer app's BrandLogo (light variant) */}
              <div className="min-w-0 leading-none">
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-[13px] font-black text-sidebar-strong tracking-tight">SUNDHAMATA</span>
                  <span className="text-[13px] font-bold text-sidebar-accent">MOBILE</span>
                </div>
                <span className="text-[8.5px] font-semibold tracking-[0.14em] uppercase text-sidebar-muted block truncate mt-1">
                  360° Store Management
                </span>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 -mr-1">
              <button
                onClick={onToggleCollapse}
                className="hidden lg:flex p-1.5 text-sidebar-muted hover:text-sidebar-strong hover:bg-sidebar-strong/5 rounded-lg transition-colors cursor-pointer"
                title="Collapse sidebar (Ctrl+B)"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>

              {isMobileOpen && (
                <button
                  onClick={onMobileClose}
                  className="lg:hidden p-1.5 text-sidebar-muted hover:text-sidebar-strong rounded-lg transition-colors cursor-pointer"
                  aria-label="Close navigation drawer"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              )}
            </div>
          </>
        ) : (
          <button
            onClick={onToggleCollapse}
            className="w-8 h-8 rounded-lg bg-black/90 p-0.5 ring-1 ring-sidebar-line flex items-center justify-center shadow-xs hover:ring-2 hover:ring-amber-500/50 transition-all cursor-pointer overflow-hidden"
            title="Expand sidebar (Ctrl+B)"
          >
            <img src="/logo.png" alt="Sundhamata Mobile" className="w-full h-full object-contain rounded-md" />
          </button>
        )}
      </div>

      {/* Primary Action Button */}
      <div className={`py-3 ${isCollapsed ? 'px-2 flex justify-center' : 'px-3'}`}>
        {!isCollapsed ? (
          <button
            onClick={() => {
              navigate('/admin/purchases/new');
              handleLinkClick();
            }}
            className="w-full py-2 px-3 rounded-lg bg-brand-600 hover:bg-brand-500 text-white font-medium text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] cursor-pointer"
          >
            <Plus className="w-4 h-4 text-white" />
            <span>Add Sale</span>
          </button>
        ) : (
          <button
            onClick={() => {
              navigate('/admin/purchases/new');
              handleLinkClick();
            }}
            className="w-10 h-10 rounded-lg bg-brand-600 hover:bg-brand-500 text-white flex items-center justify-center shadow-xs transition-all active:scale-[0.96] cursor-pointer group relative"
            title="Add Sale"
            aria-label="Add Sale"
          >
            <Plus className="w-5 h-5 text-white" />
          </button>
        )}
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto no-scrollbar px-2 py-1 space-y-1 text-xs">
        {navLinks.map((item) => {
          const Icon = item.icon;
          if (item.children?.length) {
            const expanded = item.to === '/admin/categories' ? showCategoriesChildren : false;
            const parentActive = location.pathname.startsWith(item.to);
            return (
              <div key={item.to} className="space-y-1">
                <button
                  type="button"
                  title={isCollapsed ? item.label : undefined}
                  onClick={() => {
                    if (isCollapsed) {
                      navigate('/admin/categories');
                      handleLinkClick();
                      return;
                    }
                    setCategoriesOpen((prev) => !prev);
                  }}
                  className={`w-full flex items-center justify-between rounded-xl transition-colors cursor-pointer ${
                    isCollapsed ? 'justify-center p-2.5' : 'px-2.5 py-2'
                  } ${
                    parentActive || expanded
                      ? 'bg-sidebar-strong/10 text-sidebar-strong font-semibold'
                      : 'text-sidebar-muted hover:text-sidebar-strong hover:bg-sidebar-strong/5 font-medium'
                  }`}
                >
                  <span className={`flex items-center gap-2.5 min-w-0 ${isCollapsed ? 'justify-center' : ''}`}>
                    <span
                      className={`flex items-center justify-center shrink-0 rounded-lg transition-colors ${
                        isCollapsed
                          ? ''
                          : parentActive || expanded
                            ? 'w-7 h-7 bg-brand-600 text-white shadow-xs'
                            : 'w-4 h-4'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          !isCollapsed && (parentActive || expanded) ? 'text-white' : 'text-sidebar-accent'
                        }`}
                      />
                    </span>
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!isCollapsed && (
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-sidebar-accent shrink-0 transition-transform ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  )}
                </button>

                {expanded && (
                  <div className="pl-5 pr-1 py-0.5 space-y-0.5">
                    {item.children.map((child) => {
                      const childActive = isCategoriesRoute && activeCatTab === child.tab;
                      return (
                        <NavLink
                          key={child.to}
                          to={child.to}
                          onClick={handleLinkClick}
                          className={`relative flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-colors ${
                            childActive
                              ? 'bg-sidebar-strong/10 text-sidebar-strong font-semibold'
                              : 'text-sidebar-muted hover:text-sidebar-strong hover:bg-sidebar-strong/5 font-medium'
                          }`}
                        >
                          {childActive && (
                            <span
                              className="w-0.5 h-4 rounded-full bg-brand-500 absolute left-0 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{child.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={handleLinkClick}
              title={isCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg transition-colors ${isCollapsed ? 'justify-center p-2.5' : 'px-3 py-2'
                } ${isActive
                  ? 'bg-brand-600/20 text-sidebar-strong font-semibold'
                  : 'text-sidebar-muted hover:text-sidebar-strong hover:bg-sidebar-strong/5 font-medium'
                }`
              }
            >
              <Icon className="w-4 h-4 text-sidebar-accent shrink-0" />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer User Info */}
      <div className="p-2 border-t border-sidebar-line space-y-1.5">
        {!isCollapsed ? (
          <>
            <button
              onClick={() => {
                navigate('/home');
                handleLinkClick();
              }}
              className="w-full py-1.5 px-2.5 rounded-lg bg-sidebar-strong/5 hover:bg-sidebar-strong/10 text-sidebar-muted hover:text-sidebar-strong text-xs font-medium flex items-center justify-between transition-colors cursor-pointer"
            >
              <span>Customer App</span>
              <ExternalLink className="w-3.5 h-3.5 text-sidebar-muted" />
            </button>

            <div className="flex items-center justify-between pt-1 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-md bg-sidebar-strong/10 border border-sidebar-strong/15 text-sidebar-strong font-semibold text-xs flex items-center justify-center shrink-0">
                  {admin?.avatarInitials}
                </div>
                <div className="truncate">
                  <span className="text-xs font-medium text-sidebar-strong block truncate">
                    {admin?.name}
                  </span>
                  <span className="text-[10px] text-sidebar-muted font-normal block truncate">
                    {admin?.roleLabel || admin?.role}
                  </span>
                </div>
              </div>

              <button
                onClick={onOpenLogoutModal}
                className="p-1.5 text-sidebar-muted hover:text-rose-400 rounded-md hover:bg-sidebar-strong/5 transition-colors cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 py-1">
            <button
              onClick={() => {
                navigate('/home');
                handleLinkClick();
              }}
              className="p-2 text-sidebar-muted hover:text-sidebar-strong rounded-lg hover:bg-sidebar-strong/5 transition-colors cursor-pointer"
              title="Open Customer App"
            >
              <ExternalLink className="w-4 h-4" />
            </button>

            <button
              onClick={onOpenLogoutModal}
              className="p-2 text-sidebar-muted hover:text-rose-400 rounded-lg hover:bg-sidebar-strong/5 transition-colors cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>

            <button
              onClick={onToggleCollapse}
              className="p-1.5 text-sidebar-muted hover:text-sidebar-strong rounded-md hover:bg-sidebar-strong/5 transition-colors cursor-pointer mt-1"
              title="Expand sidebar (Ctrl+B)"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-all duration-300 ease-in-out select-none ${isCollapsed ? 'w-16' : 'w-64'
          }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs transition-opacity"
            onClick={onMobileClose}
          />
          <div className="relative w-64 max-w-[80vw] h-full shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};


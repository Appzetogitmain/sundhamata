import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Heart, Home, ShoppingBag, Tag, User } from 'lucide-react';
import { motion } from 'framer-motion';
import { AiAssistantLogo } from './AiAssistantLogo';

export const BottomNav = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      path: '/home',
      isActive: location.pathname === '/home',
    },
    {
      id: 'shop',
      label: 'Shop',
      icon: ShoppingBag,
      path: '/shop',
      isActive:
        location.pathname.startsWith('/shop') ||
        location.pathname.startsWith('/product') ||
        location.pathname.startsWith('/cart') ||
        location.pathname.startsWith('/checkout') ||
        location.pathname.startsWith('/orders'),
    },
    {
      id: 'offers',
      label: 'Offers',
      icon: Tag,
      path: '/coupons',
      isActive: location.pathname.startsWith('/coupons') || location.pathname === '/loyalty',
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      icon: Heart,
      path: '/wishlist',
      isActive: location.pathname.startsWith('/wishlist'),
    },
    {
      id: 'account',
      label: 'Account',
      icon: User,
      path: '/profile',
      isActive:
        location.pathname.startsWith('/profile') ||
        location.pathname.startsWith('/purchases') ||
        location.pathname.startsWith('/support'),
    },
  ];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 flex justify-center pointer-events-none">
      <div className="w-full max-w-md px-3 pb-[calc(0.65rem+var(--app-safe-bottom))] flex items-center gap-2.5 pointer-events-none">
        {/* Floating Curved Pill Navigation Bar */}
        <nav
          aria-label="Bottom Navigation"
          className="pointer-events-auto flex-1 min-w-0 bg-white/92 backdrop-blur-md border border-stone-200/80 shadow-[0_8px_28px_rgba(15,32,66,0.12)] rounded-full p-1 flex items-center justify-between select-none"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.isActive;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`relative flex-1 min-w-0 h-[46px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[#EA580C]' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="navActivePill"
                    className="absolute inset-0 rounded-full bg-stone-100/95 border border-stone-200/70"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  />
                )}

                <Icon
                  className={`relative z-10 w-[19px] h-[19px] transition-transform duration-150 ${
                    active ? 'stroke-[2.2] text-[#EA580C] fill-[#EA580C]/20' : 'stroke-[1.7] text-stone-700'
                  }`}
                />

                <span
                  className={`relative z-10 text-[9.5px] tracking-tight leading-none truncate max-w-full px-0.5 ${
                    active ? 'font-bold text-[#EA580C]' : 'font-medium text-stone-600'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Circular AI Logo Button on the right of the floating pill */}
        <div className="pointer-events-auto shrink-0">
          <AiAssistantLogo variant="fab" />
        </div>
      </div>
    </div>
  );
};

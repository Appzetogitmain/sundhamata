import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Award,
  BadgeCheck,
  ChevronRight,
  Headphones,
  RefreshCcw,
  Repeat2,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Tag,
  Wrench,
  BadgePercent,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { VerifiedTick } from '../../../components/CustomerAvatar';
import { BannerCarousel } from '../components/BannerCarousel';
import { bannerService } from '../../../services/bannerService';
import { purchaseService } from '../../../services/purchaseService';
import { loyaltyService } from '../../../services/loyaltyService';
import { formatINR, formatDate } from '../../../utils/formatters';

const HERO_SLIDES = [
  {
    id: 'refurbished',
    title: 'Certified\nRefurbished Phones',
    subtitle: 'Top Brands | Tested | Warranty',
    badges: [
      { icon: ShieldCheck, label: 'Quality\nTested' },
      { icon: BadgeCheck, label: 'Warranty\nIncluded' },
      { icon: BadgePercent, label: 'Best\nPrice' },
    ],
    route: '/inquiry?type=mobile&condition=refurbished',
    gradient: 'from-[#8E1B1B] via-[#B4232C] to-[#D94F5C]',
  },
  {
    id: 'new-mobiles',
    title: 'Latest 5G\nSmartphones',
    subtitle: 'Easy EMI | Genuine GST Bill',
    badges: [
      { icon: ShieldCheck, label: '100%\nGenuine' },
      { icon: BadgeCheck, label: 'Brand\nWarranty' },
      { icon: BadgePercent, label: 'No-Cost\nEMI' },
    ],
    route: '/inquiry?type=mobile',
    gradient: 'from-[#9A3412] via-[#C2410C] to-[#EA580C]',
  },
  {
    id: 'offers',
    title: 'Exclusive Store\nOffers & Coupons',
    subtitle: 'Scratch Cards | Loyalty Points',
    badges: [
      { icon: ShieldCheck, label: 'Instant\nRewards' },
      { icon: BadgeCheck, label: 'Extra\nCashback' },
      { icon: BadgePercent, label: 'Festival\nDeals' },
    ],
    route: '/coupons',
    gradient: 'from-[#7C2D12] via-[#9A3412] to-[#C2410C]',
  },
];

const QUICK_CATEGORIES = [
  { id: 'new-mobiles', label: 'New Mobiles', icon: Smartphone, path: '/inquiry?type=mobile' },
  {
    id: 'refurbished',
    label: 'Refurbished\nPhones',
    icon: RefreshCcw,
    path: '/inquiry?type=mobile&condition=refurbished',
  },
  { id: 'accessories', label: 'Accessories', icon: Headphones, path: '/inquiry?type=accessories' },
  { id: 'repair', label: 'Repair &\nService', icon: Wrench, path: '/inquiry?type=service' },
  { id: 'exchange', label: 'Exchange /\nBuyback', icon: Repeat2, path: '/inquiry?type=mobile&mode=exchange' },
  { id: 'offers', label: 'Offers &\nCoupons', icon: Tag, path: '/coupons' },
  { id: 'loyalty', label: 'Loyalty\nPoints', icon: Award, path: '/loyalty' },
  { id: 'purchases', label: 'My Purchases', icon: ShoppingBag, path: '/purchases' },
];

export const HomePage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const [banners, setBanners] = useState([]);
  const [latestPurchase, setLatestPurchase] = useState(null);
  const [pointsBalance, setPointsBalance] = useState(null);

  useEffect(() => {
    bannerService.getLive().then(setBanners).catch(() => {});
    purchaseService
      .getPurchaseSummary()
      .then((sum) => setLatestPurchase(sum?.latestPurchase ?? null))
      .catch(() => {});
    loyaltyService
      .getSummary()
      .then((sum) => setPointsBalance(sum?.currentBalance ?? null))
      .catch(() => {});
  }, []);

  // Auto-advance the hero slider
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  const topBanners = banners.filter((b) => b.placement === 'top');
  const middleBanners = banners.filter((b) => b.placement === 'middle');
  const displayName = user?.name || 'Customer';
  const slide = HERO_SLIDES[activeSlide];

  const handleSearch = (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/inquiry?q=${encodeURIComponent(q)}` : '/inquiry');
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FFFBF7] w-full min-w-0 max-w-full overflow-x-hidden">
      {/* Top Orange Accent Bar */}
      <div className="h-1 w-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#C2410C] shrink-0" />

      <div className="px-4 pt-4 pb-5 space-y-4 w-full min-w-0">
        {/* Greeting Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[20px] font-extrabold text-stone-900 tracking-tight leading-tight flex items-center gap-1.5 truncate">
              <span className="truncate">Hi {displayName}</span>
              <span aria-hidden="true" className="shrink-0">👋</span>
              {user?.isVerified && <VerifiedTick className="w-4.5 h-4.5 shrink-0" />}
            </h1>
            <p className="text-[12.5px] font-medium text-stone-600 mt-0.5 truncate">
              Welcome to Sundhamata Mobile
            </p>
          </div>
        </header>

        {/* Rounded Search Bar */}
        <form onSubmit={handleSearch} className="relative w-full min-w-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Mobile, Accessories, Refurbished..."
            className="w-full min-w-0 box-border bg-white border border-stone-200 rounded-full pl-4 pr-11 py-2.5 text-[12.5px] text-stone-800 placeholder:text-stone-400 shadow-[0_1px_3px_rgba(0,0,0,0.03)] focus:outline-hidden focus:border-[#EA580C]"
          />
          <button
            type="submit"
            aria-label="Search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A3412] hover:text-[#EA580C] p-1 cursor-pointer"
          >
            <Search className="w-4.5 h-4.5 stroke-[2.2]" />
          </button>
        </form>

        {/* Hero Banner Carousel (uses admin top banners if configured, else Reference Hero) */}
        {topBanners.length > 0 ? (
          <BannerCarousel banners={topBanners} />
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => navigate(slide.route)}
              className={`w-full text-left rounded-2xl bg-gradient-to-br ${slide.gradient} p-4 text-white shadow-[0_6px_18px_rgba(142,27,27,0.22)] relative overflow-hidden cursor-pointer active:scale-[0.99] transition-transform`}
            >
              {/* Soft decorative glow */}
              <span className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
              <div className="relative flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <h2 className="text-[19px] font-extrabold leading-[1.15] whitespace-pre-line tracking-tight">
                      {slide.title}
                    </h2>
                    <p className="text-[11px] font-medium text-white/90 mt-1">
                      {slide.subtitle}
                    </p>
                  </div>

                  {/* 3 Trust Badge Cards */}
                  <div className="grid grid-cols-3 gap-1.5 pt-1 max-w-[215px]">
                    {slide.badges.map(({ icon: Icon, label }) => (
                      <div
                        key={label}
                        className="bg-white rounded-lg py-1.5 px-1 text-center shadow-2xs flex flex-col items-center justify-center gap-0.5"
                      >
                        <Icon className="w-3.5 h-3.5 text-[#C2410C]" />
                        <span className="text-[8.5px] font-bold text-stone-800 leading-[1.1] whitespace-pre-line">
                          {label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stylized Dual Phone Graphic */}
                <div className="relative w-[96px] h-[118px] shrink-0 select-none" aria-hidden="true">
                  {/* Back phone */}
                  <div className="absolute left-0 top-2 w-[54px] h-[106px] rounded-[12px] bg-[#3B3048] border border-white/25 shadow-lg p-1.5">
                    <div className="w-6 h-6 rounded-md bg-black/40 grid grid-cols-2 gap-0.5 p-0.5">
                      <span className="rounded-full bg-stone-700 border border-white/20" />
                      <span className="rounded-full bg-stone-700 border border-white/20" />
                      <span className="rounded-full bg-stone-700 border border-white/20" />
                    </div>
                  </div>
                  {/* Front phone */}
                  <div className="absolute right-0 top-1 w-[58px] h-[112px] rounded-[12px] bg-stone-950 border-2 border-stone-300/70 shadow-xl p-0.5 overflow-hidden">
                    <div className="w-full h-full rounded-[9px] bg-gradient-to-b from-[#6D28D9] via-[#E879F9] to-[#0F172A] relative flex flex-col items-center">
                      <span className="mt-1.5 w-5 h-1.5 rounded-full bg-black/80" />
                      <span className="mt-auto mb-3 w-8 h-8 rounded-full border border-white/30 bg-white/10 blur-[1px]" />
                    </div>
                  </div>
                </div>
              </div>
            </button>

            {/* Pagination Dots */}
            <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Hero slides">
              {HERO_SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeSlide}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setActiveSlide(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === activeSlide ? 'w-4 bg-[#EA580C]' : 'w-1.5 bg-stone-300'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* 2x4 Quick Category Grid */}
        <section className="grid grid-cols-4 gap-2.5">
          {QUICK_CATEGORIES.map(({ id, label, icon: Icon, path }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(path)}
              className="rounded-2xl px-1.5 pt-3 pb-2.5 flex flex-col items-center justify-start gap-1.5 text-center transition-all active:scale-[0.97] active:bg-[#FFF3E8] active:border-[#EA580C]/80 cursor-pointer h-[92px] bg-white border border-stone-100 shadow-[0_1px_4px_rgba(15,32,66,0.05)] hover:border-orange-200"
            >
              <Icon className="w-5.5 h-5.5 shrink-0 stroke-[1.75] text-stone-700" />
              <span className="text-[10.5px] font-bold leading-[1.15] whitespace-pre-line text-stone-800">
                {label}
              </span>
              {id === 'loyalty' && pointsBalance !== null && (
                <span className="mt-auto text-[8.5px] font-mono font-bold text-[#C2410C] bg-orange-50 px-1.5 py-0.5 rounded-full leading-none">
                  {pointsBalance.toLocaleString('en-IN')} pts
                </span>
              )}
            </button>
          ))}
        </section>

        {/* Exchange Your Old Phone Banner */}
        <button
          type="button"
          onClick={() => navigate('/inquiry?type=mobile&mode=exchange')}
          className="w-full text-left rounded-2xl bg-gradient-to-r from-[#FFEAD5] via-[#FFDAB8] to-[#FFC999] px-4 py-3 flex items-center justify-between gap-2 shadow-[0_2px_10px_rgba(234,88,12,0.08)] overflow-hidden cursor-pointer active:scale-[0.99] transition-transform"
        >
          <div className="flex-1 min-w-0">
            <h3 className="text-[14.5px] font-extrabold text-stone-900 leading-snug">
              Exchange Your Old Phone
              <br />
              &amp; Get Best Value
            </h3>
          </div>

          <div className="relative flex items-center gap-1 shrink-0" aria-hidden="true">
            <div className="w-8 h-14 rounded-lg bg-stone-900 border border-stone-700 shadow-md" />
            <div className="w-6 h-6 rounded-full bg-white text-[#EA580C] flex items-center justify-center shadow-sm -mx-2 z-10">
              <ArrowLeftRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
            <div className="w-8 h-14 rounded-lg bg-gradient-to-b from-indigo-500 via-sky-400 to-purple-600 border-2 border-stone-900 shadow-md" />
          </div>
        </button>

        {/* Admin Middle Banners (if any configured) */}
        {middleBanners.length > 0 && <BannerCarousel banners={middleBanners} />}

        {/* Compact Latest Purchase Strip (keeps existing purchase visibility without clutter) */}
        {latestPurchase && (
          <button
            type="button"
            onClick={() => navigate(`/purchases/${latestPurchase.id}`)}
            className="w-full bg-white rounded-2xl p-3 border border-stone-200/80 shadow-2xs flex items-center justify-between gap-3 text-left cursor-pointer hover:border-orange-200"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#C2410C] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Latest Purchase</p>
                <p className="text-xs font-bold text-stone-900 truncate">{latestPurchase.product?.name}</p>
                <p className="text-[10.5px] text-stone-500">
                  {latestPurchase.formattedDate || formatDate(latestPurchase.purchaseDate)} · {formatINR(latestPurchase.amount)}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </button>
        )}
      </div>
    </div>
  );
};

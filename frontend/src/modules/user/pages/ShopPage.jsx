import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  BadgeCheck,
  Check,
  Headphones,
  Heart,
  Laptop,
  Plus,
  RefreshCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { shopImageUrl, shopService, subscribeCartCount, getCachedCartCount } from '../../../services/shopService';
import { formatINR } from '../../../utils/formatters';
import { FloatingCartBar, FlyToCartLayer } from '../components/FlyToCartLayer';
import {
  buildCartQtyMap,
  getCartQtyForSelection,
  getRemainingStock,
  pickDefaultVariant,
  useFlyToCart,
} from '../hooks/useFlyToCart';

const extractCartThumbs = (cart) => {
  const seen = new Set();
  const thumbs = [];
  for (const item of [...(cart?.items ?? [])].reverse()) {
    const url = shopImageUrl(item.imagePath);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    thumbs.push(url);
    if (thumbs.length >= 3) break;
  }
  return thumbs;
};

const TABS = [
  { id: 'phones', label: 'Mobiles', icon: Smartphone },
  { id: 'refurbished', label: 'Refurbished', icon: RefreshCcw },
  { id: 'accessories', label: 'Accessories', icon: Headphones },
  { id: 'laptop', label: 'Laptops', icon: Laptop },
];

const TRUST_NOTES = {
  phones: { icon: ShieldCheck, text: '100% Genuine · GST Bill · Official Brand Warranty' },
  refurbished: { icon: BadgeCheck, text: '8/8 Quality Tested · Store Warranty Included' },
  accessories: { icon: ShieldCheck, text: 'Original Accessories · Store Verified' },
  laptop: { icon: ShieldCheck, text: 'Genuine Laptops · GST Invoice · Warranty' },
};

const formatBrand = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^vivo$/i.test(s)) return 'Vivo';
  if (/^boat$/i.test(s)) return 'boAt';
  if (/^moto\s*rola$/i.test(s)) return 'Motorola';
  if (/^oneplus$/i.test(s)) return 'OnePlus';
  return s;
};

const formatTitle = (raw) =>
  String(raw || '')
    .replace(/\bVIvo\b/g, 'Vivo')
    .replace(/\bmoto\s+rola\b/gi, 'Motorola')
    .replace(/\bIphone\b/g, 'iPhone')
    .trim();

const formatVariant = (raw) =>
  String(raw || '')
    .trim()
    .replace(/[_]+/g, '/')
    .replace(/^(\d+)\s*-\s*(\d+)$/, '$1/$2')
    .replace(/\s*\/\s*/g, '/');

const formatMeta = (variant, color) => {
  const parts = [formatVariant(variant), color ? String(color).trim() : ''].filter(Boolean);
  return parts.join(' · ');
};

export const ShopPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab = TABS.some((t) => t.id === tabParam) ? tabParam : 'phones';

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [brandFilter, setBrandFilter] = useState('all');
  const [grade, setGrade] = useState('all');
  const [sort, setSort] = useState(activeTab === 'refurbished' ? 'newest' : 'featured');
  const [items, setItems] = useState(null);
  const [wishlistKeys, setWishlistKeys] = useState(new Set());
  const [cartCount, setCartCount] = useState(getCachedCartCount());
  const [cartSubtotal, setCartSubtotal] = useState(0);
  const [cartThumbs, setCartThumbs] = useState([]);
  const [cartQtyMap, setCartQtyMap] = useState(() => new Map());
  const [dockDismissed, setDockDismissed] = useState(false);
  const [lastSubtitle, setLastSubtitle] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [addedId, setAddedId] = useState(null);
  const [toast, setToast] = useState('');
  const { flyingItems, bagPulse, launchFly, dockRef } = useFlyToCart();

  const applyCartSnapshot = (cart) => {
    setCartSubtotal(Number(cart?.subtotal) || 0);
    setCartThumbs(extractCartThumbs(cart));
    setCartQtyMap(buildCartQtyMap(cart));
  };

  useEffect(() => {
    const unsub = subscribeCartCount(setCartCount);
    shopService
      .getCart()
      .then(applyCartSnapshot)
      .catch(() => {});
    shopService
      .listWishlist()
      .then((list) => setWishlistKeys(new Set(list.map((w) => `${w.itemType}:${w.refId}`))))
      .catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const req =
        activeTab === 'refurbished'
          ? shopService.listRefurbished({ search, grade, sort: sort === 'featured' ? 'newest' : sort })
          : shopService.listProducts({ category: activeTab, search, sort });
      req
        .then((res) => active && setItems(res.items ?? []))
        .catch(() => active && setItems([]));
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activeTab, search, grade, sort]);

  // Unique brands from loaded catalog for quick horizontal filter chips
  const brandChips = useMemo(() => {
    if (!items?.length) return [];
    const seen = new Set();
    const out = [];
    for (const p of items) {
      const label = formatBrand(p.brand);
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, label });
    }
    return out;
  }, [items]);

  // Filter by selected brand & push items with real photos first (unless user picked explicit price sort)
  const visibleItems = useMemo(() => {
    if (!items) return null;
    const filtered =
      brandFilter === 'all'
        ? items
        : items.filter((p) => formatBrand(p.brand).toLowerCase() === brandFilter);
    if (sort === 'price_asc' || sort === 'price_desc') return filtered;
    return [...filtered].sort((a, b) => Number(Boolean(b.primaryImage)) - Number(Boolean(a.primaryImage)));
  }, [items, brandFilter, sort]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  };

  const switchTab = (next) => {
    setItems(null);
    setBrandFilter('all');
    setSearchParams(next === 'phones' ? {} : { tab: next }, { replace: true });
    if (next === 'refurbished' && sort === 'featured') setSort('newest');
  };

  const toggleWishlist = async (e, product) => {
    e.stopPropagation();
    const key = `${product.itemType}:${product.id}`;
    try {
      const wasWished = wishlistKeys.has(key);
      const list = wasWished
        ? await shopService.removeWishlist({ itemType: product.itemType, refId: product.id })
        : await shopService.addWishlist({ itemType: product.itemType, refId: product.id, variant: product.variant || '' });
      setWishlistKeys(new Set(list.map((w) => `${w.itemType}:${w.refId}`)));
      showToast(wasWished ? 'Removed from wishlist' : 'Saved to wishlist');
    } catch {
      showToast('Could not update wishlist');
    }
  };

  const quickAddCart = async (e, product) => {
    e.stopPropagation();
    const picked = pickDefaultVariant(product);
    const remaining = getRemainingStock(product, picked, cartQtyMap);
    if (!product.inStock || picked.price <= 0 || remaining <= 0 || busyId === product.id) return;

    const sourceEl = e.currentTarget.closest('article')?.querySelector('[data-product-img]');
    const thumbUrl = shopImageUrl(product.primaryImage);

    setBusyId(product.id);
    try {
      const cart = await shopService.addToCart({
        itemType: product.itemType,
        refId: product.id,
        variant: picked.variant,
        color: picked.color,
        qty: 1,
      });
      // Only animate & open the cart dock after the server confirms the item was added
      applyCartSnapshot(cart);
      setDockDismissed(false);
      setLastSubtitle(formatTitle(product.name));
      launchFly(sourceEl, thumbUrl);
      setAddedId(product.id);
      setTimeout(() => setAddedId((prev) => (prev === product.id ? null : prev)), 1200);
    } catch (err) {
      showToast(err.message || 'Could not add to cart');
      shopService.getCart().then(applyCartSnapshot).catch(() => {});
    } finally {
      setBusyId(null);
    }
  };

  const detailPath = (product) =>
    `/product/${product.itemType === 'refurbished' ? 'refurbished' : 'product'}/${product.id}`;

  const EmptyIcon = TABS.find((t) => t.id === activeTab)?.icon ?? Smartphone;
  const trust = TRUST_NOTES[activeTab] ?? TRUST_NOTES.phones;
  const TrustIcon = trust.icon;

  const showCartBar = cartCount > 0 && !dockDismissed;

  return (
    <div className={`flex-1 flex flex-col bg-[#F7F3EF] w-full min-w-0 max-w-full overflow-x-hidden ${showCartBar ? 'pb-28' : 'pb-6'}`}>
      {/* Polished Brand Header (#b55b1f) */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#c06526] via-[#b55b1f] to-[#8c4113] text-white px-4 pt-4 pb-3.5 space-y-3 shadow-[0_8px_24px_-8px_rgba(140,65,19,0.45)]">
        {/* Soft ambient glow */}
        <div
          className="pointer-events-none absolute -top-12 -right-10 w-36 h-36 rounded-full bg-white/10 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[18px] font-bold tracking-tight leading-none">Sundhamata Store</h1>
            <p className="text-[11px] text-amber-50/85 mt-1 truncate">
              Official store · Genuine mobiles &amp; accessories
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/cart')}
            className="relative w-10 h-10 rounded-full bg-white/18 hover:bg-white/28 border border-white/25 backdrop-blur-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            aria-label="Open cart"
          >
            <ShoppingCart className={`w-[18px] h-[18px] transition-transform ${bagPulse ? 'scale-125' : 'scale-100'}`} />
            {cartCount > 0 && (
              <span className={`absolute -top-1 -right-1 min-w-[19px] h-[19px] px-1 rounded-full bg-white text-[#b55b1f] text-[10px] font-black flex items-center justify-center tabular-nums shadow-sm transition-transform ${bagPulse ? 'scale-125' : 'scale-100'}`}>
                {cartCount}
              </span>
            )}
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search iPhone, Samsung, earbuds..."
            className="w-full pl-10 pr-9 py-2.5 rounded-full bg-white text-[12.5px] text-stone-900 placeholder:text-stone-400 focus:outline-hidden focus:ring-2 focus:ring-amber-200/80 shadow-[0_3px_10px_rgba(0,0,0,0.08)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-stone-400 hover:text-stone-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Primary Category Switcher */}
      <div className="bg-white border-b border-stone-200/60 px-3 pt-2.5 pb-2 space-y-2 sticky top-0 z-10 shadow-[0_1px_0_rgba(0,0,0,0.02)]">
        <div className="grid grid-cols-4 gap-1.5">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchTab(id)}
                className={`py-2 px-1 rounded-xl text-[10.5px] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                  active
                    ? 'bg-[#b55b1f] text-white shadow-[0_4px_12px_-3px_rgba(181,91,31,0.5)]'
                    : 'bg-stone-50 text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-[#b55b1f]'}`} />
                <span className="leading-none truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Store Trust Strip */}
        <div className="flex items-center justify-center gap-1.5 text-[10px] font-medium text-emerald-800 bg-emerald-50/80 border border-emerald-200/50 rounded-lg py-1 px-2">
          <TrustIcon className="w-3 h-3 text-emerald-700 shrink-0" />
          <span className="truncate">{trust.text}</span>
        </div>
      </div>

      {/* Brand Chips (or Grade Chips on Refurbished) + Sort Row */}
      <div className="px-3.5 pt-3 pb-2 space-y-2">
        {activeTab === 'refurbished' ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {['all', 'A', 'B', 'C'].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGrade(g)}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    grade === g
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50'
                  }`}
                >
                  {g === 'all' ? 'All Grades' : `Grade ${g}`}
                </button>
              ))}
            </div>
            <div className="relative flex items-center shrink-0">
              <ArrowUpDown className="w-3 h-3 text-stone-400 absolute left-2 pointer-events-none" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort products"
                className="pl-6 pr-5 py-1 rounded-full bg-white ring-1 ring-stone-200 text-stone-700 font-semibold text-[10.5px] focus:outline-hidden focus:ring-[#b55b1f] cursor-pointer"
              >
                <option value="newest">Newest</option>
                <option value="price_asc">Low → High</option>
                <option value="price_desc">High → Low</option>
              </select>
            </div>
          </div>
        ) : (
          <>
            {brandChips.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 pb-0.5">
                <button
                  type="button"
                  onClick={() => setBrandFilter('all')}
                  className={`px-3 py-1 rounded-full text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    brandFilter === 'all'
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50'
                  }`}
                >
                  All Brands
                </button>
                {brandChips.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setBrandFilter(b.key)}
                    className={`px-3 py-1 rounded-full text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      brandFilter === b.key
                        ? 'bg-stone-900 text-white'
                        : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-stone-500 font-medium">
                {visibleItems ? (
                  <>
                    Showing <strong className="text-stone-900 tabular-nums">{visibleItems.length}</strong>{' '}
                    {visibleItems.length === 1 ? 'item' : 'items'}
                  </>
                ) : (
                  'Loading...'
                )}
              </span>

              <div className="relative flex items-center shrink-0">
                <ArrowUpDown className="w-3 h-3 text-stone-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="Sort products"
                  className="pl-7 pr-6 py-1 rounded-full bg-white ring-1 ring-stone-200 text-stone-700 font-semibold text-[10.5px] focus:outline-hidden focus:ring-[#b55b1f] cursor-pointer"
                >
                  <option value="featured">Featured</option>
                  <option value="newest">Newest</option>
                  <option value="price_asc">Low → High</option>
                  <option value="price_desc">High → Low</option>
                </select>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Product Grid */}
      <div className="px-3.5 pt-0.5">
        {!visibleItems && (
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-2xl overflow-hidden ring-1 ring-stone-900/5">
                <div className="aspect-square bg-stone-100 animate-pulse" />
                <div className="p-3 space-y-2">
                  <div className="h-2.5 w-1/3 rounded bg-stone-100 animate-pulse" />
                  <div className="h-3.5 w-4/5 rounded bg-stone-100 animate-pulse" />
                  <div className="h-6 w-full rounded-lg bg-stone-100 animate-pulse mt-2" />
                </div>
              </div>
            ))}
          </div>
        )}

        {visibleItems?.length === 0 && (
          <div className="bg-white rounded-2xl ring-1 ring-stone-900/5 p-8 text-center space-y-3 shadow-2xs mt-2">
            <div className="w-12 h-12 rounded-2xl bg-[#b55b1f]/10 text-[#b55b1f] mx-auto flex items-center justify-center">
              <EmptyIcon className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-stone-900">No items match your filter</p>
              <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
                Looking for a specific model? Send an inquiry and our store will arrange it for you.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {brandFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setBrandFilter('all')}
                  className="px-4 py-2 rounded-xl ring-1 ring-stone-300 text-stone-700 text-xs font-semibold cursor-pointer"
                >
                  Clear Filter
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(`/inquiry?type=${activeTab === 'accessories' ? 'accessories' : 'mobile'}`)}
                className="px-4 py-2 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Send Inquiry
              </button>
            </div>
          </div>
        )}

        {visibleItems?.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {visibleItems.map((p) => {
              const img = shopImageUrl(p.primaryImage);
              const wished = wishlistKeys.has(`${p.itemType}:${p.id}`);
              const brandLabel = formatBrand(p.brand);
              const titleLabel = formatTitle(p.name);
              const picked = pickDefaultVariant(p);
              const metaText = formatMeta(picked.variant, picked.color);
              const inCartQty = getCartQtyForSelection(p.itemType, p.id, picked.variant, picked.color, cartQtyMap);
              const remainingQty = getRemainingStock(p, picked, cartQtyMap);
              const isOutOfStock = !p.inStock || (p.trackStock !== false && picked.stockQty <= 0 && p.itemType !== 'refurbished');
              const isMaxInCart = !isOutOfStock && remainingQty <= 0;
              const isUnavailable = isOutOfStock || isMaxInCart;
              const badgeLabel = isOutOfStock
                ? 'Out of Stock'
                : p.itemType === 'refurbished'
                  ? 'In Your Cart'
                  : `All ${picked.stockQty} in Cart`;
              const isBusy = busyId === p.id;
              const isAdded = addedId === p.id;

              return (
                <article
                  key={`${p.itemType}-${p.id}`}
                  onClick={() => navigate(detailPath(p))}
                  className="group bg-white rounded-2xl ring-1 ring-stone-900/[0.06] shadow-[0_2px_10px_-4px_rgba(28,25,23,0.08)] hover:shadow-[0_10px_24px_-8px_rgba(28,25,23,0.16)] overflow-hidden flex flex-col cursor-pointer active:scale-[0.985] transition-all"
                >
                  {/* Full-Bleed Clean Image Stage (no nested borders!) */}
                  <div data-product-img className="relative aspect-[1/1] bg-white flex items-center justify-center overflow-hidden">
                    <div
                      className={`w-full h-full flex items-center justify-center transition-all duration-300 ${
                        isUnavailable ? 'blur-[3px] grayscale-[45%] opacity-60 scale-105' : ''
                      }`}
                    >
                      {img ? (
                        <img
                          src={img}
                          alt={titleLabel}
                          loading="lazy"
                          className={`w-full h-full object-contain p-3 mix-blend-multiply transition-transform duration-300 ${
                            !isUnavailable ? 'group-hover:scale-[1.04]' : ''
                          }`}
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#FBF6F1] via-[#F7EFE7] to-[#F3E7DB] flex flex-col items-center justify-center gap-1.5 relative">
                          <span className="text-[22px] font-black tracking-tight text-[#b55b1f]/18 uppercase select-none">
                            {brandLabel || 'STORE'}
                          </span>
                          <EmptyIcon className="w-6 h-6 text-[#b55b1f]/45" />
                        </div>
                      )}
                    </div>

                    {/* Centered Out of Stock / Max in Cart Overlay */}
                    {isUnavailable && (
                      <div className="absolute inset-0 bg-stone-900/15 flex items-center justify-center pointer-events-none">
                        <span className="px-3 py-1 rounded-full bg-stone-900/85 text-white text-[9.5px] font-extrabold tracking-wider uppercase shadow-md backdrop-blur-xs text-center leading-tight">
                          {badgeLabel}
                        </span>
                      </div>
                    )}

                    {/* Wishlist Heart */}
                    <button
                      type="button"
                      onClick={(e) => toggleWishlist(e, p)}
                      aria-label={wished ? 'Remove from wishlist' : 'Save to wishlist'}
                      className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-white/95 ring-1 ring-stone-900/8 flex items-center justify-center cursor-pointer shadow-xs active:scale-90 transition-transform"
                    >
                      <Heart className={`w-3.5 h-3.5 ${wished ? 'fill-rose-500 text-rose-500' : 'text-stone-400'}`} />
                    </button>

                    {/* Top-left Discount or Featured Pill */}
                    {p.discountPercent > 0 ? (
                      <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[9px] font-bold shadow-xs">
                        {p.discountPercent}% OFF
                      </span>
                    ) : p.isFeatured && p.itemType !== 'refurbished' ? (
                      <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full bg-[#b55b1f] text-white text-[9px] font-bold inline-flex items-center gap-0.5 shadow-xs">
                        <Sparkles className="w-2.5 h-2.5" /> Popular
                      </span>
                    ) : null}

                    {/* Bottom-left Refurbished Grade */}
                    {p.itemType === 'refurbished' && (
                      <span className="absolute bottom-2 left-2 z-10 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[9.5px] font-bold shadow-xs">
                        Grade {p.grade}
                      </span>
                    )}
                  </div>

                  {/* Card Info */}
                  <div className={`p-2.5 pt-2 border-t border-stone-100/90 flex-1 flex flex-col justify-between gap-2.5 ${isUnavailable ? 'opacity-70' : ''}`}>
                    <div className="min-w-0">
                      {brandLabel && (
                        <span className="block text-[9.5px] font-bold uppercase tracking-[0.06em] text-[#b55b1f] truncate">
                          {brandLabel}
                        </span>
                      )}
                      <h2 className="text-[12.5px] font-bold text-stone-900 line-clamp-2 leading-[1.3] mt-0.5">
                        {titleLabel}
                      </h2>
                      {metaText && (
                        <p className="text-[10px] text-stone-500 font-medium truncate mt-0.5">
                          {metaText}
                        </p>
                      )}
                    </div>

                    {/* Balanced Price + Compact "+ Add" Row */}
                    <div className="flex items-end justify-between gap-1.5 pt-0.5">
                      <div className="min-w-0">
                        <span className="block text-[14px] font-black text-stone-900 tabular-nums tracking-tight leading-none">
                          {p.price > 0 ? formatINR(p.price) : 'Ask'}
                        </span>
                        {p.mrp && p.mrp > p.price && (
                          <span className="block text-[9.5px] text-stone-400 line-through tabular-nums mt-0.5 leading-none">
                            {formatINR(p.mrp)}
                          </span>
                        )}
                      </div>

                      {isUnavailable ? (
                        <span
                          className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-stone-200/90 text-stone-500 shrink-0 select-none"
                          aria-label={`${titleLabel} is ${badgeLabel.toLowerCase()}`}
                        >
                          {isOutOfStock ? 'Out' : p.itemType === 'refurbished' ? 'In Cart' : `Max ${inCartQty}`}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={p.price <= 0 || isBusy}
                          onClick={(e) => quickAddCart(e, p)}
                          aria-label={`Add ${titleLabel} to cart`}
                          className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all shrink-0 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                            isAdded
                              ? 'bg-emerald-700 text-white'
                              : 'bg-[#b55b1f] hover:bg-[#964917] text-white shadow-[0_2px_8px_-2px_rgba(181,91,31,0.55)]'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="w-3 h-3 stroke-[3]" /> Added
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3 stroke-[3]" /> Add
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <FlyToCartLayer flyingItems={flyingItems} />

      <FloatingCartBar
        show={showCartBar}
        dockRef={dockRef}
        bagPulse={bagPulse}
        count={cartCount}
        subtotal={cartSubtotal}
        thumbnails={cartThumbs}
        subtitle={lastSubtitle}
        onDismiss={() => setDockDismissed(true)}
      />

      {toast && (
        <div className={`fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-medium shadow-lg ${showCartBar ? 'bottom-36' : 'bottom-24'}`}>
          {toast}
        </div>
      )}
    </div>
  );
};

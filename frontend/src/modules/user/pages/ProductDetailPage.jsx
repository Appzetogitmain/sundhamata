import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Heart,
  HelpCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  getCachedCartCount,
  shopImageUrl,
  shopService,
  subscribeCartCount,
} from '../../../services/shopService';
import { describeDiscount, describeMinimum, offerService } from '../../../services/offerService';
import { formatINR } from '../../../utils/formatters';

const norm = (val) => String(val ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export const ProductDetailPage = () => {
  const { kind, id } = useParams();
  const navigate = useNavigate();
  const isRefurbished = kind === 'refurbished';
  const galleryRef = useRef(null);
  const heroBoxRef = useRef(null);
  const cartDockRef = useRef(null);
  const flyTimerRef = useRef(null);
  const pulseTimerRef = useRef(null);

  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  const [activeImg, setActiveImg] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [wished, setWished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [cartCount, setCartCount] = useState(() => getCachedCartCount());
  const [cartSubtotal, setCartSubtotal] = useState(0);
  const [showCartDock, setShowCartDock] = useState(false);
  const [lastAdded, setLastAdded] = useState(null);
  const [flyingItem, setFlyingItem] = useState(null);
  const [bagPulse, setBagPulse] = useState(false);
  const [offersOpen, setOffersOpen] = useState(true);
  const [activeCoupons, setActiveCoupons] = useState([]);
  const [similarItems, setSimilarItems] = useState([]);

  useEffect(() => subscribeCartCount(setCartCount), []);

  useEffect(() => {
    return () => {
      if (flyTimerRef.current) clearTimeout(flyTimerRef.current);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    window.scrollTo({ top: 0, behavior: 'auto' });

    const req = isRefurbished ? shopService.getRefurbished(id) : shopService.getProduct(id);
    req
      .then((p) => {
        if (!active) return;
        setError('');
        setProduct(p);
        setActiveImg(0);
        if (galleryRef.current) galleryRef.current.scrollTo({ left: 0, behavior: 'auto' });

        if (!isRefurbished && p.variantPricing?.length > 0) {
          const trackStock = p.trackStock !== false;
          const initialRow =
            p.variantPricing.find((vp) => !trackStock || (Number(vp.stockQty) || 0) > 0) ??
            p.variantPricing[0];
          setSelectedVariant(initialRow.variant ?? '');
          setSelectedColor(initialRow.color ?? '');
        } else {
          setSelectedVariant(p.variant || p.variants?.[0] || '');
          setSelectedColor(p.color || p.colors?.[0] || '');
        }

        // Load real Similar Products (prioritizing same brand, excluding current item)
        const similarReq = isRefurbished
          ? shopService.listRefurbished({ limit: 12 })
          : shopService.listProducts({ category: p.category || 'phones', limit: 12 });
        similarReq
          .then((res) => {
            if (!active) return;
            const others = (res?.items ?? []).filter((item) => item.id !== p.id);
            const pBrand = norm(p.brand);
            others.sort((a, b) => {
              const aSame = pBrand && norm(a.brand) === pBrand ? 1 : 0;
              const bSame = pBrand && norm(b.brand) === pBrand ? 1 : 0;
              return bSame - aSame;
            });
            setSimilarItems(others.slice(0, 10));
          })
          .catch(() => active && setSimilarItems([]));
      })
      .catch((err) => active && setError(err.message || 'Product not found'));

    shopService
      .listWishlist()
      .then((list) => {
        if (!active) return;
        const type = isRefurbished ? 'refurbished' : 'product';
        setWished(list.some((w) => w.itemType === type && w.refId === id));
      })
      .catch(() => {});

    shopService
      .getCart()
      .then((cart) => {
        if (!active) return;
        setCartSubtotal(Number(cart?.subtotal) || 0);
      })
      .catch(() => {});

    offerService
      .listCoupons()
      .then((items) => {
        if (!active) return;
        setActiveCoupons((items ?? []).filter((c) => c.status === 'active').slice(0, 5));
      })
      .catch(() => active && setActiveCoupons([]));

    return () => {
      active = false;
    };
  }, [id, isRefurbished]);

  const scrollToSlide = (idx) => {
    setActiveImg(idx);
    const el = galleryRef.current;
    if (!el) return;
    el.scrollTo({ left: el.clientWidth * idx, behavior: 'smooth' });
  };

  const resetGallery = () => {
    setActiveImg(0);
    if (galleryRef.current) galleryRef.current.scrollTo({ left: 0, behavior: 'auto' });
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  const copyCoupon = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Copied ${code}!`);
    } catch {
      showToast(`Code: ${code}`);
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: product?.name || 'Sundhamata Mobile', url });
        return;
      } catch {
        // Cancelled or unsupported; fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied!');
    } catch {
      showToast('Copy the URL to share');
    }
  };

  const handleToggleWishlist = async () => {
    if (!product) return;
    try {
      if (wished) {
        await shopService.removeWishlist({ itemType: product.itemType, refId: product.id });
        setWished(false);
        showToast('Removed from wishlist');
      } else {
        await shopService.addWishlist({
          itemType: product.itemType,
          refId: product.id,
          variant: selectedVariant,
          color: selectedColor,
        });
        setWished(true);
        showToast('Saved to wishlist');
      }
    } catch {
      showToast('Could not update wishlist');
    }
  };

  const vpRows = !isRefurbished ? (product?.variantPricing ?? []) : [];
  const hasVariantPricing = vpRows.length > 0;
  const trackStock = product?.trackStock !== false;
  const findComboRow = (variant, color) =>
    vpRows.find((vp) => norm(vp.variant) === norm(variant) && norm(vp.color) === norm(color)) ?? null;

  const vpMatch = hasVariantPricing ? findComboRow(selectedVariant, selectedColor) : null;
  const displayPrice = product
    ? hasVariantPricing
      ? vpMatch
        ? vpMatch.price
        : 0
      : product.price
    : 0;
  const displayMrp = product
    ? hasVariantPricing
      ? vpMatch
        ? (vpMatch.mrp ?? product.mrp)
        : null
      : product.mrp
    : null;
  const displayDiscount =
    displayMrp && displayPrice && displayMrp > displayPrice
      ? Math.round(((displayMrp - displayPrice) / displayMrp) * 100)
      : null;
  const displayStockQty = product
    ? hasVariantPricing
      ? vpMatch
        ? Number(vpMatch.stockQty) || 0
        : 0
      : (product.stockQty ?? 0)
    : 0;
  const displayInStock = product
    ? hasVariantPricing
      ? Boolean(vpMatch) && (!trackStock || displayStockQty > 0)
      : Boolean(product.inStock)
    : false;

  const triggerFlyToBag = (imgUrl) => {
    const heroRect = heroBoxRef.current?.getBoundingClientRect();
    const dockRect = cartDockRef.current?.getBoundingClientRect();
    const size = 76;
    const startX = heroRect ? heroRect.left + heroRect.width / 2 - size / 2 : window.innerWidth / 2 - size / 2;
    const startY = heroRect ? heroRect.top + heroRect.height / 2 - size / 2 : 180;
    // Land directly on the floating cart bar thumbnail just above the BottomNav
    const shellLeft = Math.max(0, (window.innerWidth - Math.min(window.innerWidth, 448)) / 2);
    const endX = dockRect ? dockRect.left + 12 : shellLeft + 24;
    const endY = dockRect ? dockRect.top + 4 : window.innerHeight - 138;

    if (flyTimerRef.current) clearTimeout(flyTimerRef.current);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);

    setFlyingItem({
      id: Date.now(),
      imgUrl,
      startX,
      startY,
      midX: startX + (endX - startX) * 0.42,
      midY: Math.min(startY, endY) - 36,
      endX,
      endY,
    });

    flyTimerRef.current = setTimeout(() => {
      setFlyingItem(null);
      setBagPulse(true);
      pulseTimerRef.current = setTimeout(() => setBagPulse(false), 420);
    }, 640);
  };

  const handleAddToCart = async () => {
    if (!product || !displayInStock || displayPrice <= 0) return;
    const currentGallery = (() => {
      if (isRefurbished) return product.images?.length ? product.images : [];
      const entry = (product.colorImages ?? []).find((c) => norm(c.colorKey || c.color) === norm(selectedColor));
      return entry?.images?.length ? entry.images : (product.images ?? []);
    })();
    const thumbUrl = shopImageUrl(currentGallery[activeImg] || currentGallery[0] || product.primaryImage);

    // Reveal the floating cart dock immediately and launch fly-to-bag motion
    setLastAdded({
      name: product.name,
      variant: selectedVariant,
      color: selectedColor,
      price: displayPrice,
      thumbUrl,
    });
    setShowCartDock(true);
    triggerFlyToBag(thumbUrl);

    setBusy(true);
    try {
      const cart = await shopService.addToCart({
        itemType: product.itemType,
        refId: product.id,
        variant: selectedVariant,
        color: selectedColor,
        qty: 1,
      });
      setCartSubtotal(Number(cart?.subtotal) || displayPrice);
    } catch (err) {
      showToast(err.message || 'Could not add to cart');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectColor = (c) => {
    // Variant stays strictly locked — only update color within the selected variant
    setSelectedColor(c);
    resetGallery();
  };

  const handleSelectVariantCapsule = (v) => {
    setSelectedVariant(v);
    if (!hasVariantPricing) return;
    const rowsForVariant = vpRows.filter((vp) => norm(vp.variant) === norm(v));
    if (rowsForVariant.some((vp) => norm(vp.color) === norm(selectedColor))) return;
    const preferred =
      rowsForVariant.find((vp) => !trackStock || (Number(vp.stockQty) || 0) > 0) ?? rowsForVariant[0];
    if (preferred) {
      setSelectedColor(preferred.color ?? '');
      resetGallery();
    }
  };

  if (error) {
    return (
      <div className="flex-1 flex flex-col bg-[#FFFBF7] min-h-screen">
        <header className="bg-[#b55b1f] text-white px-4 py-3 flex items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} className="p-1 cursor-pointer" aria-label="Go back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold">Product Details</span>
        </header>
        <div className="p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-stone-800">{error}</p>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="px-4 py-2 rounded-xl bg-[#b55b1f] text-white text-xs font-semibold cursor-pointer"
          >
            Browse Store
          </button>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="flex-1 flex flex-col bg-[#FFFBF7] min-h-screen">
        <header className="bg-[#b55b1f] text-white px-4 py-3 flex items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} className="p-1 cursor-pointer" aria-label="Go back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold">Product Details</span>
        </header>
        <div className="p-5 space-y-4">
          <div className="h-72 rounded-2xl bg-stone-100 animate-pulse" />
          <div className="h-6 w-2/3 rounded bg-stone-100 animate-pulse" />
          <div className="h-8 w-1/2 rounded bg-stone-100 animate-pulse" />
        </div>
      </div>
    );
  }

  const defaultImages = product.images?.length ? product.images : [];
  const colorImagesList = !isRefurbished ? (product.colorImages ?? []) : [];
  const getColorGallery = (colorName) => {
    const entry = colorImagesList.find((c) => norm(c.colorKey || c.color) === norm(colorName));
    return entry?.images?.length ? entry.images : defaultImages;
  };
  const galleryImages = getColorGallery(selectedColor);

  const specSummary = [selectedColor || product.color, selectedVariant || product.variant].filter(Boolean);
  const fullTitle = isRefurbished
    ? `${product.brand} ${product.model} (Refurbished)`
    : specSummary.length
      ? `${product.name} (${specSummary.join(', ')})`
      : product.name;

  const storeLink = product.brandId
    ? `/shop?brandId=${encodeURIComponent(product.brandId)}`
    : '/shop';
  const similarMoreLink = isRefurbished
    ? '/shop?tab=refurbished'
    : `/shop?category=${encodeURIComponent(product.category || 'phones')}`;

  // Strict parent -> child: ONLY colors that exist for the currently selected variant are shown
  const colorsForVariant = (() => {
    if (isRefurbished) return [];
    if (!hasVariantPricing) return product.colors ?? [];
    const seen = new Set();
    const out = [];
    for (const vp of vpRows) {
      if (norm(vp.variant) !== norm(selectedVariant)) continue;
      const c = String(vp.color ?? '').trim();
      const key = norm(c);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out;
  })();

  const variantCapsules = !isRefurbished
    ? (product.variants ?? []).map((v) => {
        if (!hasVariantPricing) {
          return {
            variant: v,
            price: product.price,
            mrp: product.mrp,
            discount: product.discountPercent,
            isSelected: selectedVariant === v,
            outOfStock: !product.inStock,
          };
        }
        const rowsForVariant = vpRows.filter((vp) => norm(vp.variant) === norm(v));
        const forCurrentColor = findComboRow(v, selectedColor);
        const inStockRows = rowsForVariant.filter((vp) => !trackStock || (Number(vp.stockQty) || 0) > 0);
        const bestRow =
          forCurrentColor ??
          (inStockRows.length ? inStockRows : rowsForVariant).reduce(
            (min, r) => (!min || (Number(r.price) || 0) < (Number(min.price) || 0) ? r : min),
            null
          );
        const price = bestRow ? Number(bestRow.price) || 0 : 0;
        const mrp = bestRow ? (bestRow.mrp ?? product.mrp) : null;
        const discount =
          mrp && price && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : null;
        const allSoldOut = rowsForVariant.length > 0 && trackStock && inStockRows.length === 0;
        return {
          variant: v,
          price,
          mrp,
          discount,
          isSelected: norm(selectedVariant) === norm(v),
          outOfStock: allSoldOut,
        };
      })
    : [];

  const trustBadges = isRefurbished
    ? [
        { icon: Sparkles, label: `Grade ${product.grade}\nCondition` },
        { icon: ShieldCheck, label: `${product.warrantyMonths || 0} Months\nWarranty` },
        { icon: BadgeCheck, label: `Quality Tested\n(${product.passedChecks}/${product.totalChecks})` },
        { icon: CheckCircle2, label: '100%\nFunctional' },
      ]
    : [
        { icon: BadgeCheck, label: '100%\nGenuine' },
        { icon: ShieldCheck, label: `${product.warrantyMonths || 0} Months\nWarranty` },
        { icon: Store, label: 'GST Bill\nIncluded' },
        { icon: CheckCircle2, label: displayInStock ? 'In Stock\nReady' : 'Out of\nStock' },
      ];

  const quickSpecs = [
    product.brand ? { label: 'Brand', value: product.brand } : null,
    product.model ? { label: 'Model', value: product.model } : null,
    selectedVariant || product.variant ? { label: 'Variant', value: selectedVariant || product.variant } : null,
    selectedColor || product.color ? { label: 'Color', value: selectedColor || product.color } : null,
    isRefurbished && product.gradeLabel ? { label: 'Condition', value: product.gradeLabel } : null,
    isRefurbished && product.batteryHealth != null ? { label: 'Battery Health', value: `${product.batteryHealth}%` } : null,
    { label: 'Warranty', value: product.warrantyMonths ? `${product.warrantyMonths} Months` : 'Store Support' },
    { label: 'Availability', value: displayInStock ? 'In Stock' : 'Out of Stock' },
  ].filter(Boolean);

  return (
    <div className={`flex-1 flex flex-col bg-[#FFFBF7] w-full min-w-0 max-w-full ${showCartDock ? 'pb-44' : 'pb-28'}`}>
      {/* Top Header Bar (Sundhamata Brand Orange) */}
      <header className="sticky top-0 z-30 bg-[#b55b1f] text-white px-3 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            aria-label="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[15px] font-bold truncate">Product Details</h1>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleWishlist}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            aria-label="Toggle wishlist"
          >
            <Heart className={`w-5 h-5 ${wished ? 'fill-white text-white' : 'text-white'}`} />
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            aria-label="Share product"
          >
            <Share2 className="w-5 h-5" />
          </button>
          <Link
            to="/cart"
            className="relative p-1.5 rounded-full hover:bg-white/15"
            aria-label="Open cart"
          >
            <ShoppingCart className={`w-5 h-5 transition-transform ${bagPulse ? 'scale-125' : 'scale-100'}`} />
            {cartCount > 0 && (
              <span className="absolute top-0 right-0 min-w-[16px] h-4 px-1 rounded-full bg-white text-[#b55b1f] text-[9.5px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Link>
        </div>
      </header>

      {/* 1. Swipeable Hero Image Carousel + Pagination Dots */}
      <section className="bg-white border-b border-stone-100 pb-3">
        <div ref={heroBoxRef} className="relative">
          {galleryImages.length > 0 ? (
            <div
              ref={galleryRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                if (!el.clientWidth) return;
                const idx = Math.round(el.scrollLeft / el.clientWidth);
                if (idx !== activeImg && idx >= 0 && idx < galleryImages.length) setActiveImg(idx);
              }}
              className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {galleryImages.map((path, idx) => (
                <div
                  key={`${selectedColor}-${path}`}
                  className="w-full shrink-0 snap-center h-72 sm:h-80 flex items-center justify-center bg-white px-4 py-4"
                >
                  <img
                    src={shopImageUrl(path)}
                    alt={`${product.name} ${selectedColor || ''} view ${idx + 1}`}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center bg-stone-50">
              <Smartphone className="w-20 h-20 text-stone-200" />
            </div>
          )}

          {/* Floating Genuine / Grade / Out of Stock Pill */}
          {isRefurbished ? (
            <span className="absolute bottom-3 left-3 px-3 py-1 rounded-lg bg-[#4D9E11] text-white text-[11px] font-bold shadow-sm">
              Grade {product.grade} {product.grade === 'A' ? 'Like New' : product.grade === 'B' ? 'Good' : 'Fair'}
            </span>
          ) : (
            <span
              className={`absolute bottom-3 left-3 px-2.5 py-1 rounded-lg text-white text-[10.5px] font-bold shadow-sm ${
                displayInStock ? 'bg-[#4D9E11]' : 'bg-stone-700'
              }`}
            >
              {displayInStock ? '100% Genuine' : 'Out of Stock'}
            </span>
          )}

          {galleryImages.length > 1 && (
            <span className="absolute bottom-3 right-3 px-2 py-0.5 rounded-full bg-stone-900/70 text-white text-[10px] font-bold tabular-nums">
              {activeImg + 1}/{galleryImages.length}
            </span>
          )}
        </div>

        {/* Pagination Dots */}
        {galleryImages.length > 1 && (
          <div className="flex items-center justify-center gap-1.5 pt-2">
            {galleryImages.map((path, idx) => (
              <button
                key={path}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={`View image ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  activeImg === idx ? 'w-5 bg-[#b55b1f]' : 'w-1.5 bg-stone-300'
                }`}
              />
            ))}
          </div>
        )}
      </section>

      <div className="space-y-2.5">
        {/* 2. Variants, Colors, Title, Price & Action Buttons Card */}
        <section className="bg-white px-4 pt-4 pb-5 space-y-4 border-b border-stone-100">
          {/* Variant Price Capsules (master selector — changing Variant updates available Colors below) */}
          {!isRefurbished && variantCapsules.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] text-stone-600">
                Variant: <strong className="text-stone-900 font-bold">{selectedVariant}</strong>
              </p>
              <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {variantCapsules.map((cap) => (
                  <button
                    key={cap.variant}
                    type="button"
                    onClick={() => handleSelectVariantCapsule(cap.variant)}
                    className={`min-w-[128px] max-w-[170px] shrink-0 rounded-xl p-3 text-left cursor-pointer transition-all flex flex-col justify-start gap-1.5 ${
                      cap.isSelected
                        ? 'border-2 border-[#b55b1f] bg-orange-50/40 shadow-xs'
                        : 'border border-stone-200 bg-white hover:border-stone-400'
                    } ${cap.outOfStock ? 'opacity-60' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-stone-900 truncate">{cap.variant}</span>
                      {cap.outOfStock && (
                        <span className="text-[9px] font-bold text-rose-600 shrink-0">Out</span>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      {cap.discount > 0 && cap.mrp && (
                        <div className="flex items-center gap-1 text-[10.5px] leading-none">
                          <span className="font-bold text-[#4D9E11] inline-flex items-center">
                            <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
                            {cap.discount}%
                          </span>
                          <span className="text-stone-400 line-through tabular-nums">{formatINR(cap.mrp)}</span>
                        </div>
                      )}
                      <p className="text-sm font-black text-stone-900 tabular-nums leading-tight">
                        {cap.price > 0 ? formatINR(cap.price) : '—'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Selected Color Thumbnail Swatches (strictly filtered to colors available in the selected Variant) */}
          {!isRefurbished && colorsForVariant.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] text-stone-600">
                Selected Color: <strong className="text-stone-900 font-bold">{selectedColor}</strong>
              </p>
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {colorsForVariant.map((c) => {
                  const isSelected = norm(selectedColor) === norm(c);
                  const swatchPath = getColorGallery(c)[0] || product.primaryImage;
                  const swatchUrl = shopImageUrl(swatchPath);
                  const combo = hasVariantPricing ? findComboRow(selectedVariant, c) : null;
                  const colorOutOfStock =
                    hasVariantPricing &&
                    Boolean(combo) &&
                    trackStock &&
                    (Number(combo.stockQty) || 0) <= 0;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => handleSelectColor(c)}
                      aria-label={`Select color ${c}`}
                      title={colorOutOfStock ? `${c} (Out of stock)` : c}
                      className={`relative w-16 h-16 rounded-xl p-1.5 bg-white shrink-0 flex items-center justify-center cursor-pointer transition-all ${
                        isSelected
                          ? 'border-2 border-[#b55b1f] ring-2 ring-orange-100 shadow-xs'
                          : 'border border-stone-200 hover:border-stone-400'
                      } ${colorOutOfStock ? 'opacity-60' : ''}`}
                    >
                      {swatchUrl ? (
                        <img src={swatchUrl} alt={c} className="w-full h-full object-contain" />
                      ) : (
                        <Smartphone className="w-6 h-6 text-stone-300" />
                      )}
                      {colorOutOfStock && (
                        <span className="absolute top-1 right-1 px-1 rounded bg-rose-600 text-white text-[7.5px] font-bold">
                          Out
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Brand, Visit Store, Dynamic Title & Price Summary */}
          <div className="space-y-2 pt-2 border-t border-stone-100">
            {product.brand && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-extrabold uppercase tracking-wide text-stone-900">{product.brand}</span>
                <Link to={storeLink} className="font-semibold text-[#b55b1f] hover:underline">
                  Visit store
                </Link>
              </div>
            )}

            <h2 className="text-[15.5px] font-semibold text-stone-900 leading-snug">{fullTitle}</h2>

            <div className="flex items-baseline flex-wrap gap-2 pt-0.5">
              {displayDiscount > 0 && (
                <span className="text-lg font-extrabold text-[#4D9E11] inline-flex items-center">
                  <ArrowDown className="w-4 h-4 stroke-[2.75]" />
                  {displayDiscount}%
                </span>
              )}
              {displayMrp && displayMrp > displayPrice && (
                <span className="text-base text-stone-400 line-through tabular-nums">
                  {formatINR(displayMrp)}
                </span>
              )}
              <span className="text-2xl font-black text-stone-900 tabular-nums">
                {displayPrice > 0 ? formatINR(displayPrice) : 'Price on Request'}
              </span>
            </div>

            <p className="text-[11px] text-stone-500">
              Inclusive of all taxes · GST invoice included
            </p>

            {!isRefurbished && displayInStock && trackStock && displayStockQty > 0 && displayStockQty <= 5 && (
              <p className="text-[11px] font-semibold text-amber-700">
                Hurry — only {displayStockQty} left for {specSummary.join(' · ') || 'this item'}!
              </p>
            )}
          </div>

          {/* Compact, Short & Professional Buy Row */}
          <div className="pt-0.5 flex items-center gap-2">
            {displayInStock && displayPrice > 0 ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAddToCart}
                  aria-label="Add to Cart"
                  title="Add to Cart"
                  className="w-10 h-9 shrink-0 rounded-lg border border-[#b55b1f] bg-white hover:bg-orange-50 text-[#b55b1f] flex items-center justify-center cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAddToCart}
                  className="h-9 px-5 rounded-lg bg-[#b55b1f] hover:bg-[#964917] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  {busy ? 'Adding...' : 'Buy Now'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => navigate(`/inquiry?type=${isRefurbished ? 'mobile&condition=refurbished' : 'mobile'}`)}
                className="h-9 px-4 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
              >
                Out of Stock — Send Inquiry
              </button>
            )}
          </div>
        </section>

        {/* 3. Offers & Exchange Card (Flipkart-style savings block using REAL store coupons & exchange flow) */}
        <section className="px-3">
          <div className="rounded-2xl border border-orange-200/80 bg-white overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setOffersOpen((v) => !v)}
              className="w-full px-4 py-3 bg-gradient-to-r from-[#b55b1f] to-[#d97724] text-white flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2 text-[13px] font-bold">
                <Tag className="w-4 h-4" />
                Offers &amp; Exchange Savings
              </span>
              {offersOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {offersOpen && (
              <div className="p-3.5 space-y-3 text-xs">
                {/* Real Phone Exchange Link */}
                <Link
                  to="/inquiry?type=mobile&mode=exchange"
                  className="flex items-center justify-between gap-3 rounded-xl border border-orange-100 bg-orange-50/60 hover:bg-orange-50 p-3 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-white border border-orange-200 text-[#b55b1f] flex items-center justify-center shrink-0">
                      <RefreshCw className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-stone-900">Exchange your old phone</p>
                      <p className="text-[11px] text-stone-600 mt-0.5">
                        Get a store trade-in quote and save on this purchase.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#b55b1f] shrink-0" />
                </Link>

                {/* Real Active Store Coupons */}
                {activeCoupons.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-stone-700">Your Active Coupons</span>
                      <Link to="/coupons" className="text-[11px] font-semibold text-[#b55b1f] hover:underline">
                        View all →
                      </Link>
                    </div>
                    <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {activeCoupons.map((c) => (
                        <div
                          key={c.id}
                          className="min-w-[180px] shrink-0 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-[#b55b1f] truncate">
                              {c.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyCoupon(c.code)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-stone-600 hover:text-[#b55b1f] cursor-pointer shrink-0"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          </div>
                          <p className="font-bold text-stone-900 text-[11.5px] leading-snug">
                            {describeDiscount(c.discount)}
                          </p>
                          <p className="text-[10px] text-stone-500">{describeMinimum(c)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <Link
                    to="/coupons"
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 hover:bg-stone-100/70 px-3 py-2.5 transition-colors"
                  >
                    <span className="text-[11.5px] font-semibold text-stone-800">
                      Check available store coupons &amp; scratch offers
                    </span>
                    <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                  </Link>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 4. Delivery, Store Pickup & Trust Guarantees */}
        <section className="bg-white px-4 py-4 space-y-4 border-y border-stone-100">
          <div className="space-y-2.5 text-xs">
            <h3 className="text-sm font-bold text-stone-900">Delivery &amp; Store Options</h3>
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-[#b55b1f] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-stone-900">Home Delivery Available</p>
                <p className="text-[11px] text-stone-500">Pay via Cash on Delivery or online with Razorpay.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Store className="w-4 h-4 text-[#4D9E11] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-stone-900">Store Pickup at Sundhamata Mobile</p>
                <p className="text-[11px] text-stone-500">Reserve online with 10% advance and pay the balance at the counter.</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-1">
            {trustBadges.map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="rounded-xl border border-stone-100 bg-stone-50/70 px-1.5 py-2.5 flex flex-col items-center text-center gap-1.5 shadow-2xs"
              >
                <Icon className="w-5 h-5 text-stone-700 stroke-[1.75]" />
                <span className="text-[10px] font-semibold text-stone-800 leading-tight whitespace-pre-line">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Quick Specs + Highlights Card */}
        <section className="bg-white px-4 py-4 space-y-4 border-y border-stone-100">
          {quickSpecs.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-stone-900">Key Specifications</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {quickSpecs.map((spec) => (
                  <div key={spec.label} className="rounded-xl border border-stone-100 bg-stone-50/70 px-3 py-2">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                      {spec.label}
                    </span>
                    <span className="block font-bold text-stone-900 mt-0.5 truncate">{spec.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <h3 className="text-sm font-bold text-stone-900">
              {isRefurbished ? "Condition & What's Included" : 'Product Highlights'}
            </h3>
            {!isRefurbished && product.shortDescription && (
              <p className="text-xs text-stone-600 leading-relaxed">{product.shortDescription}</p>
            )}
            <ul className="space-y-2">
              {(product.highlights ?? []).map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-xs text-stone-800 font-medium">
                  <span className="w-4.5 h-4.5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span className="leading-snug">{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <Link
            to="/support/new"
            className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 text-xs font-semibold text-stone-700 hover:text-[#b55b1f]"
          >
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-[#b55b1f]" />
              Have a question about this product? Contact store
            </span>
            <ChevronRight className="w-4 h-4 text-stone-400" />
          </Link>
        </section>

        {/* 6. Similar Products Carousel (REAL data from catalog/refurbished APIs) */}
        {similarItems.length > 0 && (
          <section className="bg-white px-4 py-4 space-y-3 border-y border-stone-100">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-stone-900">
                {isRefurbished ? 'Similar Refurbished Phones' : 'Similar Products'}
              </h3>
              <Link
                to={similarMoreLink}
                aria-label="View more similar products"
                className="w-7 h-7 rounded-full bg-stone-900 hover:bg-stone-800 text-white flex items-center justify-center shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="flex items-stretch gap-3 overflow-x-auto pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {similarItems.map((item) => {
                const imgUrl = shopImageUrl(item.primaryImage || item.images?.[0]);
                const targetKind = item.itemType === 'refurbished' ? 'refurbished' : 'product';
                const disc =
                  item.discountPercent ??
                  (item.mrp && item.price && item.mrp > item.price
                    ? Math.round(((item.mrp - item.price) / item.mrp) * 100)
                    : null);
                return (
                  <Link
                    key={item.id}
                    to={`/product/${targetKind}/${item.id}`}
                    className="w-40 shrink-0 snap-start rounded-2xl border border-stone-200/80 bg-white overflow-hidden flex flex-col hover:border-[#b55b1f]/60 transition-colors shadow-2xs"
                  >
                    <div className="relative aspect-square bg-stone-50/70 p-2.5 flex items-center justify-center">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={item.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Smartphone className="w-10 h-10 text-stone-200" />
                      )}
                      {isRefurbished && item.grade ? (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#4D9E11] text-white text-[9px] font-bold">
                          Grade {item.grade}
                        </span>
                      ) : item.isFeatured ? (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#b55b1f] text-white text-[9px] font-bold">
                          Featured
                        </span>
                      ) : null}
                      {!item.inStock && (
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-stone-800/85 text-white text-[9px] font-semibold">
                          Out of stock
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 space-y-1 flex-1 flex flex-col">
                      <p className="text-[11.5px] font-semibold text-stone-800 leading-snug line-clamp-2">
                        {item.name}
                      </p>
                      <div className="mt-auto space-y-0.5 pt-0.5">
                        {disc > 0 && (
                          <span className="block text-[10px] font-bold text-[#4D9E11]">
                            {disc}% OFF
                          </span>
                        )}
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          {item.mrp && item.mrp > item.price && (
                            <span className="text-[10px] text-stone-400 line-through tabular-nums">
                              {formatINR(item.mrp)}
                            </span>
                          )}
                          <span className="text-xs font-black text-stone-900 tabular-nums">
                            {item.price > 0 ? formatINR(item.price) : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Fly-to-Bag Motion Clone */}
      <AnimatePresence>
        {flyingItem && (
          <motion.div
            key={flyingItem.id}
            initial={{
              x: flyingItem.startX,
              y: flyingItem.startY,
              scale: 1,
              rotate: 0,
              opacity: 1,
            }}
            animate={{
              x: [flyingItem.startX, flyingItem.midX, flyingItem.endX],
              y: [flyingItem.startY, flyingItem.midY, flyingItem.endY],
              scale: [1, 0.72, 0.28],
              rotate: [0, -8, -14],
              opacity: [1, 1, 0.3],
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1], times: [0, 0.38, 1] }}
            className="fixed top-0 left-0 z-[70] w-[76px] h-[76px] rounded-2xl border-2 border-orange-200 bg-white shadow-2xl overflow-hidden flex items-center justify-center p-1 pointer-events-none"
          >
            {flyingItem.imgUrl ? (
              <img src={flyingItem.imgUrl} alt="" className="w-full h-full object-contain" />
            ) : (
              <ShoppingBag className="w-8 h-8 text-[#b55b1f]" />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Cart Bar Just Above Bottom Navbar (Flipkart-style) */}
      <AnimatePresence>
        {showCartDock && (
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed left-0 right-0 z-40 bottom-[calc(4.65rem+var(--app-safe-bottom))] flex justify-center pointer-events-none"
          >
            <div className="w-full max-w-md px-3">
              <div
                ref={cartDockRef}
                className="pointer-events-auto rounded-2xl bg-stone-900/95 backdrop-blur-md text-white border border-white/10 shadow-[0_12px_32px_rgba(15,32,66,0.28)] p-2.5 flex items-center gap-2.5"
              >
                <motion.div
                  animate={bagPulse ? { scale: [1, 1.22, 0.96, 1] } : { scale: 1 }}
                  transition={{ duration: 0.38 }}
                  className="relative w-10 h-10 rounded-xl bg-white p-0.5 shrink-0 flex items-center justify-center"
                >
                  {lastAdded?.thumbUrl ? (
                    <img src={lastAdded.thumbUrl} alt="" className="w-full h-full object-contain" />
                  ) : (
                    <ShoppingBag className="w-5 h-5 text-[#b55b1f]" />
                  )}
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#4D9E11] text-white flex items-center justify-center shadow-xs">
                    <Check className="w-2.5 h-2.5 stroke-[3.5]" />
                  </span>
                </motion.div>

                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-bold text-white leading-tight truncate">
                    {cartCount > 0 ? `${cartCount} ${cartCount === 1 ? 'item' : 'items'} in bag` : 'Added to bag'}
                  </p>
                  <p className="text-[11px] text-stone-300 tabular-nums truncate mt-0.5">
                    {formatINR(cartSubtotal || lastAdded?.price || 0)}
                    {lastAdded?.variant ? ` · ${lastAdded.variant}` : ''}
                  </p>
                </div>

                <Link
                  to="/cart"
                  className="h-8 px-3.5 rounded-lg bg-[#b55b1f] hover:bg-[#964917] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
                >
                  View Cart
                  <ArrowRight className="w-3 h-3" />
                </Link>

                <button
                  type="button"
                  onClick={() => setShowCartDock(false)}
                  aria-label="Hide cart bar"
                  className="p-1 text-stone-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {toast && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};

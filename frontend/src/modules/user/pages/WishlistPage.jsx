import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, ShoppingCart, Smartphone, Trash2 } from 'lucide-react';
import { shopImageUrl, shopService } from '../../../services/shopService';
import { formatINR } from '../../../utils/formatters';

export const WishlistPage = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    shopService
      .listWishlist()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  };

  const removeItem = async (w) => {
    try {
      const next = await shopService.removeWishlist({
        itemType: w.itemType,
        refId: w.refId,
        variant: w.variant || '',
      });
      setItems(next);
      showToast('Removed from wishlist');
    } catch {
      showToast('Could not remove item');
    }
  };

  const moveToCart = async (w) => {
    try {
      await shopService.addToCart({
        itemType: w.itemType,
        refId: w.refId,
        variant: w.variant || '',
        color: w.color || '',
        qty: 1,
      });
      showToast('Added to cart');
    } catch (err) {
      showToast(err.message || 'Could not add to cart');
    }
  };

  return (
    <div className="w-full min-w-0 max-w-full px-4 py-5 space-y-4 overflow-x-hidden">
      <div>
        <h1 className="text-lg font-black text-stone-900 tracking-tight">My Wishlist</h1>
        <p className="text-xs text-stone-500 mt-0.5">
          Save mobiles, refurbished phones, and accessories you love.
        </p>
      </div>

      {!items && (
        <div className="space-y-3">
          {[0, 1].map((i) => <div key={i} className="h-24 rounded-2xl bg-white border border-stone-200 animate-pulse" />)}
        </div>
      )}

      {items?.length === 0 && (
        <div className="bg-white rounded-2xl border border-stone-200/90 p-7 text-center space-y-3 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 text-[#b55b1f] mx-auto flex items-center justify-center">
            <Heart className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-stone-900">Your wishlist is empty</h2>
            <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
              Tap the heart on any mobile, refurbished phone, or accessory to save it here.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="px-4 py-2 rounded-xl bg-[#b55b1f] text-white text-xs font-bold cursor-pointer"
          >
            Browse Store
          </button>
        </div>
      )}

      {items?.length > 0 && (
        <div className="space-y-3">
          {items.map((w) => {
            const p = w.product;
            const img = shopImageUrl(p?.primaryImage);
            return (
              <div
                key={w.id}
                onClick={() => navigate(`/product/${w.itemType === 'refurbished' ? 'refurbished' : 'product'}/${p.id}`)}
                className="bg-white rounded-2xl border border-stone-200 p-3 flex gap-3 shadow-2xs cursor-pointer"
              >
                <div className="relative w-20 h-20 rounded-xl bg-stone-50 flex items-center justify-center shrink-0 overflow-hidden p-1">
                  <div
                    className={`w-full h-full flex items-center justify-center transition-all ${
                      !p.inStock ? 'blur-[2.5px] grayscale-[45%] opacity-60 scale-105' : ''
                    }`}
                  >
                    {img ? <img src={img} alt={p.name} className="w-full h-full object-contain" /> : <Smartphone className="w-7 h-7 text-stone-300" />}
                  </div>
                  {!p.inStock && (
                    <div className="absolute inset-0 bg-stone-900/15 flex items-center justify-center pointer-events-none">
                      <span className="px-1.5 py-0.5 rounded-full bg-stone-900/85 text-white text-[8px] font-extrabold tracking-wide uppercase">
                        Out
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div className={!p.inStock ? 'opacity-70' : ''}>
                    <h3 className="text-xs font-bold text-stone-900 truncate">{p.name}</h3>
                    <p className="text-[10.5px] text-stone-500 truncate">
                      {[w.variant || p.variant, w.color || p.color].filter(Boolean).join(' · ') || p.brand}
                    </p>
                    <p className="text-sm font-black text-stone-900 tabular-nums mt-0.5">{formatINR(p.price)}</p>
                  </div>
                  <div className="flex items-center gap-2 pt-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={!p.inStock}
                      onClick={() => moveToCart(w)}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#b55b1f] text-white text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <ShoppingCart className="w-3 h-3" /> {p.inStock ? 'Add to Cart' : 'Unavailable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(w)}
                      className="p-1.5 rounded-lg border border-stone-200 text-stone-400 hover:text-rose-600 cursor-pointer"
                      aria-label="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};

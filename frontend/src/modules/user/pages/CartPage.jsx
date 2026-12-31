import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, ShoppingCart, Smartphone, Trash2 } from 'lucide-react';
import { shopImageUrl, shopService } from '../../../services/shopService';
import { formatINR } from '../../../utils/formatters';

export const CartPage = () => {
  const navigate = useNavigate();
  const [cart, setCart] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    shopService
      .getCart()
      .then(setCart)
      .catch(() => setCart({ items: [], subtotal: 0, totalQty: 0, hasUnavailable: false }));
  }, []);

  const changeQty = async (item, nextQty) => {
    if (nextQty < 1) return remove(item.id);
    setBusyId(item.id);
    setError('');
    try {
      setCart(await shopService.updateCartItem(item.id, nextQty));
    } catch (err) {
      setError(err.message || 'Could not update quantity');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id) => {
    setBusyId(id);
    setError('');
    try {
      setCart(await shopService.removeCartItem(id));
    } catch (err) {
      setError(err.message || 'Could not remove item');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FFFBF7] w-full min-w-0 max-w-full pb-8">
      <header className="sticky top-0 z-20 bg-[#b55b1f] text-white px-3 py-3 flex items-center gap-2 shadow-sm">
        <button type="button" onClick={() => navigate(-1)} className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer" aria-label="Back">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-bold">My Cart</h1>
      </header>

      <div className="p-4 space-y-3">
        {error && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        {!cart && <div className="h-32 rounded-2xl bg-white border border-stone-200 animate-pulse" />}

        {cart?.items?.length === 0 && (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-3">
            <ShoppingCart className="w-10 h-10 text-stone-300 mx-auto" />
            <p className="text-sm font-bold text-stone-900">Your cart is empty</p>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="px-5 py-2.5 rounded-xl bg-[#b55b1f] text-white text-xs font-bold cursor-pointer"
            >
              Browse Store
            </button>
          </div>
        )}

        {cart?.items?.map((item) => {
          const img = shopImageUrl(item.imagePath);
          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border p-3 flex gap-3 shadow-2xs ${
                item.available ? 'border-stone-200' : 'border-rose-200 bg-rose-50/40'
              }`}
            >
              <div className="w-20 h-20 rounded-xl bg-stone-50 flex items-center justify-center shrink-0 p-1 overflow-hidden">
                {img ? <img src={img} alt={item.name} className="w-full h-full object-contain" /> : <Smartphone className="w-7 h-7 text-stone-300" />}
              </div>
              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-xs font-bold text-stone-900 line-clamp-2">{item.name}</h2>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => remove(item.id)}
                      className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer shrink-0"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[10.5px] text-stone-500 mt-0.5">
                    {[item.variant, item.color, item.grade ? `Grade ${item.grade}` : null].filter(Boolean).join(' | ') || 'Standard'}
                  </p>
                  {!item.available && (
                    <p className="text-[10.5px] font-semibold text-rose-600 mt-1">{item.issue}</p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-sm font-black text-stone-900 tabular-nums">{formatINR(item.lineTotal)}</span>
                  {item.itemType === 'product' && item.available ? (
                    <div className="flex items-center gap-1 border border-stone-200 rounded-lg bg-stone-50">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => changeQty(item, item.qty - 1)}
                        className="p-1.5 text-stone-600 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold tabular-nums">{item.qty}</span>
                      <button
                        type="button"
                        disabled={busyId === item.id || item.qty >= item.maxQty}
                        onClick={() => changeQty(item, item.qty + 1)}
                        className="p-1.5 text-stone-600 cursor-pointer disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[10.5px] font-semibold text-stone-500">Qty: {item.qty} (Unique Unit)</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {cart?.items?.length > 0 && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2 text-xs shadow-2xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal ({cart.totalQty} {cart.totalQty === 1 ? 'item' : 'items'})</span>
                <span className="font-bold text-stone-900 tabular-nums">{formatINR(cart.subtotal)}</span>
              </div>
              <p className="text-[10.5px] text-stone-400">Apply coupons & loyalty points on the next step.</p>
            </div>
            <button
              type="button"
              disabled={cart.hasUnavailable}
              onClick={() => navigate('/checkout')}
              className="w-full py-3 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white text-sm font-bold shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {cart.hasUnavailable ? 'Remove Unavailable Items to Continue' : `Proceed to Checkout · ${formatINR(cart.subtotal)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

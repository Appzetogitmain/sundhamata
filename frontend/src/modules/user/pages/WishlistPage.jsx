import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Headphones, RefreshCcw, Smartphone } from 'lucide-react';

export const WishlistPage = () => {
  const navigate = useNavigate();

  return (
    <div className="w-full min-w-0 max-w-full px-4 py-5 space-y-4 overflow-x-hidden">
      <div>
        <h1 className="text-lg font-black text-stone-900 tracking-tight">My Wishlist</h1>
        <p className="text-xs text-stone-500 mt-0.5">
          Save mobiles, refurbished phones, and accessories you love.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200/90 p-7 text-center space-y-3 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-100 text-[#EA580C] mx-auto flex items-center justify-center">
          <Heart className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-stone-900">Your wishlist is empty</h2>
          <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
            Tap the heart on products once our online catalog launches, or send an inquiry for any model you want.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2">
          <button
            type="button"
            onClick={() => navigate('/inquiry?type=mobile')}
            className="rounded-xl border border-stone-200 hover:border-orange-300 bg-stone-50/70 py-2.5 px-2 flex flex-col items-center gap-1 text-[10.5px] font-bold text-stone-800 cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-[#EA580C]" />
            <span>Mobiles</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/inquiry?type=mobile&condition=refurbished')}
            className="rounded-xl border border-orange-200 bg-[#FFF3E8] py-2.5 px-2 flex flex-col items-center gap-1 text-[10.5px] font-bold text-[#9A3412] cursor-pointer"
          >
            <RefreshCcw className="w-4 h-4 text-[#EA580C]" />
            <span>Refurbished</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/inquiry?type=accessories')}
            className="rounded-xl border border-stone-200 hover:border-orange-300 bg-stone-50/70 py-2.5 px-2 flex flex-col items-center gap-1 text-[10.5px] font-bold text-stone-800 cursor-pointer"
          >
            <Headphones className="w-4 h-4 text-[#EA580C]" />
            <span>Accessories</span>
          </button>
        </div>
      </div>
    </div>
  );
};

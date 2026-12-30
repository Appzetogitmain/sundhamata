import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';

/**
 * Custom AI Assistant emblem for the top-right corner of the Customer Home header.
 * Opens a lightweight "Coming Soon" preview sheet until the AI backend is wired up.
 */
export const AiAssistantLogo = ({ variant = 'header' }) => {
  const [open, setOpen] = useState(false);

  const isFab = variant === 'fab';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="AI Assistant"
        title="Sundhamata AI Assistant (Coming Soon)"
        className={`relative bg-gradient-to-br from-[#F97316] via-[#EA580C] to-[#991B1B] shadow-[0_6px_18px_rgba(234,88,12,0.35)] flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer group ${
          isFab
            ? 'w-[54px] h-[54px] rounded-full border-2 border-white'
            : 'w-10 h-10 rounded-2xl'
        }`}
      >
        {/* Subtle inner glow ring */}
        <span
          className={`absolute inset-[2px] border border-white/25 pointer-events-none ${
            isFab ? 'rounded-full' : 'rounded-[13px]'
          }`}
        />
        {/* Custom AI Sparkle mark */}
        <svg viewBox="0 0 24 24" className={`${isFab ? 'w-6 h-6' : 'w-5 h-5'} text-white drop-shadow-xs`} fill="none" aria-hidden="true">
          <path
            d="M12 3L14.2 8.8L20 11L14.2 13.2L12 19L9.8 13.2L4 11L9.8 8.8L12 3Z"
            fill="currentColor"
          />
          <circle cx="18.5" cy="5.5" r="1.5" fill="currentColor" opacity="0.9" />
          <circle cx="5.5" cy="17.5" r="1" fill="currentColor" opacity="0.75" />
        </svg>
        {/* Small AI pill tag */}
        <span
          className={`absolute px-1 py-px rounded-full bg-white text-[#C2410C] text-[8px] font-black tracking-tight border border-orange-200 shadow-2xs leading-none ${
            isFab ? '-bottom-0.5 right-0' : '-bottom-1 -right-1'
          }`}
        >
          AI
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-stone-900/55 backdrop-blur-xs"
            />
            <motion.div
              initial={{ y: '100%', opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border border-stone-200 z-10 space-y-4 max-sm:pb-[calc(1.25rem+var(--app-safe-bottom))]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F97316] via-[#EA580C] to-[#991B1B] text-white flex items-center justify-center shadow-sm">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-stone-900">Sundhamata AI Assistant</h3>
                    <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 mt-0.5">
                      Coming Soon
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-7 h-7 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-xs text-stone-600 leading-relaxed">
                Soon you&apos;ll be able to ask our smart assistant to compare smartphones, check refurbished deals,
                estimate old phone exchange value, and track your repairs instantly.
              </p>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#C2410C] text-white text-xs font-bold cursor-pointer active:scale-[0.99] transition-transform"
              >
                Got It
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

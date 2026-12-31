import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, ShoppingBag, X } from 'lucide-react';
import { formatINR } from '../../../utils/formatters';

/** Fixed overlay rendering every in-flight product thumbnail clone. */
export const FlyToCartLayer = ({ flyingItems }) => (
  <AnimatePresence>
    {flyingItems.map((item) => (
      <motion.div
        key={item.id}
        initial={{
          x: item.startX,
          y: item.startY,
          scale: 1,
          rotate: 0,
          opacity: 1,
        }}
        animate={{
          x: [item.startX, item.midX, item.endX],
          y: [item.startY, item.midY, item.endY],
          scale: [1, 0.72, 0.28],
          rotate: [0, -8, -14],
          opacity: [1, 1, 0.3],
        }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], times: [0, 0.38, 1] }}
        className="fixed top-0 left-0 z-[70] w-[68px] h-[68px] rounded-2xl border-2 border-orange-200 bg-white shadow-2xl overflow-hidden flex items-center justify-center p-1 pointer-events-none"
      >
        {item.imgUrl ? (
          <img src={item.imgUrl} alt="" className="w-full h-full object-contain" />
        ) : (
          <ShoppingBag className="w-7 h-7 text-[#b55b1f]" />
        )}
      </motion.div>
    ))}
  </AnimatePresence>
);

/** Flipkart/Blinkit-style floating cart bar positioned cleanly above BottomNav. */
export const FloatingCartBar = ({
  show,
  dockRef,
  bagPulse,
  count,
  subtotal,
  thumbnails = [],
  subtitle = '',
  onDismiss,
}) => (
  <AnimatePresence>
    {show && (
      <motion.div
        initial={{ y: 36, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className="fixed left-0 right-0 z-40 bottom-[calc(4.65rem+var(--app-safe-bottom))] flex justify-center pointer-events-none"
      >
        <div className="w-full max-w-md px-3">
          <div
            ref={dockRef}
            className="pointer-events-auto rounded-2xl bg-stone-900/95 backdrop-blur-md text-white border border-white/10 shadow-[0_12px_32px_rgba(15,32,66,0.28)] p-2.5 flex items-center gap-2.5"
          >
            <motion.div
              animate={bagPulse ? { scale: [1, 1.2, 0.96, 1] } : { scale: 1 }}
              transition={{ duration: 0.36 }}
              className="relative flex items-center shrink-0"
            >
              {thumbnails.length > 0 ? (
                <div className="flex items-center -space-x-3">
                  {thumbnails.slice(0, 3).map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="w-10 h-10 rounded-xl bg-white p-0.5 border-2 border-stone-900 shadow-xs flex items-center justify-center overflow-hidden"
                    >
                      <img src={url} alt="" className="w-full h-full object-contain" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-white p-0.5 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5 text-[#b55b1f]" />
                </div>
              )}
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#4D9E11] text-white flex items-center justify-center shadow-xs">
                <Check className="w-2.5 h-2.5 stroke-[3.5]" />
              </span>
            </motion.div>

            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold text-white leading-tight truncate">
                {count > 0 ? `${count} ${count === 1 ? 'item' : 'items'} in bag` : 'Added to bag'}
              </p>
              <p className="text-[11px] text-stone-300 tabular-nums truncate mt-0.5">
                {formatINR(subtotal || 0)}
                {subtitle ? ` · ${subtitle}` : ''}
              </p>
            </div>

            <Link
              to="/cart"
              className="h-8 px-3.5 rounded-lg bg-[#b55b1f] hover:bg-[#964917] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
            >
              View Cart
              <ArrowRight className="w-3 h-3" />
            </Link>

            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Hide cart bar"
                className="p-1 text-stone-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    )}
  </AnimatePresence>
);

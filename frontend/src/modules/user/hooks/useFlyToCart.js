import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Picks a guaranteed-valid (variant, color) pair for quick-adding from cards.
 * When variantPricing rows exist, prefers the first in-stock row so mismatched
 * variant + color combinations can never be sent to the cart API.
 */
export const pickDefaultVariant = (product) => {
  if (product?.itemType === 'refurbished') {
    return {
      variant: product.variant || '',
      color: product.color || '',
      price: Number(product.price) || 0,
      mrp: product.mrp ?? null,
    };
  }
  const rows = product?.variantPricing ?? [];
  if (rows.length > 0) {
    const trackStock = product.trackStock !== false;
    const picked =
      rows.find((vp) => !trackStock || (Number(vp.stockQty) || 0) > 0) ?? rows[0];
    return {
      variant: picked.variant ?? '',
      color: picked.color ?? '',
      price: Number(picked.price) || 0,
      mrp: picked.mrp ?? product.mrp ?? null,
    };
  }
  return {
    variant: product?.variant || product?.variants?.[0] || '',
    color: product?.color || product?.colors?.[0] || '',
    price: Number(product?.price) || 0,
    mrp: product?.mrp ?? null,
  };
};

/**
 * Queue-safe fly-to-cart controller: rapid taps launch multiple flying clones
 * simultaneously without interrupting one another.
 */
export const useFlyToCart = () => {
  const dockRef = useRef(null);
  const timersRef = useRef([]);
  const [flyingItems, setFlyingItems] = useState([]);
  const [bagPulse, setBagPulse] = useState(false);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.length = 0;
    };
  }, []);

  const launchFly = useCallback((sourceEl, imgUrl) => {
    const size = 68;
    const srcRect = sourceEl?.getBoundingClientRect?.();
    const dockRect = dockRef.current?.getBoundingClientRect?.();

    const startX = srcRect
      ? srcRect.left + srcRect.width / 2 - size / 2
      : window.innerWidth / 2 - size / 2;
    const startY = srcRect
      ? srcRect.top + srcRect.height / 2 - size / 2
      : window.innerHeight * 0.35;

    // Land directly on the floating cart bar thumbnail just above BottomNav
    const shellLeft = Math.max(0, (window.innerWidth - Math.min(window.innerWidth, 448)) / 2);
    const endX = dockRect ? dockRect.left + 10 : shellLeft + 24;
    const endY = dockRect ? dockRect.top + 4 : window.innerHeight - 138;

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setFlyingItems((prev) => [
      ...prev,
      {
        id,
        imgUrl,
        startX,
        startY,
        midX: startX + (endX - startX) * 0.42,
        midY: Math.min(startY, endY) - 42,
        endX,
        endY,
      },
    ]);

    const landTimer = setTimeout(() => {
      setFlyingItems((prev) => prev.filter((item) => item.id !== id));
      setBagPulse(true);
      const pulseTimer = setTimeout(() => setBagPulse(false), 380);
      timersRef.current.push(pulseTimer);
    }, 620);
    timersRef.current.push(landTimer);
  }, []);

  return { flyingItems, bagPulse, launchFly, dockRef };
};

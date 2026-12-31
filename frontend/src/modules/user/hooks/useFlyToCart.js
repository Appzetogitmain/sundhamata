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
      stockQty: product.inStock ? 1 : 0,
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
      stockQty: Number(picked.stockQty) || 0,
    };
  }
  return {
    variant: product?.variant || product?.variants?.[0] || '',
    color: product?.color || product?.colors?.[0] || '',
    price: Number(product?.price) || 0,
    mrp: product?.mrp ?? null,
    stockQty: Number(product?.stockQty) || 0,
  };
};

const normKeyPart = (val) => String(val ?? '').trim().toLowerCase();

/** Stable lookup key matching cart row identity (refurbished units are unique by refId). */
export const cartItemKey = (itemType, refId, variant = '', color = '') =>
  itemType === 'refurbished'
    ? `refurbished::${String(refId ?? '')}`
    : `${itemType || 'product'}::${String(refId ?? '')}::${normKeyPart(variant)}::${normKeyPart(color)}`;

/** Maps each cart row key to the quantity currently sitting in the customer's cart. */
export const buildCartQtyMap = (cart) => {
  const map = new Map();
  for (const row of cart?.items ?? []) {
    const key = cartItemKey(row.itemType, row.refId, row.variant, row.color);
    map.set(key, (map.get(key) || 0) + (Number(row.qty) || 0));
  }
  return map;
};

/** Returns how many units of a specific selection are already in the customer's cart. */
export const getCartQtyForSelection = (itemType, refId, variant, color, cartQtyMap) => {
  if (!cartQtyMap) return 0;
  return cartQtyMap.get(cartItemKey(itemType, refId, variant, color)) || 0;
};

/** Remaining units this customer can still add before hitting stock limit (Infinity when untracked). */
export const getRemainingStock = (product, selection, cartQtyMap) => {
  if (!product) return 0;
  if (product.itemType === 'refurbished') {
    if (!product.inStock) return 0;
    const inCart = getCartQtyForSelection('refurbished', product.id, '', '', cartQtyMap);
    return Math.max(0, 1 - inCart);
  }
  if (product.trackStock === false) return Infinity;
  const maxStock = Math.max(0, Number(selection?.stockQty ?? product.stockQty) || 0);
  const inCart = getCartQtyForSelection(
    product.itemType || 'product',
    product.id,
    selection?.variant,
    selection?.color,
    cartQtyMap
  );
  return Math.max(0, maxStock - inCart);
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
        endX,
        endY,
      },
    ]);

    const landTimer = setTimeout(() => {
      setFlyingItems((prev) => prev.filter((item) => item.id !== id));
      setBagPulse(true);
      const pulseTimer = setTimeout(() => setBagPulse(false), 420);
      timersRef.current.push(pulseTimer);
    }, 1060);
    timersRef.current.push(landTimer);
  }, []);

  return { flyingItems, bagPulse, launchFly, dockRef };
};

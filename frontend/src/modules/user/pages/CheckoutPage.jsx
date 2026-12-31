import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BadgePercent,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Coins,
  CreditCard,
  Loader2,
  MapPin,
  MessageSquareText,
  ReceiptText,
  ShieldCheck,
  Store,
  TicketPercent,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { describeDiscount, offerService } from '../../../services/offerService';
import { shopService } from '../../../services/shopService';
import { userService } from '../../../services/userService';
import { formatINR } from '../../../utils/formatters';
import { payOrderWithRazorpay } from '../../../utils/razorpay';

const formatPointValue = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '₹0';
  if (Number.isInteger(num)) return formatINR(num);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
};

const computeMaxRedeemablePoints = (data) => {
  const rate = data?.loyalty?.rupeeValuePerPoint ?? 1;
  const avail = data?.availablePoints ?? 0;
  if (rate <= 0 || avail <= 0) return 0;
  const afterCoupon = Math.max(0, (data?.pricing?.subtotal || 0) - (data?.pricing?.couponDiscount || 0));
  return Math.min(avail, Math.floor(afterCoupon / rate));
};

const getISTDateOffset = (days = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(Date.now() + days * 86_400_000)
  );

const formatPickupDayLabel = (ymd) => {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export const CheckoutPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [fulfillment, setFulfillment] = useState('delivery');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('new');
  const [address, setAddress] = useState(() => ({
    name: user?.name || '',
    mobile: (user?.mobile || '').replace(/^\+91/, ''),
    addressLine: user?.address || '',
    city: user?.city || '',
    state: '',
    pincode: user?.pincode || '',
  }));
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [pointsInput, setPointsInput] = useState('');
  const [appliedPoints, setAppliedPoints] = useState(0);
  const [customerNote, setCustomerNote] = useState('');
  const [pickupDate, setPickupDate] = useState(() => getISTDateOffset(1));
  const [advanceAcknowledged, setAdvanceAcknowledged] = useState(false);

  const todayIST = getISTDateOffset(0);
  const tomorrowIST = getISTDateOffset(1);
  const dayAfterIST = getISTDateOffset(2);

  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [offerError, setOfferError] = useState('');
  const [applyingAction, setApplyingAction] = useState(null); // 'coupon' | 'points' | null
  const [placing, setPlacing] = useState(false);
  const [placingLabel, setPlacingLabel] = useState('Placing Order...');
  const pointsTouchedRef = useRef(false);

  const onlinePaymentEnabled = Boolean(preview?.paymentGateway?.enabled);

  const pickupAdvancePercent = preview?.pickupAdvance?.percent ?? 10;
  const pickupAdvanceAmount = preview
    ? (preview.pickupAdvance?.amount ?? Math.round(preview.pricing.finalAmount * pickupAdvancePercent) / 100)
    : 0;
  const pickupBalanceDue = preview
    ? (preview.pickupAdvance?.balanceDueAtStore ?? Math.max(0, Math.round((preview.pricing.finalAmount - pickupAdvanceAmount) * 100) / 100))
    : 0;
  const rupeeValuePerPoint = preview?.loyalty?.rupeeValuePerPoint ?? 1;
  const minRedeemPoints = preview?.loyalty?.minRedeemPoints ?? 0;
  const availablePoints = preview?.availablePoints ?? 0;
  const totalSavings = preview
    ? (preview.pricing.couponDiscount || 0) + (preview.pricing.loyaltyDiscount || 0)
    : 0;
  const maxRedeemablePoints = computeMaxRedeemablePoints(preview);
  const canRedeemPoints =
    availablePoints > 0 &&
    rupeeValuePerPoint > 0 &&
    availablePoints >= minRedeemPoints &&
    maxRedeemablePoints >= minRedeemPoints;
  const appliedCouponDiscount = preview?.pricing?.couponDiscount ?? 0;
  const appliedLoyaltyDiscount = preview?.pricing?.loyaltyDiscount ?? 0;
  const balancePercent = Math.max(0, 100 - pickupAdvancePercent);
  const parsedPointsInput = Math.floor(Number(pointsInput));
  const isPointsBelowMin =
    minRedeemPoints > 0 && pointsInput.trim() !== '' && parsedPointsInput < minRedeemPoints;
  const isPointsApplyDisabled =
    !pointsInput.trim() ||
    !(parsedPointsInput > 0) ||
    isPointsBelowMin ||
    applyingAction !== null;
  const previewPointsValue =
    parsedPointsInput > 0 && rupeeValuePerPoint > 0
      ? Math.min(parsedPointsInput, maxRedeemablePoints) * rupeeValuePerPoint
      : 0;
  const previewPointsLabel =
    previewPointsValue > 0 && previewPointsValue < 1
      ? formatPointValue(previewPointsValue)
      : formatINR(previewPointsValue);

  const getAutoFillPoints = (data) => {
    const minPts = data?.loyalty?.minRedeemPoints ?? 0;
    const maxPts = computeMaxRedeemablePoints(data);
    return maxPts > 0 && maxPts >= minPts ? String(maxPts) : '';
  };

  const applyOfferPreview = async ({ code, pts, action }) => {
    setOfferError('');
    setApplyingAction(action);
    try {
      const data = await shopService.previewOrder({ couponCode: code, pointsToRedeem: Number(pts) || 0 });
      setPreview(data);
      const nextCoupon = data.coupon?.code || '';
      const nextPoints = data.pointsToRedeem || 0;
      setAppliedCouponCode(nextCoupon);
      setCouponInput(nextCoupon);
      setAppliedPoints(nextPoints);
      if (nextPoints > 0) {
        pointsTouchedRef.current = false;
        setPointsInput(String(nextPoints));
      } else if (action === 'points' || !pointsTouchedRef.current) {
        pointsTouchedRef.current = false;
        setPointsInput(getAutoFillPoints(data));
      }
      return data;
    } catch (err) {
      setOfferError(err.message || 'Could not apply offer');
      return null;
    } finally {
      setApplyingAction(null);
    }
  };

  const handleApplyCoupon = async (rawCode = couponInput) => {
    const clean = String(rawCode || '').trim().toUpperCase();
    if (!clean) {
      setOfferError('Enter a coupon code to apply.');
      return;
    }
    await applyOfferPreview({ code: clean, pts: appliedPoints, action: 'coupon' });
  };

  const handleRemoveCoupon = async () => {
    await applyOfferPreview({ code: '', pts: appliedPoints, action: 'coupon' });
  };

  const handleApplyPoints = async (rawPts = pointsInput) => {
    const parsed = Math.floor(Number(rawPts));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setOfferError('Enter how many points you want to redeem.');
      return;
    }
    if (minRedeemPoints > 0 && parsed < minRedeemPoints) {
      setOfferError(`Minimum ${minRedeemPoints.toLocaleString('en-IN')} points required to redeem.`);
      return;
    }
    if (parsed > availablePoints) {
      setOfferError(`You only have ${availablePoints.toLocaleString('en-IN')} points available.`);
      return;
    }
    await applyOfferPreview({ code: appliedCouponCode, pts: parsed, action: 'points' });
  };

  const handleRemovePoints = async () => {
    await applyOfferPreview({ code: appliedCouponCode, pts: 0, action: 'points' });
  };

  useEffect(() => {
    shopService
      .previewOrder({})
      .then((data) => {
        setPreview(data);
        setAppliedCouponCode(data.coupon?.code || '');
        const initialPoints = data.pointsToRedeem || 0;
        setAppliedPoints(initialPoints);
        setPointsInput(initialPoints > 0 ? String(initialPoints) : getAutoFillPoints(data));
      })
      .catch((err) => setError(err.message || 'Your cart is empty'));
    userService
      .listAddresses()
      .then((list) => {
        setSavedAddresses(list);
        const def = list.find((a) => a.isDefault) ?? list[0];
        if (def) setSelectedAddressId(def.id);
      })
      .catch(() => {});
    offerService
      .listCoupons()
      .then((list) => {
        const active = (Array.isArray(list) ? list : []).filter((c) => c.status === 'active');
        setAvailableCoupons(active);
      })
      .catch(() => {});
  }, []);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (fulfillment === 'pickup') {
      if (!pickupDate || pickupDate < todayIST) {
        setError('Please select a valid pickup date (today or later).');
        return;
      }
      if (!advanceAcknowledged) {
        setError('Please confirm the 10% online booking advance to place a Store Pickup order.');
        return;
      }
    }
    setError('');
    setPlacing(true);
    setPlacingLabel('Placing Order...');
    try {
      const chosen = savedAddresses.find((a) => a.id === selectedAddressId);
      const shippingAddress = chosen
        ? {
            name: chosen.name,
            mobile: chosen.mobile,
            addressLine: chosen.addressLine,
            city: chosen.city,
            ...(chosen.state ? { state: chosen.state } : {}),
            pincode: chosen.pincode,
          }
        : {
            name: address.name.trim(),
            mobile: address.mobile.trim(),
            addressLine: address.addressLine.trim(),
            city: address.city.trim(),
            ...(address.state.trim() ? { state: address.state.trim() } : {}),
            pincode: address.pincode.trim(),
          };
      const payload = {
        fulfillment,
        paymentMethod: fulfillment === 'pickup' ? 'online' : paymentMethod,
        ...(fulfillment === 'delivery' ? { shippingAddress } : {}),
        ...(fulfillment === 'pickup' ? { pickupDate, advanceAcknowledged: true } : {}),
        ...(appliedCouponCode ? { couponCode: appliedCouponCode } : {}),
        ...(appliedPoints > 0 ? { pointsToRedeem: appliedPoints } : {}),
        ...(customerNote.trim() ? { customerNote: customerNote.trim() } : {}),
      };
      const order = await shopService.createOrder(payload);
      const needsRazorpay =
        onlinePaymentEnabled &&
        order.payment?.method === 'online' &&
        (order.fulfillment === 'pickup'
          ? order.payment.advanceStatus === 'pending' && order.payment.advanceAmount >= 1
          : order.payment.status !== 'paid' && order.pricing.finalAmount >= 1);

      if (needsRazorpay) {
        setPlacingLabel('Opening Razorpay...');
        try {
          const paymentResult = await payOrderWithRazorpay(order.id);
          navigate(`/orders/${order.id}`, { replace: true, state: { paymentNotice: paymentResult } });
          return;
        } catch (payErr) {
          navigate(`/orders/${order.id}`, {
            replace: true,
            state: {
              paymentNotice: {
                status: 'failed',
                errorMessage:
                  payErr.message || 'Could not open Razorpay Checkout. You can complete payment from your order page.',
              },
            },
          });
          return;
        }
      }

      navigate(`/orders/${order.id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not place order');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FFFBF7] w-full min-w-0 max-w-full pb-8">
      <header className="sticky top-0 z-20 bg-[#b55b1f] text-white px-3 py-3 flex items-center gap-2 shadow-sm">
        <button type="button" onClick={() => navigate(-1)} className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer" aria-label="Back">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-bold">Checkout</h1>
      </header>

      <form onSubmit={handlePlaceOrder} className="p-4 space-y-4 text-xs">
        {error && (
          <div className="px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
            {error}
          </div>
        )}

        {/* Fulfillment Mode */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2.5 shadow-2xs">
          <h2 className="text-sm font-bold text-stone-900">How would you like to receive your order?</h2>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFulfillment('delivery')}
              className={`p-3 rounded-xl border-2 flex flex-col items-center gap-1 cursor-pointer ${
                fulfillment === 'delivery' ? 'border-[#b55b1f] bg-orange-50 text-[#964917]' : 'border-stone-200 text-stone-600'
              }`}
            >
              <Truck className="w-5 h-5" />
              <span className="font-bold">Home Delivery</span>
            </button>
            <button
              type="button"
              onClick={() => setFulfillment('pickup')}
              className={`p-3 rounded-xl border-2 flex flex-col items-center gap-1 cursor-pointer ${
                fulfillment === 'pickup' ? 'border-[#b55b1f] bg-orange-50 text-[#964917]' : 'border-stone-200 text-stone-600'
              }`}
            >
              <Store className="w-5 h-5" />
              <span className="font-bold">Store Pickup</span>
            </button>
          </div>
        </div>

        {/* Shipping Address */}
        {fulfillment === 'delivery' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">Delivery Address</h2>
              <Link to="/profile/addresses" className="text-[11px] font-bold text-[#b55b1f] hover:underline">
                Manage
              </Link>
            </div>

            {savedAddresses.length > 0 && (
              <div className="space-y-2">
                {savedAddresses.map((addr) => {
                  const active = selectedAddressId === addr.id;
                  return (
                    <label
                      key={addr.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        active ? 'border-[#b55b1f] bg-[#b55b1f]/5' : 'border-stone-200'
                      }`}
                    >
                      <input
                        type="radio"
                        checked={active}
                        onChange={() => setSelectedAddressId(addr.id)}
                        className="accent-[#b55b1f] mt-0.5"
                      />
                      <div className="min-w-0 flex-1 text-[11px] leading-snug">
                        <div className="flex items-center gap-1.5 font-bold text-stone-900">
                          <MapPin className="w-3 h-3 text-[#b55b1f]" />
                          <span>{addr.label}</span>
                          {addr.isDefault && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9.5px] text-emerald-700">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-stone-700 mt-0.5">{addr.name} · {addr.mobile}</p>
                        <p className="text-stone-500">{addr.addressLine}, {addr.city} - {addr.pincode}</p>
                      </div>
                    </label>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSelectedAddressId('new')}
                  className={`w-full py-1.5 px-3 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    selectedAddressId === 'new'
                      ? 'border-[#b55b1f] bg-[#b55b1f]/5 text-[#b55b1f]'
                      : 'border-dashed border-stone-300 text-stone-600'
                  }`}
                >
                  + Deliver to a different address
                </button>
              </div>
            )}

            {(savedAddresses.length === 0 || selectedAddressId === 'new') && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="Full Name" value={address.name} onChange={(e) => setAddress((a) => ({ ...a, name: e.target.value }))} className="px-3 py-2 border border-stone-300 rounded-lg" />
                  <input required placeholder="Mobile (10 digits)" value={address.mobile} onChange={(e) => setAddress((a) => ({ ...a, mobile: e.target.value }))} className="px-3 py-2 border border-stone-300 rounded-lg" />
                </div>
                <textarea required rows={2} placeholder="House / Street / Landmark" value={address.addressLine} onChange={(e) => setAddress((a) => ({ ...a, addressLine: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg resize-none" />
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="City" value={address.city} onChange={(e) => setAddress((a) => ({ ...a, city: e.target.value }))} className="px-3 py-2 border border-stone-300 rounded-lg" />
                  <input required maxLength={6} inputMode="numeric" placeholder="Pincode (6 digits)" value={address.pincode} onChange={(e) => setAddress((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, '') }))} className="px-3 py-2 border border-stone-300 rounded-lg font-mono" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Payment Method */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2 shadow-2xs">
          <h2 className="text-sm font-bold text-stone-900">Payment Method</h2>
          {fulfillment === 'pickup' ? (
            <div className="space-y-3">
              {/* Online Payment Only card */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl border border-[#b55b1f] bg-[#b55b1f]/5">
                <span className="w-7 h-7 rounded-lg bg-[#b55b1f]/12 text-[#b55b1f] flex items-center justify-center shrink-0 mt-0.5">
                  <CreditCard className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900">Online Payment Only</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#b55b1f]/12 text-[#964917] text-[9.5px] font-bold whitespace-nowrap">
                      Online Only
                    </span>
                  </div>
                  <p className="text-[10.5px] text-stone-600 mt-0.5 leading-snug">
                    Pay the {pickupAdvancePercent}% booking advance online now
                    {onlinePaymentEnabled ? ' via Razorpay (UPI, Card, Netbanking)' : ''}. Pay the remaining {balancePercent}% when you collect at the store.
                  </p>
                </div>
              </div>

              {/* Pickup Date Picker */}
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-stone-900 text-[12px]">
                    <CalendarDays className="w-4 h-4 text-[#b55b1f]" />
                    <span>Pickup Date</span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-[#b55b1f]/20 text-[#964917] text-[9.5px] font-bold">
                    Required
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Today', value: todayIST },
                    { label: 'Tomorrow', value: tomorrowIST },
                    { label: 'In 2 Days', value: dayAfterIST },
                  ].map((opt) => {
                    const active = pickupDate === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPickupDate(opt.value)}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#b55b1f] border-[#b55b1f] text-white'
                            : 'bg-white border-stone-200 text-stone-700 hover:border-[#b55b1f]/40'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="date"
                  required
                  min={todayIST}
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  aria-label="Select pickup date"
                  className="w-full h-10 px-3 bg-white border border-stone-300 rounded-lg text-[12px] font-semibold text-stone-900 focus:outline-hidden focus:border-[#b55b1f] focus:ring-2 focus:ring-[#b55b1f]/15"
                />

                {pickupDate && (
                  <p className="text-[10.5px] text-stone-600 leading-snug">
                    Your order will be ready for pickup on{' '}
                    <strong className="text-stone-900">{formatPickupDayLabel(pickupDate)}</strong>.
                  </p>
                )}
              </div>

              {/* 10% Advance Breakdown */}
              <div className="rounded-xl border border-[#b55b1f]/30 bg-[#FFF8F3] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-bold text-[#964917]">
                    {pickupAdvancePercent}% Online Booking Advance
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#b55b1f]/10 text-[#964917] text-[10px] font-bold">
                    Store Pickup
                  </span>
                </div>

                {preview && (
                  <div className="bg-white rounded-lg border border-[#b55b1f]/20 p-2.5 space-y-1.5 text-[11px]">
                    <div className="flex justify-between text-stone-600">
                      <span>Order Total</span>
                      <span className="tabular-nums font-medium">{formatINR(preview.pricing.finalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-[#964917] font-bold">
                      <span>{pickupAdvancePercent}% Advance (Online Only)</span>
                      <span className="tabular-nums">{formatINR(pickupAdvanceAmount)}</span>
                    </div>
                    <div className="flex justify-between text-stone-600 pt-1 border-t border-stone-100">
                      <span>Remaining Balance at Store</span>
                      <span className="tabular-nums font-semibold text-stone-900">{formatINR(pickupBalanceDue)}</span>
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-stone-600 leading-relaxed">
                  The {pickupAdvancePercent}% booking advance is accepted via online payment only (no cash advance). Our store team will verify your payment and keep your order ready for pickup on{' '}
                  <strong>{pickupDate ? formatPickupDayLabel(pickupDate) : 'your chosen date'}</strong>.
                </p>

                <label className="flex items-start gap-2 pt-0.5 cursor-pointer text-[11px] text-stone-800 leading-snug">
                  <input
                    type="checkbox"
                    checked={advanceAcknowledged}
                    onChange={(e) => setAdvanceAcknowledged(e.target.checked)}
                    className="accent-[#b55b1f] mt-0.5 shrink-0"
                  />
                  <span>
                    I agree to pay the <strong>{pickupAdvancePercent}% booking advance online</strong>
                    {preview ? ` (${formatINR(pickupAdvanceAmount)})` : ''} and collect my order on{' '}
                    <strong>{pickupDate ? formatPickupDayLabel(pickupDate) : 'the selected date'}</strong>.
                  </span>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {onlinePaymentEnabled && (
                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                    paymentMethod === 'online'
                      ? 'border-[#b55b1f] bg-[#b55b1f]/5'
                      : 'border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <input
                    type="radio"
                    checked={paymentMethod === 'online'}
                    onChange={() => setPaymentMethod('online')}
                    className="accent-[#b55b1f] mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-stone-900 inline-flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-[#b55b1f]" />
                        Pay Online (UPI / Card / Netbanking)
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-bold whitespace-nowrap">
                        Razorpay
                      </span>
                    </div>
                    <p className="text-[10.5px] text-stone-500 mt-0.5">
                      Instant payment confirmation powered by Razorpay Checkout.
                    </p>
                  </div>
                </label>
              )}
              <label
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer font-semibold text-stone-900 transition-colors ${
                  paymentMethod === 'cod'
                    ? 'border-[#b55b1f] bg-[#b55b1f]/5'
                    : 'border-stone-200 hover:border-stone-300'
                }`}
              >
                <input type="radio" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} className="accent-[#b55b1f]" />
                Cash on Delivery (COD)
              </label>
              <label
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer font-semibold text-stone-900 transition-colors ${
                  paymentMethod === 'pay_at_store'
                    ? 'border-[#b55b1f] bg-[#b55b1f]/5'
                    : 'border-stone-200 hover:border-stone-300'
                }`}
              >
                <input type="radio" checked={paymentMethod === 'pay_at_store'} onChange={() => setPaymentMethod('pay_at_store')} className="accent-[#b55b1f]" />
                UPI / Cash on Delivery Handover
              </label>
            </div>
          )}
        </div>

        {/* Offers & Loyalty Points */}
        <section className="bg-white rounded-2xl border border-stone-200/90 p-4 space-y-3.5 shadow-[0_1px_4px_rgba(28,25,23,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-[#b55b1f]/10 text-[#b55b1f] flex items-center justify-center shrink-0">
                <TicketPercent className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-[13.5px] font-bold text-stone-900 leading-tight">Offers &amp; Loyalty Points</h2>
                <p className="text-[10.5px] text-stone-400 leading-tight mt-0.5">Stack a coupon with your reward points</p>
              </div>
            </div>
            <Link
              to="/coupons"
              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#b55b1f] hover:underline shrink-0"
            >
              View all <ChevronRight className="w-3 h-3" />
            </Link>
          </div>

          {/* Coupon Input or Applied State */}
          {appliedCouponCode ? (
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/80 px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[12px] font-bold text-emerald-900 tracking-wide truncate">
                      {appliedCouponCode}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-bold">
                      Applied
                    </span>
                  </div>
                  <p className="text-[10.5px] text-emerald-700 font-medium tabular-nums mt-0.5">
                    You save {formatINR(appliedCouponDiscount)} with this coupon
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={applyingAction !== null}
                onClick={handleRemoveCoupon}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 text-[11px] font-bold cursor-pointer shrink-0 disabled:opacity-50 transition-colors"
                aria-label="Remove coupon"
              >
                {applyingAction === 'coupon' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <X className="w-3 h-3" />
                )}
                Remove
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-stretch gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      if (offerError) setOfferError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyCoupon();
                      }
                    }}
                    placeholder="Enter coupon code"
                    aria-label="Coupon code"
                    className={`w-full h-10 pl-3 ${couponInput ? 'pr-8' : 'pr-3'} bg-stone-50/70 border border-stone-200 rounded-xl text-[12px] font-mono font-semibold uppercase tracking-wide text-stone-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400 focus:bg-white focus:outline-hidden focus:border-[#b55b1f] focus:ring-2 focus:ring-[#b55b1f]/15 transition-all`}
                  />
                  {couponInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setCouponInput('');
                        setOfferError('');
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-stone-400 hover:text-stone-600 hover:bg-stone-200/70 cursor-pointer"
                      aria-label="Clear coupon input"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!couponInput.trim() || applyingAction !== null || !preview}
                  onClick={() => handleApplyCoupon()}
                  className="h-10 px-4 rounded-xl bg-ink-900 hover:bg-ink-800 disabled:bg-stone-100 disabled:text-stone-400 text-white text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                >
                  {applyingAction === 'coupon' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
                </button>
              </div>

              {/* Active coupon quick-pick chips */}
              {availableCoupons.length > 0 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {availableCoupons.slice(0, 3).map((coupon) => {
                    const code = coupon.campaignCode || coupon.code;
                    return (
                      <button
                        key={coupon.id}
                        type="button"
                        disabled={applyingAction !== null || !preview}
                        onClick={() => handleApplyCoupon(code)}
                        className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-[#b55b1f]/40 bg-[#FFF8F3] hover:bg-[#FAE8D7]/60 text-left transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <BadgePercent className="w-3.5 h-3.5 text-[#b55b1f] shrink-0" />
                        <span className="font-mono text-[10.5px] font-bold text-[#964917] tracking-wide">{code}</span>
                        <span className="text-[10px] text-stone-500 font-medium whitespace-nowrap">
                          · {describeDiscount(coupon.discount)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Loyalty Points Panel */}
          {availablePoints > 0 && (
            <div className="rounded-xl border border-[#b55b1f]/20 bg-gradient-to-br from-[#FFF9F3] to-[#FEF6EE] p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-[#FAE8D7] text-[#964917] flex items-center justify-center shrink-0">
                    <Coins className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold text-stone-900 leading-tight">Loyalty Points</p>
                    <p className="text-[10.5px] text-stone-600 leading-tight mt-0.5 tabular-nums">
                      <strong className="text-[#964917]">{availablePoints.toLocaleString('en-IN')}</strong> available
                      {rupeeValuePerPoint > 0 && ` · 1 pt = ${formatPointValue(rupeeValuePerPoint)}`}
                    </p>
                  </div>
                </div>

                {appliedPoints > 0 ? (
                  <button
                    type="button"
                    disabled={applyingAction !== null}
                    onClick={handleRemovePoints}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-rose-600 hover:bg-rose-50 text-[10.5px] font-bold cursor-pointer shrink-0 disabled:opacity-50 transition-colors"
                  >
                    {applyingAction === 'points' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <X className="w-3 h-3" />
                    )}
                    Remove
                  </button>
                ) : (
                  canRedeemPoints && parsedPointsInput !== maxRedeemablePoints && (
                    <button
                      type="button"
                      disabled={applyingAction !== null}
                      onClick={() => {
                        pointsTouchedRef.current = false;
                        setPointsInput(String(maxRedeemablePoints));
                        handleApplyPoints(maxRedeemablePoints);
                      }}
                      className="px-2.5 py-1 rounded-full bg-white border border-[#b55b1f]/35 hover:bg-[#b55b1f] hover:text-white text-[#964917] text-[10.5px] font-bold cursor-pointer shrink-0 disabled:opacity-50 transition-colors tabular-nums"
                    >
                      Use max ({maxRedeemablePoints.toLocaleString('en-IN')})
                    </button>
                  )
                )}
              </div>

              {appliedPoints > 0 ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/90 border border-emerald-200/80 px-2.5 py-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Redeeming {appliedPoints.toLocaleString('en-IN')} pts
                  </span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    −{formatINR(appliedLoyaltyDiscount)}
                  </span>
                </div>
              ) : canRedeemPoints ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="number"
                        min={minRedeemPoints > 0 ? minRedeemPoints : 0}
                        max={maxRedeemablePoints}
                        inputMode="numeric"
                        value={pointsInput}
                        onChange={(e) => {
                          pointsTouchedRef.current = true;
                          setPointsInput(e.target.value);
                          if (offerError) setOfferError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!isPointsApplyDisabled) handleApplyPoints();
                          }
                        }}
                        placeholder={minRedeemPoints > 0 ? `Min ${minRedeemPoints} pts` : 'Enter points'}
                        aria-label="Points to redeem"
                        className={`w-full h-9 pl-3 ${previewPointsValue > 0 ? 'pr-24' : 'pr-3'} bg-white border rounded-lg text-[12px] font-semibold text-stone-900 placeholder:font-normal placeholder:text-stone-400 tabular-nums focus:outline-hidden focus:ring-2 transition-all ${
                          isPointsBelowMin
                            ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-200/50'
                            : 'border-[#b55b1f]/25 focus:border-[#b55b1f] focus:ring-[#b55b1f]/15'
                        }`}
                      />
                      {previewPointsValue > 0 && (
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10.5px] font-semibold text-[#964917] tabular-nums pointer-events-none">
                          = {previewPointsLabel}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isPointsApplyDisabled}
                      onClick={() => handleApplyPoints()}
                      className="h-9 px-3.5 rounded-lg bg-[#b55b1f] hover:bg-[#964917] disabled:bg-stone-200 disabled:text-stone-400 text-white text-[11.5px] font-bold inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                    >
                      {applyingAction === 'points' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
                    </button>
                  </div>
                  {isPointsBelowMin && (
                    <p className="text-[10.5px] font-medium text-[#964917] tabular-nums">
                      Minimum {minRedeemPoints.toLocaleString('en-IN')} pts required to redeem.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="w-full h-1.5 rounded-full bg-[#b55b1f]/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#b55b1f] transition-all"
                      style={{
                        width: `${minRedeemPoints > 0 ? Math.min(100, Math.round((availablePoints / minRedeemPoints) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                  <p className="text-[10.5px] text-stone-600 tabular-nums">
                    {availablePoints < minRedeemPoints
                      ? `Earn ${(minRedeemPoints - availablePoints).toLocaleString('en-IN')} more pts to unlock redemption (min ${minRedeemPoints.toLocaleString('en-IN')} pts).`
                      : `Minimum ${minRedeemPoints.toLocaleString('en-IN')} pts needed, exceeds remaining bill amount.`}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Inline Coupon / Points error */}
          {offerError && (
            <div className="flex items-start gap-1.5 px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200/80 text-[11px] text-rose-700 font-medium">
              <X className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
              <span>{offerError}</span>
            </div>
          )}
        </section>

        {/* Order Note */}
        <section className="bg-white rounded-2xl border border-stone-200/90 p-4 space-y-2 shadow-[0_1px_4px_rgba(28,25,23,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="checkout-note" className="flex items-center gap-2 text-[13px] font-bold text-stone-900">
              <MessageSquareText className="w-4 h-4 text-stone-500" />
              <span>{fulfillment === 'pickup' ? 'Pickup Note' : 'Delivery Note'}</span>
              <span className="text-[10.5px] font-medium text-stone-400">(optional)</span>
            </label>
            {customerNote.length > 0 && (
              <span className="text-[10px] text-stone-400 tabular-nums">{customerNote.length}/400</span>
            )}
          </div>
          <textarea
            id="checkout-note"
            rows={2}
            value={customerNote}
            onChange={(e) => setCustomerNote(e.target.value)}
            maxLength={400}
            placeholder={
              fulfillment === 'pickup'
                ? 'Preferred pickup time or any special request...'
                : 'Landmark, gate code, or preferred delivery time...'
            }
            className="w-full px-3 py-2 bg-stone-50/70 border border-stone-200 rounded-xl text-[12px] text-stone-800 placeholder:text-stone-400 resize-none focus:bg-white focus:outline-hidden focus:border-[#b55b1f] focus:ring-2 focus:ring-[#b55b1f]/15 transition-all"
          />
        </section>

        {/* Order Summary */}
        {preview && (
          <section className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-[0_1px_4px_rgba(28,25,23,0.04)]">
            <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center shrink-0">
                  <ReceiptText className="w-4 h-4" />
                </span>
                <h2 className="text-[13.5px] font-bold text-stone-900">Order Summary</h2>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[10.5px] font-semibold tabular-nums">
                {preview.cart.totalQty} {preview.cart.totalQty === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="p-4 space-y-3">
              <div className="space-y-2 text-[12px]">
                <div className="flex items-center justify-between text-stone-600">
                  <span>Item Subtotal</span>
                  <span className="tabular-nums font-medium text-stone-800">{formatINR(preview.pricing.subtotal)}</span>
                </div>
                {preview.pricing.couponDiscount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span>Coupon Discount</span>
                      {appliedCouponCode && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200/80 font-mono text-[9.5px] font-bold text-emerald-800">
                          {appliedCouponCode}
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums font-semibold">−{formatINR(preview.pricing.couponDiscount)}</span>
                  </div>
                )}
                {preview.pricing.loyaltyDiscount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>
                      Loyalty Points{appliedPoints > 0 ? ` (${appliedPoints.toLocaleString('en-IN')} pts)` : ''}
                    </span>
                    <span className="tabular-nums font-semibold">−{formatINR(preview.pricing.loyaltyDiscount)}</span>
                  </div>
                )}
              </div>

              {/* Payable Total */}
              <div className="pt-3 border-t border-stone-100 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13.5px] font-bold text-stone-900">Payable Total</span>
                  <span className="text-[18px] font-black text-ink-900 tabular-nums tracking-tight">
                    {formatINR(preview.pricing.finalAmount)}
                  </span>
                </div>
                <p className="text-[10.5px] text-stone-400 tabular-nums flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-stone-400 shrink-0" />
                  <span>
                    Inclusive of {preview.pricing.taxRatePercent}% GST ({formatINR(preview.pricing.taxAmount)})
                  </span>
                </p>
              </div>

              {/* Savings Banner */}
              {totalSavings > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200/75 text-emerald-800 text-[11px] font-bold tabular-nums">
                  <BadgePercent className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>You&apos;re saving {formatINR(totalSavings)} on this order!</span>
                </div>
              )}

              {/* Pickup Advance Breakdown */}
              {fulfillment === 'pickup' && (
                <div className="rounded-xl bg-[#FFF8F3] border border-[#b55b1f]/20 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#964917]">
                    <span>Store Pickup Payment Split</span>
                    <span className="tabular-nums">{pickupAdvancePercent}% / {balancePercent}%</span>
                  </div>

                  {/* Proportional split bar */}
                  <div className="w-full h-1.5 rounded-full bg-[#b55b1f]/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#b55b1f]"
                      style={{ width: `${Math.min(100, Math.max(0, pickupAdvancePercent))}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-white border border-[#b55b1f]/20 px-2.5 py-2">
                      <span className="flex items-center gap-1.5 text-[10px] font-semibold text-[#964917]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#b55b1f] shrink-0" />
                        Pay Now ({pickupAdvancePercent}%)
                      </span>
                      <p className="text-[13.5px] font-black text-[#964917] tabular-nums mt-0.5 leading-tight">
                        {formatINR(pickupAdvanceAmount)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white border border-stone-200/80 px-2.5 py-2">
                      <span className="flex items-center gap-1.5 text-[10px] font-semibold text-stone-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-stone-300 shrink-0" />
                        At Store ({balancePercent}%)
                      </span>
                      <p className="text-[13.5px] font-black text-stone-900 tabular-nums mt-0.5 leading-tight">
                        {formatINR(pickupBalanceDue)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        <button
          type="submit"
          disabled={placing || !preview || (fulfillment === 'pickup' && (!advanceAcknowledged || !pickupDate || pickupDate < todayIST))}
          className="w-full py-3 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white text-sm font-bold shadow-xs cursor-pointer disabled:opacity-50"
        >
          {placing
            ? placingLabel
            : fulfillment === 'pickup'
              ? onlinePaymentEnabled && pickupAdvanceAmount >= 1
                ? `Pay ${pickupAdvancePercent}% Advance & Place Order · ${formatINR(pickupAdvanceAmount)}`
                : `Confirm Pickup & ${pickupAdvancePercent}% Online Advance${preview ? ` · ${formatINR(pickupAdvanceAmount)}` : ''}`
              : paymentMethod === 'online' && onlinePaymentEnabled && preview?.pricing?.finalAmount >= 1
                ? `Pay ${formatINR(preview.pricing.finalAmount)} & Place Order`
                : `Place Order${preview ? ` · ${formatINR(preview.pricing.finalAmount)}` : ''}`}
        </button>
      </form>
    </div>
  );
};

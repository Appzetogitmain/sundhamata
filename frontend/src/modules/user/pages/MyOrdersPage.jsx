import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  CreditCard,
  FileText,
  Loader2,
  MapPin,
  Package,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { shopService } from '../../../services/shopService';
import { formatCalendarDate, formatDate, formatINR } from '../../../utils/formatters';
import { payOrderWithRazorpay } from '../../../utils/razorpay';

const STATUS_BADGES = {
  placed: 'bg-amber-50 text-amber-800 border-amber-200',
  confirmed: 'bg-blue-50 text-blue-800 border-blue-200',
  packed: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  shipped: 'bg-purple-50 text-purple-800 border-purple-200',
  ready_for_pickup: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

const ADVANCE_STATUS_META = {
  pending: { label: 'Pending Payment', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  paid: { label: 'Paid', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  refunded: { label: 'Refunded', className: 'bg-stone-100 text-stone-700 border-stone-200' },
};

const PAYMENT_STATUS_META = {
  pending: { label: 'Payment Pending', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  partially_paid: { label: 'Partially Paid', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  paid: { label: 'Paid', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  failed: { label: 'Payment Failed', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  refunded: { label: 'Refunded', className: 'bg-stone-100 text-stone-700 border-stone-200' },
};

const DELIVERY_STEPS = [
  { key: 'placed', label: 'Order Placed', desc: 'Your order has been received.' },
  { key: 'confirmed', label: 'Confirmed', desc: 'Store has confirmed your order.' },
  { key: 'packed', label: 'Packed', desc: 'Your item has been packed.' },
  { key: 'shipped', label: 'Out for Delivery', desc: 'Your order is on the way to you.' },
  { key: 'delivered', label: 'Delivered', desc: 'Order delivered to your address.' },
];

const PICKUP_STEPS = [
  { key: 'placed', label: 'Order Placed', desc: 'Your pickup booking has been received.' },
  { key: 'confirmed', label: 'Confirmed', desc: 'Store has confirmed your booking.' },
  { key: 'packed', label: 'Packed', desc: 'Item is packed and reserved for you.' },
  { key: 'ready_for_pickup', label: 'Ready for Pickup', desc: 'Visit Sundhamata Mobile to collect.' },
  { key: 'delivered', label: 'Picked Up', desc: 'Order collected from the store.' },
];

const formatStepTime = (dateInput) => {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
};

const OrderTrackingTimeline = ({ order }) => {
  const isPickup = order.fulfillment === 'pickup';
  const baseSteps = isPickup ? PICKUP_STEPS : DELIVERY_STEPS;
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];

  // Map latest history entry per status key so real timestamps/notes show on each step
  const historyByStatus = {};
  for (const h of history) {
    if (h?.status) historyByStatus[h.status] = h;
  }

  let steps;
  if (order.status === 'cancelled') {
    const reached = baseSteps
      .filter((s) => s.key === 'placed' || Boolean(historyByStatus[s.key]))
      .map((s) => ({
        ...s,
        state: 'done',
        entry: historyByStatus[s.key] ?? null,
        at:
          historyByStatus[s.key]?.at ??
          (s.key === 'placed' ? order.createdAt : null),
      }));
    steps = [
      ...reached,
      {
        key: 'cancelled',
        label: 'Order Cancelled',
        desc: order.cancelReason || 'This order was cancelled.',
        state: 'cancelled',
        entry: historyByStatus.cancelled ?? null,
        at: historyByStatus.cancelled?.at ?? order.cancelledAt ?? null,
      },
    ];
  } else {
    const currentIdx = baseSteps.findIndex((s) => s.key === order.status);
    steps = baseSteps.map((s, idx) => {
      const entry = historyByStatus[s.key] ?? null;
      const isDone = currentIdx >= 0 && idx < currentIdx;
      const isCurrent = idx === currentIdx;
      const state = isDone
        ? 'done'
        : isCurrent
          ? s.key === 'delivered'
            ? 'done'
            : 'current'
          : 'upcoming';
      const fallbackAt =
        s.key === 'placed'
          ? order.createdAt
          : s.key === 'delivered'
            ? order.deliveredAt
            : null;
      return {
        ...s,
        state,
        entry,
        at: isDone || isCurrent ? entry?.at ?? fallbackAt : null,
      };
    });
  }

  return (
    <div className="pt-3 mt-2 border-t border-stone-100">
      <div className="flex flex-col">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const nextStep = !isLast ? steps[idx + 1] : null;
          const lineClass =
            nextStep?.state === 'cancelled'
              ? 'bg-rose-300'
              : step.state === 'done' && (nextStep?.state === 'done' || nextStep?.state === 'current')
                ? 'bg-emerald-500'
                : 'bg-stone-200';
          const isReached = step.state !== 'upcoming';
          const noteText =
            step.state === 'cancelled'
              ? order.cancelReason || step.entry?.note || step.desc
              : step.entry?.note &&
                  step.entry.note.toLowerCase() !== 'home delivery order placed'
                ? step.entry.note
                : step.desc;

          return (
            <div key={step.key} className="flex items-stretch gap-3">
              {/* Vertical rail + node */}
              <div className="flex flex-col items-center w-5 shrink-0">
                <div
                  className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    step.state === 'done'
                      ? 'bg-emerald-600 text-white'
                      : step.state === 'current'
                        ? 'bg-emerald-600 text-white ring-4 ring-emerald-100'
                        : step.state === 'cancelled'
                          ? 'bg-rose-500 text-white ring-4 ring-rose-100'
                          : 'bg-white border-2 border-stone-300'
                  }`}
                >
                  {step.state === 'done' && <Check className="w-3 h-3 stroke-[3]" />}
                  {step.state === 'current' && <span className="w-2 h-2 rounded-full bg-white" />}
                  {step.state === 'cancelled' && <X className="w-3 h-3 stroke-[3]" />}
                </div>
                {!isLast && <div className={`w-0.5 flex-1 min-h-[24px] my-0.5 ${lineClass}`} />}
              </div>

              {/* Step details */}
              <div className={`${isLast ? 'pb-0.5' : 'pb-4'} flex-1 min-w-0`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span
                    className={`text-[12.5px] leading-snug ${
                      step.state === 'cancelled'
                        ? 'font-bold text-rose-700'
                        : step.state === 'current'
                          ? 'font-bold text-emerald-700'
                          : isReached
                            ? 'font-semibold text-stone-900'
                            : 'font-medium text-stone-400'
                    }`}
                  >
                    {step.label}
                  </span>
                  {step.at && (
                    <span className="text-[10.5px] text-stone-500 tabular-nums">
                      {formatStepTime(step.at)}
                    </span>
                  )}
                </div>
                {isReached && noteText && (
                  <p
                    className={`text-[11px] mt-0.5 leading-snug ${
                      step.state === 'cancelled' ? 'text-rose-600' : 'text-stone-500'
                    }`}
                  >
                    {noteText}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const MyOrdersPage = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);

  useEffect(() => {
    shopService
      .listOrders()
      .then((res) => setItems(res.items ?? []))
      .catch(() => setItems([]));
  }, []);

  return (
    <div className="flex-1 flex flex-col bg-[#FFFBF7] w-full min-w-0 max-w-full pb-8">
      <header className="sticky top-0 z-20 bg-[#b55b1f] text-white px-3 py-3 flex items-center gap-2 shadow-sm">
        <button type="button" onClick={() => navigate(-1)} className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer" aria-label="Back">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-bold">My Orders</h1>
      </header>

      <div className="p-4 space-y-3">
        {!items && <div className="h-28 rounded-2xl bg-white border border-stone-200 animate-pulse" />}
        {items?.length === 0 && (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-3">
            <Package className="w-10 h-10 text-stone-300 mx-auto" />
            <p className="text-sm font-bold text-stone-900">No online orders yet</p>
            <button type="button" onClick={() => navigate('/shop')} className="px-5 py-2.5 rounded-xl bg-[#b55b1f] text-white text-xs font-bold cursor-pointer">
              Start Shopping
            </button>
          </div>
        )}
        {items?.map((o) => (
          <Link
            key={o.id}
            to={`/orders/${o.id}`}
            className="block bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-stone-900">{o.orderCode}</span>
              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${STATUS_BADGES[o.status] ?? 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                {o.statusLabel}
              </span>
            </div>
            <p className="text-xs font-semibold text-stone-800 truncate">
              {o.items[0]?.name}{o.items.length > 1 ? ` + ${o.items.length - 1} more` : ''}
            </p>
            <div className="flex items-center justify-between text-[11px] text-stone-500">
              <span>
                {formatDate(o.createdAt)} · {o.fulfillment === 'pickup' ? 'Store Pickup' : 'Delivery'}
                {o.fulfillment === 'pickup' && o.pickupDate ? ` (${formatCalendarDate(o.pickupDate)})` : ''}
              </span>
              <span className="font-black text-stone-900 tabular-nums">{formatINR(o.pricing.finalAmount)}</span>
            </div>
            {o.fulfillment === 'pickup' && o.payment?.advanceAmount > 0 && (
              <div className="flex items-center justify-between text-[10.5px] pt-1.5 border-t border-stone-100 text-[#964917]">
                <span className="font-semibold">
                  {o.payment.advancePercent || 10}% Adv: {formatINR(o.payment.advanceAmount)}
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${ADVANCE_STATUS_META[o.payment.advanceStatus]?.className ?? 'bg-stone-100 text-stone-600 border-stone-200'}`}>
                  {ADVANCE_STATUS_META[o.payment.advanceStatus]?.label ?? o.payment.advanceStatus}
                </span>
              </div>
            )}
            {o.fulfillment === 'delivery' && o.payment?.method === 'online' && (
              <div className="flex items-center justify-between text-[10.5px] pt-1.5 border-t border-stone-100 text-stone-600">
                <span className="font-semibold inline-flex items-center gap-1">
                  <CreditCard className="w-3 h-3 text-[#b55b1f]" />
                  Online Payment
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${PAYMENT_STATUS_META[o.payment.status]?.className ?? 'bg-stone-100 text-stone-600 border-stone-200'}`}>
                  {PAYMENT_STATUS_META[o.payment.status]?.label ?? o.payment.status}
                </span>
              </div>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
};

export const MyOrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [order, setOrder] = useState(null);
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState(() => location.state?.paymentNotice ?? null);

  useEffect(() => {
    shopService
      .getOrder(id)
      .then(setOrder)
      .catch((err) => setError(err.message || 'Order not found'));
    shopService
      .getPaymentConfig()
      .then((cfg) => setOnlinePaymentEnabled(Boolean(cfg?.enabled)))
      .catch(() => {});
  }, [id]);

  const handlePayNow = async () => {
    setPaying(true);
    setError('');
    setPaymentNotice(null);
    try {
      const result = await payOrderWithRazorpay(id);
      if (result.order) setOrder(result.order);
      else {
        shopService.getOrder(id).then(setOrder).catch(() => {});
      }
      setPaymentNotice(result);
    } catch (err) {
      setError(err.message || 'Could not start online payment');
    } finally {
      setPaying(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setError('');
    try {
      setOrder(await shopService.cancelOrder(id, 'Cancelled by customer'));
    } catch (err) {
      setError(err.message || 'Could not cancel order');
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    return (
      <div className="flex-1 flex flex-col bg-[#FFFBF7] min-h-screen">
        <header className="bg-[#b55b1f] text-white px-3 py-3 flex items-center gap-2">
          <button type="button" onClick={() => navigate('/orders')} className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer" aria-label="Back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="text-[15px] font-bold">Order Details</span>
        </header>
        <div className="p-6 text-center text-xs text-stone-500">{error || 'Loading order...'}</div>
      </div>
    );
  }

  const canCancel = ['placed', 'confirmed'].includes(order.status) && !order.billing?.purchaseId;
  const isPickup = order.fulfillment === 'pickup';
  const payableOnlineAmount =
    order.payment?.method === 'online'
      ? isPickup
        ? order.payment.advanceAmount || 0
        : order.pricing.finalAmount || 0
      : 0;
  const needsOnlinePayment =
    onlinePaymentEnabled &&
    order.payment?.method === 'online' &&
    order.status !== 'cancelled' &&
    !order.billing?.purchaseId &&
    payableOnlineAmount >= 1 &&
    (isPickup ? order.payment.advanceStatus === 'pending' : order.payment.status !== 'paid');
  const paymentBadge = PAYMENT_STATUS_META[order.payment?.status] ?? {
    label: order.payment?.status,
    className: 'bg-stone-100 text-stone-700 border-stone-200',
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FFFBF7] w-full min-w-0 max-w-full pb-12">
      <header className="sticky top-0 z-20 bg-[#b55b1f] text-white px-3 py-3 flex items-center gap-2 shadow-sm">
        <button type="button" onClick={() => navigate('/orders')} className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer" aria-label="Back">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-bold font-mono">{order.orderCode}</h1>
      </header>

      <div className="p-4 space-y-3 text-xs">
        {error && <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">{error}</div>}

        {paymentNotice?.status === 'paid' && (
          <div className="px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Payment confirmed via Razorpay
              {order.payment?.gatewayPaymentId ? ` (${order.payment.gatewayPaymentId})` : ''}. Thank you!
            </span>
          </div>
        )}
        {(paymentNotice?.status === 'failed' || paymentNotice?.status === 'verify_error') && (
          <div className="px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{paymentNotice.errorMessage || 'Payment could not be completed. Please try again.'}</span>
          </div>
        )}
        {paymentNotice?.status === 'dismissed' && (
          <div className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{paymentNotice.errorMessage || 'Payment window closed. You can complete payment below.'}</span>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-stone-900 text-sm flex items-center gap-1.5">
              {order.status === 'cancelled' ? <XCircle className="w-4 h-4 text-rose-500" /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              {order.statusLabel}
            </span>
            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${STATUS_BADGES[order.status]}`}>
              {order.statusLabel}
            </span>
          </div>
          <p className="text-stone-500">Placed on {formatDate(order.createdAt)}</p>
          <OrderTrackingTimeline order={order} />
          {order.billing?.purchaseId && (
            <Link
              to={`/purchases/${order.billing.purchaseId}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold"
            >
              <FileText className="w-3.5 h-3.5" /> View GST Invoice ({order.billing.invoiceNumber})
            </Link>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2.5 shadow-2xs">
          <h2 className="font-bold text-stone-900 text-sm">Items</h2>
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between gap-2 py-1 border-b border-stone-100 last:border-0">
              <div>
                <p className="font-semibold text-stone-900">{item.name}</p>
                <p className="text-[10.5px] text-stone-500">
                  {[item.variant, item.color, item.grade ? `Grade ${item.grade}` : null].filter(Boolean).join(' | ')} · Qty {item.qty}
                </p>
              </div>
              <span className="font-bold tabular-nums">{formatINR(item.lineTotal)}</span>
            </div>
          ))}
          <div className="pt-2 border-t border-stone-100 space-y-1">
            <div className="flex justify-between text-stone-600"><span>Subtotal</span><span className="tabular-nums">{formatINR(order.pricing.subtotal)}</span></div>
            {order.pricing.couponDiscount > 0 && <div className="flex justify-between text-emerald-700"><span>Coupon</span><span className="tabular-nums">−{formatINR(order.pricing.couponDiscount)}</span></div>}
            {order.pricing.loyaltyDiscount > 0 && <div className="flex justify-between text-emerald-700"><span>Points</span><span className="tabular-nums">−{formatINR(order.pricing.loyaltyDiscount)}</span></div>}
            <div className="flex justify-between text-sm font-black text-stone-900 pt-1"><span>Total</span><span className="tabular-nums">{formatINR(order.pricing.finalAmount)}</span></div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-1.5 shadow-2xs">
          <div className="font-bold text-stone-900 text-sm flex items-center gap-1.5">
            {order.fulfillment === 'pickup' ? <Store className="w-4 h-4 text-[#b55b1f]" /> : <Truck className="w-4 h-4 text-[#b55b1f]" />}
            {order.fulfillment === 'pickup' ? 'Store Pickup' : 'Delivery Address'}
          </div>
          {order.fulfillment === 'delivery' && order.shippingAddress ? (
            <p className="text-stone-600 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
              <span>
                {order.shippingAddress.name} ({order.shippingAddress.mobile}) — {order.shippingAddress.addressLine}, {order.shippingAddress.city} - {order.shippingAddress.pincode}
              </span>
            </p>
          ) : (
            <div className="space-y-1.5 text-stone-600">
              {order.pickupDate && (
                <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF8F3] border border-[#b55b1f]/20 text-[#964917] font-semibold">
                  <CalendarDays className="w-3.5 h-3.5" />
                  Pickup Date: {formatCalendarDate(order.pickupDate)}
                </p>
              )}
              <p>Collect at Sundhamata Mobile store counter after {order.payment?.advancePercent || 10}% online booking advance verification.</p>
            </div>
          )}
        </div>

        {order.fulfillment === 'pickup' && order.payment?.advanceAmount > 0 && (
          <div className="bg-[#FFF8F3] rounded-2xl border border-[#b55b1f]/30 p-4 space-y-2 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#964917] text-sm">
                {order.payment.advancePercent || 10}% Pickup Advance
              </h2>
              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${ADVANCE_STATUS_META[order.payment.advanceStatus]?.className ?? 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                {ADVANCE_STATUS_META[order.payment.advanceStatus]?.label ?? order.payment.advanceStatus}
              </span>
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-stone-800">
                <span>Advance ({order.payment.advancePercent || 10}%)</span>
                <span className="font-bold tabular-nums">{formatINR(order.payment.advanceAmount)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Balance Due at Store</span>
                <span className="font-semibold tabular-nums text-stone-900">{formatINR(order.payment.balanceDueAtStore)}</span>
              </div>
              {(order.payment.gatewayPaymentId || order.payment.advanceReference) && (
                <div className="flex justify-between text-stone-600 pt-1 border-t border-[#b55b1f]/15">
                  <span>Payment ID</span>
                  <span className="font-mono font-semibold text-stone-900">
                    {order.payment.gatewayPaymentId || order.payment.advanceReference}
                  </span>
                </div>
              )}
              {order.payment.failureReason && order.payment.advanceStatus === 'pending' && (
                <p className="text-[11px] text-rose-700 pt-1">{order.payment.failureReason}</p>
              )}
            </div>
            {needsOnlinePayment && (
              <button
                type="button"
                disabled={paying}
                onClick={handlePayNow}
                className="w-full py-2.5 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {paying
                  ? 'Opening Razorpay...'
                  : order.payment.status === 'failed'
                    ? `Retry ${order.payment.advancePercent || 10}% Advance · ${formatINR(order.payment.advanceAmount)}`
                    : `Pay ${order.payment.advancePercent || 10}% Advance Now · ${formatINR(order.payment.advanceAmount)}`}
              </button>
            )}
            {order.payment.advanceStatus === 'pending' && order.status !== 'cancelled' && !needsOnlinePayment && (
              <p className="text-[11px] text-stone-600 pt-1">
                Please complete your {order.payment.advancePercent || 10}% online booking advance. Our store team will verify and confirm your pickup{order.pickupDate ? ` for ${formatCalendarDate(order.pickupDate)}` : ''}.
              </p>
            )}
          </div>
        )}

        {order.fulfillment === 'delivery' && order.payment?.method === 'online' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-stone-900 text-sm inline-flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-[#b55b1f]" />
                Online Payment (Razorpay)
              </h2>
              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${paymentBadge.className}`}>
                {paymentBadge.label}
              </span>
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-stone-700">
                <span>Order Amount</span>
                <span className="font-bold tabular-nums">{formatINR(order.pricing.finalAmount)}</span>
              </div>
              {order.payment.gatewayPaymentId && (
                <div className="flex justify-between text-stone-600 pt-1 border-t border-stone-100">
                  <span>Payment ID</span>
                  <span className="font-mono font-semibold text-stone-900">{order.payment.gatewayPaymentId}</span>
                </div>
              )}
              {order.payment.failureReason && order.payment.status === 'failed' && (
                <p className="text-[11px] text-rose-700 pt-1">{order.payment.failureReason}</p>
              )}
            </div>
            {needsOnlinePayment && (
              <button
                type="button"
                disabled={paying}
                onClick={handlePayNow}
                className="w-full py-2.5 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {paying
                  ? 'Opening Razorpay...'
                  : order.payment.status === 'failed'
                    ? `Retry Payment · ${formatINR(order.pricing.finalAmount)}`
                    : `Pay Now · ${formatINR(order.pricing.finalAmount)}`}
              </button>
            )}
          </div>
        )}

        {canCancel && (
          <button
            type="button"
            disabled={busy}
            onClick={handleCancel}
            className="w-full py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Cancelling...' : 'Cancel Order'}
          </button>
        )}
      </div>
    </div>
  );
};

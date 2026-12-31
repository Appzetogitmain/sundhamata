import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CheckCircle2, MapPin, PackageCheck, Store, Truck, XCircle } from 'lucide-react';
import { ORDER_STATUS_META, adminOrderService } from '../../../services/adminOrderService';
import { formatCalendarDate, formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

const STATUS_ACTIONS = [
  { status: 'confirmed', label: 'Confirm Order' },
  { status: 'packed', label: 'Mark Packed' },
  { status: 'shipped', label: 'Out for Delivery' },
  { status: 'ready_for_pickup', label: 'Ready for Pickup' },
  { status: 'delivered', label: 'Mark Delivered' },
];

const ADVANCE_STATUS_META = {
  pending: { label: 'Pending', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  paid: { label: 'Paid', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  refunded: { label: 'Refunded', className: 'bg-stone-100 text-stone-700 border-stone-200' },
};

export const OrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);

  useEffect(() => {
    let active = true;
    adminOrderService
      .get(id)
      .then((o) => {
        if (!active) return;
        setOrder(o);
      })
      .catch((err) => {
        if (active) showError('Error', err.message || 'Could not load order.');
      });
    return () => {
      active = false;
    };
  }, [id, showError]);

  const changeStatus = async (status) => {
    setBusy(true);
    try {
      const updated = await adminOrderService.updateStatus(id, {
        status,
        note: note.trim() || undefined,
      });
      setOrder(updated);
      setNote('');
      showSuccess('Status updated', `${updated.orderCode} is now ${ORDER_STATUS_META[status]?.label ?? status}.`);
    } catch (err) {
      showError('Update failed', err.message || 'Could not update order status.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      const updated = await adminOrderService.updateStatus(id, {
        status: 'cancelled',
        note: cancelReason.trim() || 'Cancelled by store',
      });
      setOrder(updated);
      setShowCancel(false);
      showSuccess('Order cancelled', 'Stock has been restored and any points/coupon refunded.');
    } catch (err) {
      showError('Cancel failed', err.message || 'Could not cancel order.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAdvancePaid = async (nextStatus = order.status) => {
    setBusy(true);
    try {
      const updated = await adminOrderService.updateStatus(id, {
        status: nextStatus,
        advanceStatus: 'paid',
        note: '10% online pickup advance received',
      });
      setOrder(updated);
      showSuccess(
        nextStatus !== order.status ? 'Advance verified & confirmed' : 'Advance verified',
        `Marked ${updated.orderCode} 10% pickup advance as paid.`
      );
    } catch (err) {
      showError('Update failed', err.message || 'Could not mark advance as paid.');
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    return (
      <div className="max-w-5xl mx-auto p-6 text-xs text-stone-400">
        Loading order details...
      </div>
    );
  }

  const meta = ORDER_STATUS_META[order.status] ?? { label: order.status, className: 'bg-stone-100 text-stone-700 border-stone-200' };
  const isClosed = order.status === 'cancelled';

  return (
    <div className="space-y-5 max-w-5xl mx-auto text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/admin/orders" className="p-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-600">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-stone-900 font-mono">{order.orderCode}</h1>
              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${meta.className}`}>
                {meta.label}
              </span>
              {order.billing?.invoiceNumber && (
                <Link
                  to={`/admin/purchases/${order.billing.purchaseId}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold hover:underline"
                >
                  <PackageCheck className="w-3 h-3" /> Billed: {order.billing.invoiceNumber}
                </Link>
              )}
            </div>
            <p className="text-stone-500 mt-0.5">
              {order.customer.name} · {order.customer.mobile} · Placed {formatDate(order.createdAt)}
            </p>
          </div>
        </div>
        {!isClosed && !order.billing?.purchaseId && order.status !== 'delivered' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowCancel(true)}
            className="py-2 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" /> Cancel & Restock
          </button>
        )}
      </div>

      {order.fulfillment === 'pickup' && order.payment?.advanceAmount > 0 && !isClosed && (
        <div className={`rounded-xl border p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          order.payment.advanceStatus === 'pending'
            ? 'bg-[#FFF8F3] border-[#b55b1f]/35'
            : 'bg-emerald-50/60 border-emerald-200'
        }`}>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Store className={`w-4 h-4 ${order.payment.advanceStatus === 'pending' ? 'text-[#b55b1f]' : 'text-emerald-700'}`} />
              <h2 className={`text-sm font-semibold ${order.payment.advanceStatus === 'pending' ? 'text-[#964917]' : 'text-emerald-900'}`}>
                Store Pickup · {order.payment.advancePercent || 10}% Online Advance
              </h2>
              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${ADVANCE_STATUS_META[order.payment.advanceStatus]?.className ?? 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                {ADVANCE_STATUS_META[order.payment.advanceStatus]?.label ?? order.payment.advanceStatus}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-stone-700 tabular-nums">
              <span>Advance: <strong className="text-stone-900">{formatINR(order.payment.advanceAmount)}</strong></span>
              <span>Balance at Store: <strong className="text-stone-900">{formatINR(order.payment.balanceDueAtStore)}</strong></span>
              {order.pickupDate && (
                <span className="inline-flex items-center gap-1 text-[#964917] font-semibold">
                  <CalendarDays className="w-3.5 h-3.5" />
                  Pickup: {formatCalendarDate(order.pickupDate)}
                </span>
              )}
            </div>
          </div>

          {order.payment.advanceStatus === 'pending' && (
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleMarkAdvancePaid(order.status)}
                className="py-2 px-3.5 rounded-lg bg-[#b55b1f] hover:bg-[#964917] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                Mark 10% Advance Paid
              </button>
              {order.status === 'placed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleMarkAdvancePaid('confirmed')}
                  className="py-2 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  Verify &amp; Confirm Order
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!isClosed && (
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-3 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-stone-900">Order Status Actions</h2>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional status note sent to customer..."
              className="px-3 py-1.5 border border-stone-200 rounded-lg sm:w-72 focus:outline-hidden focus:border-brand-600"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {STATUS_ACTIONS.map((a) => {
              const active = order.status === a.status;
              const requiresBill = a.status === 'delivered' && !order.billing?.purchaseId;
              if (order.fulfillment === 'pickup' && a.status === 'shipped') return null;
              if (order.fulfillment === 'delivery' && a.status === 'ready_for_pickup') return null;
              return (
                <button
                  key={a.status}
                  type="button"
                  disabled={busy || active || requiresBill}
                  title={requiresBill ? 'Generate the GST sales bill first before marking Delivered' : undefined}
                  onClick={() => changeStatus(a.status)}
                  className={`px-3.5 py-2 rounded-lg border font-medium cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-brand-600 border-brand-600 text-white'
                      : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {active ? `✓ ${ORDER_STATUS_META[a.status]?.label}` : a.label}
                </button>
              );
            })}
          </div>
          {!order.billing?.purchaseId && order.status !== 'delivered' && (
            <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
              Generate the GST sales bill below before marking this order as <strong>Delivered</strong>.
            </p>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 shadow-2xs space-y-3">
            <h2 className="text-sm font-semibold text-stone-900">Ordered Items</h2>
            <div className="divide-y divide-stone-100">
              {order.items.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-semibold text-stone-900 block">{item.name}</span>
                    <span className="text-stone-500">
                      {[item.variant, item.color, item.grade ? `Grade ${item.grade}` : null, item.unitCode].filter(Boolean).join(' · ') || 'Standard'}
                      {' · '}Qty {item.qty} × {formatINR(item.unitPrice)}
                    </span>
                    {item.itemType === 'refurbished' && (
                      <Link to={`/admin/refurbished/${item.refId}`} className="block text-[11px] text-brand-700 hover:underline mt-0.5">
                        Open refurbished unit ({item.unitCode}) →
                      </Link>
                    )}
                  </div>
                  <span className="font-semibold text-stone-900 tabular-nums shrink-0">{formatINR(item.lineTotal)}</span>
                </div>
              ))}
            </div>
          </div>

          {!isClosed && !order.billing?.purchaseId && (
            <div className="bg-emerald-50/60 rounded-xl border border-emerald-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <h2 className="text-sm font-semibold">Generate Bill in Sales</h2>
                </div>
                <p className="text-emerald-800/80 leading-relaxed">
                  Opens the Add Sale form pre-filled with this order so you can enter IMEI/warranty, upload the <strong>product photo &amp; bill file</strong>, and finalize the GST invoice. The order is marked <strong>Delivered</strong> once the sale bill is saved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/admin/purchases/new?orderId=${order.id}`)}
                className="py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                Generate Bill in Sales →
              </button>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 shadow-2xs space-y-2.5">
            <h2 className="text-sm font-semibold text-stone-900">Summary</h2>
            <div className="flex justify-between text-stone-600"><span>Subtotal</span><span className="tabular-nums">{formatINR(order.pricing.subtotal)}</span></div>
            {order.pricing.couponDiscount > 0 && (
              <div className="flex justify-between text-emerald-700"><span>Coupon ({order.coupon?.code})</span><span className="tabular-nums">−{formatINR(order.pricing.couponDiscount)}</span></div>
            )}
            {order.pricing.loyaltyDiscount > 0 && (
              <div className="flex justify-between text-emerald-700"><span>Points ({order.loyalty.pointsRedeemed} pts)</span><span className="tabular-nums">−{formatINR(order.pricing.loyaltyDiscount)}</span></div>
            )}
            <div className="flex justify-between pt-2 border-t border-stone-100 text-sm font-bold text-stone-900">
              <span>Payable Total</span><span className="tabular-nums">{formatINR(order.pricing.finalAmount)}</span>
            </div>
            <div className="text-[11px] text-stone-400">
              Incl. GST ({order.pricing.taxRatePercent}%): {formatINR(order.pricing.taxAmount)} · Payment: <strong className="text-stone-600 uppercase">{order.payment.method.replace(/_/g, ' ')} ({order.payment.status.replace(/_/g, ' ')})</strong>
            </div>
            {(order.payment?.provider === 'razorpay' || order.payment?.gatewayPaymentId || order.payment?.failureReason) && (
              <div className="pt-2 mt-2 border-t border-stone-100 space-y-1 text-[11px]">
                {order.payment.provider === 'razorpay' && (
                  <div className="flex justify-between text-stone-600">
                    <span>Gateway</span>
                    <span className="font-semibold text-stone-900">Razorpay</span>
                  </div>
                )}
                {order.payment.paidAmount > 0 && (
                  <div className="flex justify-between text-stone-600">
                    <span>Paid Online</span>
                    <span className="font-semibold tabular-nums text-emerald-700">{formatINR(order.payment.paidAmount)}</span>
                  </div>
                )}
                {order.payment.gatewayPaymentId && (
                  <div className="flex justify-between gap-2 text-stone-600">
                    <span>Payment ID</span>
                    <span className="font-mono font-semibold text-stone-900 truncate">{order.payment.gatewayPaymentId}</span>
                  </div>
                )}
                {order.payment.gatewayOrderId && (
                  <div className="flex justify-between gap-2 text-stone-600">
                    <span>Gateway Order</span>
                    <span className="font-mono text-stone-700 truncate">{order.payment.gatewayOrderId}</span>
                  </div>
                )}
                {order.payment.failureReason && order.payment.status === 'failed' && (
                  <p className="text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2 py-1 mt-1">
                    Last failure: {order.payment.failureReason}
                  </p>
                )}
              </div>
            )}
            {order.fulfillment === 'pickup' && order.payment?.advanceAmount > 0 && (
              <div className="pt-3 mt-2 border-t border-stone-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-stone-800">
                    Pickup Advance ({order.payment.advancePercent || 10}%)
                  </span>
                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${ADVANCE_STATUS_META[order.payment.advanceStatus]?.className ?? 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                    {ADVANCE_STATUS_META[order.payment.advanceStatus]?.label ?? order.payment.advanceStatus}
                  </span>
                </div>
                <div className="flex justify-between text-stone-700">
                  <span>Advance Amount</span>
                  <span className="font-bold tabular-nums">{formatINR(order.payment.advanceAmount)}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Balance at Store</span>
                  <span className="font-semibold tabular-nums">{formatINR(order.payment.balanceDueAtStore)}</span>
                </div>
                {order.payment.advanceReference && (
                  <div className="flex justify-between text-stone-600">
                    <span>Ref ID</span>
                    <span className="font-mono font-semibold text-stone-900">{order.payment.advanceReference}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 p-5 shadow-2xs space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-stone-900 text-sm">
              {order.fulfillment === 'pickup' ? <Store className="w-4 h-4 text-brand-600" /> : <Truck className="w-4 h-4 text-brand-600" />}
              {order.fulfillment === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
            </div>
            {order.fulfillment === 'delivery' && order.shippingAddress ? (
              <div className="text-stone-600 space-y-0.5 leading-relaxed">
                <p className="font-medium text-stone-900 flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-stone-400" />{order.shippingAddress.name}</p>
                <p>{order.shippingAddress.mobile}</p>
                <p>{order.shippingAddress.addressLine}</p>
                <p>{[order.shippingAddress.city, order.shippingAddress.state, order.shippingAddress.pincode].filter(Boolean).join(', ')}</p>
              </div>
            ) : (
              <div className="space-y-1.5 text-stone-600">
                {order.pickupDate && (
                  <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF8F3] border border-[#b55b1f]/20 text-[#964917] font-semibold">
                    <CalendarDays className="w-3.5 h-3.5" />
                    Pickup Date: {formatCalendarDate(order.pickupDate)}
                  </p>
                )}
                <p className="text-stone-500">10% advance paid online; customer will collect &amp; pay balance at the store counter.</p>
              </div>
            )}
            {order.customerNote && (
              <p className="pt-2 border-t border-stone-100 text-stone-500 italic">Note: “{order.customerNote}”</p>
            )}
          </div>

          {order.statusHistory?.length > 0 && (
            <div className="bg-white rounded-xl border border-stone-200/80 p-5 shadow-2xs space-y-2.5">
              <h2 className="text-sm font-semibold text-stone-900">Order Activity</h2>
              <div className="space-y-2.5">
                {[...order.statusHistory].reverse().map((h, i) => (
                  <div key={`${h.status}-${h.at}-${i}`} className="flex gap-2.5 text-[11px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-600 mt-1.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-800">{h.statusLabel}</p>
                      {h.note && <p className="text-stone-600">{h.note}</p>}
                      <p className="text-stone-400">
                        {formatDate(h.at)}{h.byName ? ` · ${h.byName}` : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {showCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50" onClick={() => setShowCancel(false)}>
          <div className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold text-stone-900">Cancel {order.orderCode}?</h3>
            <p className="text-stone-500">This restores product stock, frees any reserved refurbished unit, and refunds redeemed points/coupon.</p>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason (optional)"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCancel(false)} className="px-3.5 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium cursor-pointer">Keep Order</button>
              <button type="button" disabled={busy} onClick={handleCancel} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-medium cursor-pointer disabled:opacity-50">Cancel Order</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

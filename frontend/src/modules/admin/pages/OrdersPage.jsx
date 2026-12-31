import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, PackageCheck, Search, ShoppingCart, Store, Truck } from 'lucide-react';
import { ORDER_STATUS_META, adminOrderService } from '../../../services/adminOrderService';
import { formatCalendarDate, formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

const ADVANCE_BADGE_META = {
  pending: { label: 'Adv Pending', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  paid: { label: 'Adv Paid', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  refunded: { label: 'Adv Refunded', className: 'bg-stone-100 text-stone-600 border-stone-200' },
};

const PAYMENT_BADGE_META = {
  pending: { label: 'Pending', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  partially_paid: { label: 'Partially Paid', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  paid: { label: 'Paid', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  failed: { label: 'Failed', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  refunded: { label: 'Refunded', className: 'bg-stone-100 text-stone-600 border-stone-200' },
};

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'placed', label: 'Placed' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'packed', label: 'Packed' },
  { id: 'shipped', label: 'Out for Delivery' },
  { id: 'ready_for_pickup', label: 'Ready Pickup' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

export const OrdersPage = () => {
  const navigate = useNavigate();
  const { showError } = useToast();
  const [status, setStatus] = useState('all');
  const [fulfillment, setFulfillment] = useState('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await adminOrderService.list({ status, fulfillment, search, limit: 50 });
      setData(res);
    } catch (err) {
      showError('Error', err.message || 'Could not load orders.');
    }
  }, [status, fulfillment, search, showError]);

  useEffect(() => {
    const timer = setTimeout(load, 180);
    return () => clearTimeout(timer);
  }, [load]);

  const counts = data?.counts ?? {};

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Online Orders</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Orders placed from the Customer App. Confirm, dispatch, mark delivered, or convert into a GST bill.
          </p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-stone-200 overflow-x-auto">
        {TABS.map((t) => {
          const active = status === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatus(t.id)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                active ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {t.label}
              {counts[t.id] > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${active ? 'bg-brand-100 text-brand-700' : 'bg-stone-100 text-stone-600'}`}>
                  {counts[t.id]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ORD-001, customer name, mobile, product, invoice..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
          />
        </div>
        <select
          value={fulfillment}
          onChange={(e) => setFulfillment(e.target.value)}
          className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
        >
          <option value="all">All fulfillment</option>
          <option value="delivery">Home Delivery</option>
          <option value="pickup">Store Pickup</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
              <tr>
                <th className="py-2.5 px-5 font-medium">Order</th>
                <th className="py-2.5 px-4 font-medium">Customer</th>
                <th className="py-2.5 px-4 font-medium">Items</th>
                <th className="py-2.5 px-4 font-medium">Type</th>
                <th className="py-2.5 px-4 font-medium text-right">Total</th>
                <th className="py-2.5 px-4 font-medium">Payment</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-5 font-medium text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {!data &&
                [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-5 py-3"><div className="h-4 bg-stone-100 rounded animate-pulse" /></td>
                  </tr>
                ))}
              {data?.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-stone-400">
                    <ShoppingCart className="w-7 h-7 mx-auto mb-2 opacity-60" />
                    No orders match your filters.
                  </td>
                </tr>
              )}
              {data?.items.map((o) => {
                const meta = ORDER_STATUS_META[o.status] ?? { label: o.status, className: 'bg-stone-100 text-stone-700 border-stone-200' };
                const advMeta = ADVANCE_BADGE_META[o.payment?.advanceStatus];
                return (
                  <tr
                    key={o.id}
                    onClick={() => navigate(`/admin/orders/${o.id}`)}
                    className="hover:bg-stone-50/80 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5 whitespace-nowrap">
                      <Link
                        to={`/admin/orders/${o.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-mono font-semibold text-brand-700 hover:underline"
                      >
                        {o.orderCode}
                      </Link>
                      {o.billing?.invoiceNumber && (
                        <span className="flex items-center gap-1 text-[10.5px] text-emerald-700 mt-0.5">
                          <PackageCheck className="w-3 h-3" /> {o.billing.invoiceNumber}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-stone-900 block">{o.customer.name}</span>
                      <span className="text-[11px] text-stone-400 tabular-nums">{o.customer.mobile}</span>
                    </td>
                    <td className="py-3 px-4 text-stone-700 max-w-[240px]">
                      <span className="block truncate">{o.items[0]?.name}</span>
                      {o.items.length > 1 && <span className="text-[10.5px] text-stone-400">+{o.items.length - 1} more item(s)</span>}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-stone-600">
                      <span className="inline-flex items-center gap-1">
                        {o.fulfillment === 'pickup' ? <Store className="w-3.5 h-3.5 text-stone-400" /> : <Truck className="w-3.5 h-3.5 text-stone-400" />}
                        {o.fulfillment === 'pickup' ? 'Store Pickup' : 'Delivery'}
                      </span>
                      {o.fulfillment === 'pickup' && o.pickupDate && (
                        <span className="block text-[10.5px] font-medium text-[#964917] mt-0.5">
                          {formatCalendarDate(o.pickupDate)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-stone-900 tabular-nums">
                      {formatINR(o.pricing.finalAmount)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {o.fulfillment === 'pickup' && o.payment?.advanceAmount > 0 && advMeta ? (
                        <div className="space-y-0.5">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${advMeta.className}`}>
                            {advMeta.label}
                          </span>
                          <span className="block text-[10.5px] text-stone-500 tabular-nums">
                            {o.payment.advancePercent || 10}%: {formatINR(o.payment.advanceAmount)}
                            {o.payment.provider === 'razorpay' ? ' · RZP' : ''}
                          </span>
                        </div>
                      ) : o.payment?.method === 'online' ? (
                        <div className="space-y-0.5">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${PAYMENT_BADGE_META[o.payment.status]?.className ?? 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                            {PAYMENT_BADGE_META[o.payment.status]?.label ?? o.payment.status}
                          </span>
                          <span className="block text-[10.5px] text-stone-500">
                            {o.payment.provider === 'razorpay' ? 'Razorpay' : 'Online'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-stone-500 uppercase">
                          {(o.payment?.method || 'cod').replace(/_/g, ' ')}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-medium ${meta.className}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right text-stone-500 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <span>{formatDate(o.createdAt)}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

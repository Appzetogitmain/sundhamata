import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Headphones, MessageCircle, Phone, Plus } from 'lucide-react';
import { ticketService } from '../../../services/ticketService';
import { useStoreInfo } from '../hooks/useStoreInfo';

const STATUS_STYLE = {
  open: 'bg-sky-50 text-sky-700 border-sky-200',
  in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
  waiting_customer: 'bg-purple-50 text-purple-700 border-purple-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-stone-100 text-stone-600 border-stone-200',
  reopened: 'bg-rose-50 text-rose-700 border-rose-200',
};

const STATUS_LABEL = {
  open: 'Open',
  in_progress: 'In Progress',
  waiting_customer: 'Reply Needed',
  resolved: 'Resolved',
  closed: 'Closed',
  reopened: 'Reopened',
};

export const SupportPage = () => {
  const store = useStoreInfo();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ticketService
      .list({ limit: 50 })
      .then((res) => setItems(res.items ?? []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  const supportPhone = store?.supportNumber || store?.contactNumber;
  const waDigits = (store?.whatsappNumber || store?.contactNumber || '').replace(/\D/g, '');

  return (
    <div className="w-full min-w-0 max-w-full px-4 py-5 space-y-4 overflow-x-hidden">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-stone-900">Helpdesk &amp; Complaints</h1>
          <p className="text-xs text-stone-500">Track issues with your orders, warranty, or service.</p>
        </div>
        <Link
          to="/support/new"
          className="px-3.5 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          New
        </Link>
      </div>

      {/* Quick store contact */}
      <div className="grid grid-cols-2 gap-2.5">
        {supportPhone && (
          <a
            href={`tel:${supportPhone}`}
            className="bg-white rounded-xl border border-stone-200 p-3 flex items-center gap-2 text-xs font-medium text-stone-800 shadow-2xs"
          >
            <Phone className="w-4 h-4 text-brand-600" />
            Call Support
          </a>
        )}
        {waDigits && (
          <a
            href={`https://wa.me/${waDigits}`}
            target="_blank"
            rel="noreferrer"
            className="bg-white rounded-xl border border-stone-200 p-3 flex items-center gap-2 text-xs font-medium text-emerald-700 shadow-2xs"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600" />
            WhatsApp Us
          </a>
        )}
      </div>

      {/* Ticket list */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="py-12 text-center text-xs text-stone-400">Loading your tickets...</div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-2">
            <Headphones className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="text-sm font-semibold text-stone-800">No complaints yet</p>
            <p className="text-xs text-stone-500">Need help with an order, bill, or device? Raise a ticket and our team will respond quickly.</p>
            <Link
              to="/support/new"
              className="inline-flex items-center gap-1 mt-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Raise a Complaint
            </Link>
          </div>
        ) : (
          items.map((t) => (
            <Link
              key={t.id}
              to={`/support/${t.id}`}
              className="block bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs hover:border-brand-300 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-[11px] font-semibold text-brand-700">{t.ticketCode}</span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${STATUS_STYLE[t.status] || ''}`}>
                      {STATUS_LABEL[t.status] || t.status}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-stone-900 truncate">{t.subject}</p>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    {t.categoryLabel}
                    {t.invoiceNumber ? ` · Inv ${t.invoiceNumber}` : ''}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-stone-400 shrink-0 mt-1" />
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
};

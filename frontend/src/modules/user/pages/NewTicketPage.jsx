import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Paperclip, Send } from 'lucide-react';
import { CUSTOMER_TICKET_CATEGORIES, ticketService } from '../../../services/ticketService';
import { customerApi } from '../../../services/api/apiClient';
import { useToast } from '../../admin/context/ToastContext';

export const NewTicketPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showSuccess, showError } = useToast();

  const [purchases, setPurchases] = useState([]);
  const [category, setCategory] = useState('order_delivery');
  const [purchaseId, setPurchaseId] = useState(searchParams.get('purchaseId') || '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    customerApi
      .get('/customer/purchases', { limit: 30 })
      .then((res) => setPurchases(res.items ?? res.purchases ?? []))
      .catch(() => setPurchases([]));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const ticket = await ticketService.create({
        category,
        purchaseId: purchaseId || null,
        subject: subject.trim(),
        description: description.trim(),
      });
      if (file) {
        await ticketService.uploadAttachment(ticket.id, file).catch(() => {});
      }
      showSuccess('Submitted', `Ticket ${ticket.ticketCode} raised successfully.`);
      navigate(`/support/${ticket.id}`);
    } catch (err) {
      showError('Error', err.message || 'Could not submit your complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const truncateLabel = (text, max = 44) =>
    text && text.length > max ? `${text.slice(0, max - 1)}…` : text;

  return (
    <div className="w-full min-w-0 max-w-full px-4 py-5 space-y-4 overflow-x-hidden">
      <div className="min-w-0">
        <Link to="/support" className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-800 mb-1">
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          Back to Helpdesk
        </Link>
        <h1 className="text-lg font-bold text-stone-900">Raise a Complaint</h1>
        <p className="text-xs text-stone-500">Share the details and our store team will get back to you.</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="w-full min-w-0 max-w-full box-border overflow-hidden bg-white rounded-2xl border border-stone-200 p-4 space-y-3.5 shadow-2xs text-xs"
      >
        <div className="w-full min-w-0 space-y-1">
          <label className="font-semibold text-stone-700 block">Issue Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full min-w-0 max-w-full box-border px-3 py-2.5 border border-stone-300 rounded-xl bg-white"
          >
            {CUSTOMER_TICKET_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        {purchases.length > 0 && (
          <div className="w-full min-w-0 space-y-1">
            <label className="font-semibold text-stone-700 block">Related Order / Bill (optional)</label>
            <select
              value={purchaseId}
              onChange={(e) => setPurchaseId(e.target.value)}
              className="w-full min-w-0 max-w-full box-border truncate px-3 py-2.5 border border-stone-300 rounded-xl bg-white"
            >
              <option value="">Not linked to a specific order</option>
              {purchases.map((p) => {
                const rawLabel = `${p.invoiceNumber} — ${p.product?.name || 'Order'}`;
                return (
                  <option key={p.id} value={p.id} title={rawLabel}>
                    {truncateLabel(rawLabel, 42)}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        <div className="w-full min-w-0 space-y-1">
          <label className="font-semibold text-stone-700 block">Subject *</label>
          <input
            required
            maxLength={120}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Damaged box on delivery"
            className="w-full min-w-0 max-w-full box-border px-3 py-2.5 border border-stone-300 rounded-xl"
          />
        </div>

        <div className="w-full min-w-0 space-y-1">
          <label className="font-semibold text-stone-700 block">Description *</label>
          <textarea
            required
            rows={4}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue clearly..."
            className="w-full min-w-0 max-w-full box-border px-3 py-2.5 border border-stone-300 rounded-xl"
          />
        </div>

        <div className="w-full min-w-0 space-y-1">
          <label className="font-semibold text-stone-700 block">Photo / Document (optional, max 5 MB)</label>
          <label className="w-full min-w-0 max-w-full box-border overflow-hidden flex items-center gap-2 px-3 py-2.5 border border-dashed border-stone-300 rounded-xl text-stone-600 cursor-pointer hover:bg-stone-50">
            <Paperclip className="w-4 h-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{file ? file.name : 'Attach photo or receipt'}</span>
            <input
              type="file"
              className="hidden"
              accept="image/*,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-w-0 max-w-full py-3 rounded-xl bg-brand-600 text-white font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Send className="w-4 h-4 shrink-0" />
          {submitting ? 'Submitting...' : 'Submit Complaint'}
        </button>
      </form>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Paperclip, RotateCcw, Send, Star } from 'lucide-react';
import { ticketAttachmentUrl, ticketService } from '../../../services/ticketService';
import { useToast } from '../../admin/context/ToastContext';

const formatTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';

export const SupportDetailPage = () => {
  const { id } = useParams();
  const { showSuccess, showError } = useToast();

  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [savingFb, setSavingFb] = useState(false);

  const loadTicket = useCallback(async () => {
    setLoading(true);
    try {
      const t = await ticketService.getById(id);
      setTicket(t);
    } catch (err) {
      showError('Error', err.message || 'Could not load ticket');
    } finally {
      setLoading(false);
    }
  }, [id, showError]);

  useEffect(() => {
    loadTicket();
  }, [loadTicket]);

  const handleReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    try {
      const updated = await ticketService.addMessage(id, reply.trim());
      setTicket(updated);
      setReply('');
      showSuccess('Sent', 'Your reply has been sent.');
    } catch (err) {
      showError('Error', err.message || 'Could not send reply');
    } finally {
      setSending(false);
    }
  };

  const handleReopen = async () => {
    try {
      const updated = await ticketService.reopen(id, 'Reopened by customer');
      setTicket(updated);
      showSuccess('Reopened', 'Our team will review this ticket again.');
    } catch (err) {
      showError('Error', err.message || 'Could not reopen ticket');
    }
  };

  const handleFeedback = async (e) => {
    e.preventDefault();
    setSavingFb(true);
    try {
      const updated = await ticketService.submitFeedback(id, { rating, comment: comment.trim() });
      setTicket(updated);
      showSuccess('Thank you!', 'Your feedback has been recorded.');
    } catch (err) {
      showError('Error', err.message || 'Could not submit feedback');
    } finally {
      setSavingFb(false);
    }
  };

  if (loading) return <div className="py-14 text-center text-xs text-stone-400">Loading...</div>;
  if (!ticket) {
    return (
      <div className="py-14 text-center space-y-2">
        <p className="text-sm font-medium text-stone-700">Ticket not found</p>
        <Link to="/support" className="text-xs text-brand-600 underline">Back to Helpdesk</Link>
      </div>
    );
  }

  const isResolved = ['resolved', 'closed'].includes(ticket.status);

  return (
    <div className="w-full min-w-0 max-w-full px-4 py-5 space-y-4 overflow-x-hidden text-xs">
      <div>
        <Link to="/support" className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-800 mb-1">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Helpdesk
        </Link>
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-brand-700">{ticket.ticketCode}</span>
          <span className="text-[10.5px] font-semibold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
            {ticket.status.replace('_', ' ')}
          </span>
        </div>
        <h1 className="text-base font-bold text-stone-900 mt-1">{ticket.subject}</h1>
        <p className="text-stone-500">{ticket.categoryLabel}{ticket.invoiceNumber ? ` · Inv ${ticket.invoiceNumber}` : ''}</p>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2 shadow-2xs">
        <p className="text-stone-800 whitespace-pre-wrap leading-relaxed">{ticket.description}</p>
        {ticket.attachments?.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
            {ticket.attachments.map((a) => (
              <a
                key={a.key}
                href={ticketAttachmentUrl(a.path)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-lg bg-stone-50 border border-stone-200 text-stone-700"
              >
                <Paperclip className="w-3 h-3 shrink-0" />
                <span className="truncate">{a.filename}</span>
              </a>
            ))}
          </div>
        )}
      </div>

      {ticket.resolution && (
        <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-4 space-y-1">
          <p className="font-semibold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {ticket.resolution.typeLabel}
          </p>
          <p className="text-emerald-900">{ticket.resolution.summary}</p>
          {ticket.resolution.referenceNo && (
            <p className="font-mono text-[11px] text-emerald-700">Ref: {ticket.resolution.referenceNo}</p>
          )}
        </div>
      )}

      {/* Feedback / Reopen */}
      {isResolved && !ticket.feedback && (
        <form onSubmit={handleFeedback} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-2xs">
          <p className="font-semibold text-stone-800">Rate our support</p>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setRating(n)} className="cursor-pointer">
                <Star className={`w-6 h-6 ${n <= rating ? 'text-amber-400 fill-amber-400' : 'text-stone-300'}`} />
              </button>
            ))}
          </div>
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional feedback comment..."
            className="w-full px-3 py-2 border border-stone-300 rounded-xl"
          />
          <button
            type="submit"
            disabled={savingFb}
            className="w-full py-2 rounded-xl bg-brand-600 text-white font-semibold"
          >
            {savingFb ? 'Saving...' : 'Submit Feedback'}
          </button>
        </form>
      )}

      {isResolved && (
        <button
          onClick={handleReopen}
          className="w-full py-2.5 rounded-xl border border-stone-300 bg-white text-stone-700 font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Still need help? Reopen Ticket
        </button>
      )}

      {/* Messages */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-2xs">
        <p className="font-semibold text-stone-800">Updates &amp; Replies</p>
        {ticket.messages?.length === 0 ? (
          <p className="text-stone-400 text-center py-4">Our team will reply here soon.</p>
        ) : (
          <div className="space-y-2.5">
            {ticket.messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl p-3 border ${
                  m.senderType === 'customer'
                    ? 'bg-brand-50/70 border-brand-200 ml-6'
                    : 'bg-stone-50 border-stone-200 mr-6'
                }`}
              >
                <div className="flex justify-between gap-2 text-[10.5px] text-stone-500 mb-1">
                  <span className="font-semibold text-stone-800">{m.senderName}</span>
                  <span>{formatTime(m.createdAt)}</span>
                </div>
                <p className="text-stone-800 whitespace-pre-wrap">{m.body}</p>
              </div>
            ))}
          </div>
        )}

        {ticket.status !== 'closed' && (
          <form onSubmit={handleReply} className="pt-2 border-t border-stone-100 flex gap-2 min-w-0">
            <input
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="Write a reply..."
              className="flex-1 min-w-0 px-3 py-2 border border-stone-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={sending || !reply.trim()}
              className="px-3.5 py-2 rounded-xl bg-brand-600 text-white disabled:opacity-50"
              aria-label="Send reply"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
